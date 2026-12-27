import { beforeEach, expect, test } from 'vitest';
import { exportData, importData } from '../app/src/core/backup.ts';
import { FIRST_MEASURES, MOST_MEASURES, Ratings } from '../app/src/core/ratings.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import type { Db } from '../app/src/platform/db.ts';
import { clockAt, freshDb } from './helpers.ts';

const clock = clockAt('2026-12-27T21:00:00');
let db: Db;
let ratings: Ratings;
beforeEach(async () => {
  db = await freshDb();
  ratings = new Ratings(db, clock);
});
const pottery = { name: ' Pottery ', low: 'None', high: 'Lots', better: 'high' } as const;

test('starts with the usual measures, once', async () => {
  const [a, b] = await Promise.all([ratings.measures(), ratings.measures()]);
  expect(a.map((one) => one.id)).toEqual(FIRST_MEASURES.map((one) => one.id));
  expect(b).toEqual(a);
  expect(await ratings.measures()).toEqual(a);
});

test('keeps one rating a day, and can take it back', async () => {
  await ratings.measures();
  await ratings.rate('sleep', '2026-12-27', 4);
  await ratings.rate('sleep', '2026-12-27', 7);
  expect(await ratings.on('2026-12-27')).toEqual(new Map([['sleep', 7]]));
  await ratings.rate('sleep', '2026-12-27', null);
  expect(await ratings.between()).toEqual([]);
});

test.each([-1, 11, 5.5, NaN])('refuses %s', async (value) => {
  await ratings.measures();
  await expect(ratings.rate('sleep', '2026-12-27', value)).rejects.toThrow('0 to 10');
});

test('a new measure gets a free color, up to the most there can be', async () => {
  const added = await ratings.add(pottery);
  expect(added).toMatchObject({ name: 'Pottery', slot: MOST_MEASURES });
  await expect(ratings.add(pottery)).rejects.toThrow('no room');
  await ratings.hide('stress');
  expect((await ratings.add(pottery)).slot).toBe(2);
  await expect(ratings.bringBack('stress')).rejects.toThrow('no room');
});

test('hiding keeps the history, removing does not', async () => {
  await ratings.measures();
  await ratings.rate('sleep', '2026-12-27', 4);
  await ratings.hide('sleep');
  expect((await ratings.measures()).some((one) => one.id === 'sleep')).toBe(false);
  expect(await ratings.between()).toHaveLength(1);
  await ratings.bringBack('sleep');
  await ratings.remove('sleep');
  expect(await ratings.between()).toEqual([]);
});

test('ratings travel with an export', async () => {
  const added = await ratings.add(pottery);
  await ratings.rate(added.id, '2026-12-27', 9);
  const other = await freshDb();
  await importData(other, await exportData(db, clock));
  expect(await new Ratings(other, clock).measures()).toEqual(await ratings.measures());
  expect(await new Ratings(other, clock).between()).toEqual(await ratings.between());
});

test('the sample fills an empty app once, and never one in use', async () => {
  await fillSample(db, clock());
  const all = await ratings.between();
  expect(all.length).toBeGreaterThan(250);
  await fillSample(db, clock());
  expect(await ratings.between()).toEqual(all);
  await importData(await freshDb(), await exportData(db, clock));
});
