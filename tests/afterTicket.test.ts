import { beforeEach, describe, expect, test } from 'vitest';
import { AfterTicket, answersTo, askAfter } from '../app/src/core/afterTicket.ts';
import { exportData, importData } from '../app/src/core/backup.ts';
import { Events } from '../app/src/core/events.ts';
import { Journal } from '../app/src/core/journal.ts';
import { countedLine, Life } from '../app/src/core/life.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import type { Db } from '../app/src/platform/db.ts';
import type { QuestionRequest } from '../shared/contracts.ts';
import { clockAt, freshDb } from './helpers.ts';

test.each([
  ['Throw a pottery bowl', 'You planned to throw a pottery bowl today. What came of it?', 'You threw a pottery bowl today. What do you want to remember about it?'],
  ['See the northern lights', 'You planned to see the northern lights today. What came of it?', 'You saw the northern lights today. What do you want to remember about it?'],
  ['Call my mom.', 'You planned to call your mom today. What came of it?', 'You called your mom today. What do you want to remember about it?'],
  ['Visit Kyoto', 'You planned to visit Kyoto today. What came of it?', 'You visited Kyoto today. What do you want to remember about it?'],
  ['Bake', 'You planned to bake today. What came of it?', 'You baked today. What do you want to remember about it?'],
  ['Go to a concert', 'You planned to go to a concert today. What came of it?', 'You went to a concert today. What do you want to remember about it?'],
  // Two verbs: only the plan can be said.
  ['Go see a play', 'You planned to go see a play today. What came of it?', 'You marked “Go see a play” as done today. What do you want to remember about it?'],
  ['Write and sing a song', 'You planned to write and sing a song today. What came of it?', 'You marked “Write and sing a song” as done today. What do you want to remember about it?'],
])('%s is put into a sentence', (title, planned, done) => {
  expect(askAfter(title, false)).toBe(planned);
  expect(askAfter(title, true)).toBe(done);
});

test.each(['Pottery class', 'Dance class', 'Study group', 'Run Club', 'Dinner with Maya', 'Learn to swim before I turn 30', 'Museum', 'Écrire un poème'])(
  '%s only gets its name',
  (title) => {
    expect(askAfter(title, false)).toBe(`“${title}” was planned for today. What came of it?`);
    expect(askAfter(title, true)).toBe(`You marked “${title}” as done today. What do you want to remember about it?`);
  },
);

test('a count says for which week, month or year it was', () => {
  const week = { count: 2, period: 'week' } as const;
  expect(countedLine('Run', week, '2026-12-26', '2026-12-28')).toBe('Run: counted for last week');
  expect(countedLine('Run', week, '2026-12-28', '2026-12-28')).toBe('Run: counted');
  expect(countedLine('Run', { count: 2, period: 'month' }, '2026-12-31', '2027-01-01')).toBe('Run: counted for last month');
  expect(countedLine('Run', null, '2026-12-26', '2026-12-28')).toBe('Run: counted');
});

