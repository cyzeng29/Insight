import { beforeEach, expect, test } from 'vitest';
import { Journal } from '../app/src/core/journal.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import type { Db } from '../app/src/platform/db.ts';
import { clockAt, freshDb } from './helpers.ts';

let db: Db;
let clock: ReturnType<typeof clockAt>;
let journal: Journal;
let settings: Settings;
let questions: Questions;

beforeEach(async () => {
  db = await freshDb();
  clock = clockAt('2026-12-01T20:00:00');
  journal = new Journal(db, clock);
  settings = new Settings(db);
  const never = async () => {
    throw new Error('The archive must not ask anything');
  };
  questions = new Questions(db, { question: never }, journal, settings, clock);
});

const ask = (id: string, date: string, text = `${id}?`, state = 'active') =>
  db.run('INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, ?, ?)', [id, date, text, state, `${date}T12:00:00.000Z`]);
async function answer(questionId: string, at: string, text: string) {
  clock.set(at);
  return journal.create({ text, questionId });
}
const ids = async () => (await questions.past()).map(({ id }) => id);

test('the last answered comes first, then those without an answer, and nothing that nobody has seen', async () => {
  await ask('a', '2026-12-01');
  await ask('b', '2026-12-02');
  await ask('open', '2026-12-03', 'open?', 'replaced');
  await ask('today', '2026-12-10');
  await ask('tomorrow', '2026-12-11');
  await answer('b', '2026-12-02T20:00:00', 'first');
  await answer('a', '2026-12-04T20:00:00', 'later');
  clock.set('2026-12-10T20:00:00');
  expect(await ids()).toEqual(['a', 'b', 'open']);
  await answer('today', '2026-12-10T21:00:00', 'done');
  expect(await ids()).toEqual(['today', 'a', 'b', 'open']);
});

test('all answers to the same words belong together, newest first', async () => {
  await ask('a', '2026-12-01', 'What helped?');
  await ask('b', '2026-12-05', 'What helped?');
  const first = await answer('a', '2026-12-01T20:00:00', 'sleep');
  const second = await answer('b', '2026-12-05T20:00:00', 'running');
  const third = await answer('a', '2026-12-08T20:00:00', 'both');
  const past = await questions.past();
  expect(past).toHaveLength(1);
  expect(past[0]!.answers.map(({ text }) => text)).toEqual(['both', 'running', 'sleep']);
  expect((await questions.otherAnswer(third))?.id).toBe(second.id);
  expect((await questions.otherAnswer(second))?.id).toBe(first.id);
  expect((await questions.otherAnswer(first))?.id).toBe(third.id);
});

test('leaves out danger: such answers, questions made from them, and everything on a hard day', async () => {
  await ask('fine', '2026-12-01');
  await ask('flagged', '2026-12-02');
  await ask('danger', '2026-12-03');
  await ask('source', '2026-12-04');
  const good = await answer('fine', '2026-12-01T20:00:00', 'good');
  const bad = await answer('flagged', '2026-12-02T20:00:00', 'hard page');
  await db.run("UPDATE entries SET ai_check = 'flagged' WHERE id = ?", [bad.id]);
  await answer('danger', '2026-12-03T20:00:00', 'I want to die');
  await db.run('INSERT INTO question_sources (question_id, entry_id) VALUES (?, ?)', ['source', bad.id]);
  clock.set('2026-12-10T20:00:00');
  expect(await ids()).toEqual(['fine']);
  await answer('fine', '2026-12-10T21:00:00', 'better');
  expect(await questions.otherAnswer(good)).not.toBeNull();
  await settings.set('supportDate', '2026-12-10');
  expect(await ids()).toEqual([]);
  expect(await questions.otherAnswer(good)).toBeNull();
});
