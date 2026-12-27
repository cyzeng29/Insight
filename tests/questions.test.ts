import { beforeEach, describe, expect, test } from 'vitest';
import { ApiError, type InsightApi } from '../app/src/platform/api.ts';
import { Journal } from '../app/src/core/journal.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import type { Db } from '../app/src/platform/db.ts';
import type { QuestionReply, QuestionRequest } from '../shared/contracts.ts';
import { clockAt, freshDb } from './helpers.ts';

const clock = clockAt('2026-12-27T09:00:00');
let db: Db;
let journal: Journal;
let settings: Settings;
let calls: QuestionRequest[];
let answer: () => Promise<QuestionReply>;
let questions: Questions;

beforeEach(async () => {
  clock.set('2026-12-27T09:00:00');
  db = await freshDb();
  journal = new Journal(db, clock);
  settings = new Settings(db);
  await settings.set('aiConsent', true);
  calls = [];
  let n = 0;
  answer = async () => ({ kind: 'question', text: `Question ${++n}?` });
  const api = {
    question: (request: QuestionRequest) => {
      calls.push(request);
      return answer();
    },
  } as Pick<InsightApi, 'question'>;
  questions = new Questions(db, api, journal, settings, clock, () => 0.5);
});

describe('daily question', () => {
  test('invites a first entry when there are none', async () => {
    expect(await questions.today()).toEqual({ state: 'no-entries' });
    expect(calls).toHaveLength(0);
  });

  test('sends nothing without permission', async () => {
    await settings.set('aiConsent', false);
    await journal.create({ text: 'private' });
    expect(await questions.today()).toEqual({ state: 'off' });
    expect(calls).toHaveLength(0);
  });

  test('stays the same all day and changes the next day', async () => {
    await journal.create({ text: 'one' });
    const first = await questions.today();
    const again = await questions.today();
    expect(first).toMatchObject({ state: 'ready', question: { text: 'Question 1?' } });
    expect(again).toEqual(first);
    expect(calls).toHaveLength(1);
    clock.set('2026-12-28T00:01:00');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 2?' } });
  });

  test('two openings at once make one request', async () => {
    await journal.create({ text: 'one' });
    await Promise.all([questions.today(), questions.today()]);
    expect(calls).toHaveLength(1);
  });

  test('uses the newest entry and at most three others, and links them', async () => {
    for (let i = 1; i <= 6; i++) {
      clock.set(`2026-12-2${i}T09:00:00`);
      await journal.create({ text: `entry ${i}` });
    }
    const today = await questions.today();
    expect(calls[0]!.entries).toHaveLength(4);
    expect(calls[0]!.entries.map((e) => e.text)).toContain('entry 6');
    if (today.state !== 'ready') throw new Error('expected a question');
    expect(today.sources).toHaveLength(4);
  });

  test('shortens long entries before sending', async () => {
    await journal.create({ text: 'x'.repeat(5000) });
    await questions.today();
    expect(calls[0]!.entries[0]!.text.length).toBeLessThanOrEqual(2000);
  });

  test('can be replaced twice a day, avoiding earlier questions', async () => {
    await journal.create({ text: 'one' });
    await questions.today();
    expect(await questions.replace()).toMatchObject({ question: { text: 'Question 2?' }, replacementsLeft: 1 });
    expect(calls[1]!.avoid).toContain('Question 1?');
    expect(await questions.replace()).toMatchObject({ question: { text: 'Question 3?' }, replacementsLeft: 0 });
    expect(await questions.replace()).toMatchObject({ question: { text: 'Question 3?' } });
    expect(calls).toHaveLength(3);
  });

  test('a failed replacement keeps the current question', async () => {
    await journal.create({ text: 'one' });
    await questions.today();
    answer = async () => {
      throw new ApiError('ai_unavailable');
    };
    await expect(questions.replace()).rejects.toThrow('ai_unavailable');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 1?' } });
  });

  test('reports the problem and works on a later try', async () => {
    await journal.create({ text: 'one' });
    const good = answer;
    answer = async () => {
      throw new ApiError('offline');
    };
    expect(await questions.today()).toEqual({ state: 'problem', code: 'offline' });
    answer = good;
    expect(await questions.today()).toMatchObject({ state: 'ready' });
  });

  test("prepares tomorrow's question after saving, without changing today's", async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    await questions.afterSave(entry);
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 1?' } });
    clock.set('2026-12-28T07:00:00');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 2?' } });
    expect(calls).toHaveLength(2);
  });

  test('a failure while preparing is silent', async () => {
    const entry = await journal.create({ text: 'one' });
    answer = async () => {
      throw new ApiError('daily_limit');
    };
    expect(await questions.afterSave(entry)).toEqual({ support: false });
  });

  test('deleting a source hides its date but keeps the question', async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    await journal.remove(entry.id);
    expect(await questions.today()).toMatchObject({ state: 'ready', sources: [] });
  });

  test("deleting a source drops tomorrow's question, which may quote it", async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    await questions.afterSave(entry);
    await journal.remove(entry.id);
    clock.set('2026-12-28T07:00:00');
    expect(await questions.today()).toEqual({ state: 'no-entries' });
  });
});

describe('care', () => {
  test('a support reply is remembered for the day and shows no question', async () => {
    await journal.create({ text: 'one' });
    answer = async () => ({ kind: 'support' });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(calls).toHaveLength(1);
  });

  test('clear words of danger bring support without any AI', async () => {
    await settings.set('aiConsent', false);
    const entry = await journal.create({ text: 'Some days I want to kill myself.' });
    expect(await questions.afterSave(entry)).toEqual({ support: true });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(calls).toHaveLength(0);
  });

  test('a saved entry the AI flags brings support today', async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    answer = async () => ({ kind: 'support' });
    expect(await questions.afterSave(entry)).toEqual({ support: true });
    expect(await questions.today()).toEqual({ state: 'support' });
  });

  test('everyday phrases do not', async () => {
    const entry = await journal.create({ text: 'This exam is killing me and I am dying of laughter' });
    expect(await questions.afterSave(entry)).toEqual({ support: false });
  });
});
