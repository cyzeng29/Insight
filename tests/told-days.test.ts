import { expect, test } from 'vitest';
import type { Entry } from '../app/src/core/journal.ts';
import { daysOf, links, themeOf } from '../app/src/core/patterns.ts';
import { Ratings } from '../app/src/core/ratings.ts';
import { Journal } from '../app/src/core/journal.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import { clockAt, freshDb } from './helpers.ts';

const entry = (text: string, date: string): Entry => ({
  id: `${date} ${text}`, text, date, createdAt: `${date}T12:00:00.000Z`, updatedAt: `${date}T12:00:00.000Z`, questionId: null, tags: [], aiCheck: 'settled',
});
const count = (id: string, entries: Entry[]) => daysOf(themeOf(id, entries)!, entries);

test('a plan, a wish or a no is not a day with running', () => {
  const entries = [
    entry('Ran along the river.', '2026-12-01'),
    entry('Running can wait until next week.', '2026-12-02'),
    entry('If I ran tomorrow I would sleep.', '2026-12-03'),
    entry('Didn’t run.', '2026-12-04'),
    entry('Morning run in the cold.', '2026-12-05'),
    // Twice on one day, and one of them did happen.
    entry('Maybe I will run.', '2026-12-06'),
    entry('Ran after all.', '2026-12-06'),
  ];
  expect(count('run', entries)).toEqual({ days: 6, leftOut: 3, doing: true });
});

test('a person is written about, also in a wish', () => {
  const entries = [entry('I want to see Maya.', '2026-12-01'), entry('Maybe Maya comes.', '2026-12-02')];
  expect(count('maya', entries)).toMatchObject({ days: 2, leftOut: 0, doing: false });
});

test('Patterns and the page of a word speak of the same days', async () => {
  const clock = clockAt('2026-12-28T12:00:00');
  const db = await freshDb();
  await fillSample(db, clock());
  const ratings = new Ratings(db, clock);
  const entries = await new Journal(db, clock).list();
  const found = links(entries, await ratings.measures(), await ratings.between()).find(({ theme, when }) => theme.id === 'run' && when === 'same day')!;
  const { days, leftOut } = daysOf(found.theme, entries);
  expect([days, leftOut]).toEqual([14, 6]);
  expect(found.days).toBe(days - leftOut);
});