describe('the question after a ticket', () => {
  const clock = clockAt('2026-12-29T12:00:00');
  let db: Db;
  let events: Events;
  let life: Life;
  let journal: Journal;
  let settings: Settings;
  let questions: Questions;
  let calls: QuestionRequest[];

  beforeEach(async () => {
    clock.set('2026-12-29T12:00:00');
    db = await freshDb();
    events = new Events(db);
    life = new Life(db, events, clock);
    journal = new Journal(db, clock);
    settings = new Settings(db);
    calls = [];
    const api = {
      question: async (request: QuestionRequest) => {
        calls.push(request);
        return { kind: 'question' as const, text: `Question ${calls.length}?` };
      },
    };
    questions = new Questions(db, api, journal, settings, clock, () => 0.5, undefined, new AfterTicket(db, events, life, clock));
    await settings.set('aiConsent', true);
    await db.run("INSERT INTO entries (id, text, date, created_at, updated_at, tags) VALUES ('old', 'A quiet day.', '2026-12-20', '2026-12-20T12:00:00.000Z', '2026-12-20T12:00:00.000Z', '[]')");
  });

  const wish = (title = 'Throw a pottery bowl') => life.add({ type: 'bucket', title, estimateMinutes: 60, target: null });
  const plan = async (itemId: string, startTime: string | null = '14:00', endTime: string | null = '15:00', date = '2026-12-29') =>
    (await events.add([{ title: 'Bowl', kind: 'life', date, startTime, endTime, allDay: !startTime, repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: itemId }]))[0]!;
  const asked = async () => {
    const today = await questions.today();
    return today.state === 'ready' ? today.question.text : today.state;
  };
  const BOWL = 'You planned to throw a pottery bowl today. What came of it?';

  test('comes once the planned time is over, and takes nobody’s turn', async () => {
    await plan(await wish());
    expect(await asked()).toBe('Question 1?');
    clock.set('2026-12-29T14:59:00');
    expect(await asked()).toBe('Question 1?');
    clock.set('2026-12-29T15:00:00');
    expect(await asked()).toBe(BOWL);
    expect(await questions.today()).toMatchObject({ sources: [], replacementsLeft: 2 });
  });

  test('something without a time is asked about from 5 PM', async () => {
    await plan(await wish(), null, null);
    clock.set('2026-12-29T16:59:00');
    expect(await asked()).toBe('Question 1?');
    clock.set('2026-12-29T17:00:00');
    expect(await asked()).toBe(BOWL);
  });

  test('says that it was done only if it was', async () => {
    const id = await wish();
    await life.setDone(id, true);
    expect(await asked()).toBe('You threw a pottery bowl today. What do you want to remember about it?');
  });

  test('another question takes its place, and it does not come back', async () => {
    await life.setDone(await wish(), true);
    await life.setDone(await wish('Museum'), true);
    await asked();
    await questions.replace();
    expect(await asked()).toBe('Question 1?');
    expect(await asked()).toBe('Question 1?');
    // What is on a ticket is never sent.
    expect(JSON.stringify(calls)).not.toMatch(/pottery|Museum/);
  });

  test('never takes the place of an answered question, or of a page that was begun', async () => {
    await plan(await wish());
    const first = await questions.today();
    if (first.state !== 'ready') throw new Error();
    await journal.saveDraft(`question:${first.question.id}`, 'I think');
    clock.set('2026-12-29T18:00:00');
    expect(await asked()).toBe('Question 1?');
    await journal.create({ text: 'I think so', questionId: first.question.id, draftKey: `question:${first.question.id}` });
    expect(await asked()).toBe('Question 1?');
  });

  test('goes again after "No", and the question before it returns', async () => {
    const id = await wish();
    const eventId = await plan(id);
    await asked();
    clock.set('2026-12-29T18:00:00');
    expect(await asked()).toBe(BOWL);
    const undo = await life.answer({ eventId, itemId: id, title: 'Bowl', date: '2026-12-29' }, false);
    expect(await asked()).toBe('Question 1?');
    await undo();
    expect(await asked()).toBe(BOWL);
  });

  test('its answer belongs to the ticket, also after an export', async () => {
    const id = await wish();
    await life.setDone(id, true);
    const today = await questions.today();
    if (today.state !== 'ready') throw new Error();
    await journal.create({ text: 'Crooked, and mine.', questionId: today.question.id });
    await life.setDone(id, false);
    expect(await asked()).toBe('You threw a pottery bowl today. What do you want to remember about it?');
    const copy = await freshDb();
    await importData(copy, await exportData(db, clock));
    expect(answersTo(id, await new Journal(copy, clock).list()).map(({ text }) => text)).toEqual(['Crooked, and mine.']);
    expect(await questions.past()).toEqual([]);
  });

  test('works without AI, and not on a day with the support card', async () => {
    await settings.set('aiConsent', false);
    await life.setDone(await wish(), true);
    expect(await questions.today()).toMatchObject({ state: 'ready', replacementsLeft: 0 });
    await settings.set('supportDate', '2026-12-29');
    expect(await questions.today()).toEqual({ state: 'support' });
  });

  test('not about resolutions, dark words, other days or somebody else’s plans', async () => {
    const run = await life.add({ type: 'resolution', title: 'Run', estimateMinutes: 30, target: { count: 2, period: 'week' } });
    await plan(run, '08:00', '09:00');
    await life.setDone(await wish('Visit Dad’s grave'), true);
    await plan(await wish('Museum'), '08:00', '09:00', '2026-12-28');
    clock.set('2026-12-29T20:00:00');
    expect(await asked()).toBe('Question 1?');
  });
});

test('the entries of a question are the same ones each time the app starts anew', async () => {
  const sourcesOf = async () => {
    const clock = clockAt('2026-12-29T12:00:00');
    const db = await freshDb();
    for (let i = 10; i < 28; i++) {
      await db.run(`INSERT INTO entries (id, text, date, created_at, updated_at, tags) VALUES ('e${i}', 'Day ${i}.', '2026-12-${i}', '2026-12-${i}T12:00:00.000Z', '2026-12-${i}T12:00:00.000Z', '[]')`);
    }
    const settings = new Settings(db);
    await settings.set('aiConsent', true);
    const questions = new Questions(db, { question: async () => ({ kind: 'question', text: 'Why?' }) }, new Journal(db, clock), settings, clock);
    const ids = async () => {
      const today = await questions.today();
      return today.state === 'ready' ? today.sources.map(({ entryId }) => entryId) : [];
    };
    const first = await ids();
    await questions.replace();
    return [first, await ids()];
  };
  const [first, second] = await sourcesOf();
  expect(first).toHaveLength(4);
  expect(second).not.toEqual(first);
  expect(await sourcesOf()).toEqual([first, second]);
});
