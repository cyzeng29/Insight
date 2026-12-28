import { beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { FIRST_MEASURES, leavesOf, MOST_MEASURES, Ratings, usualOf } from '../app/src/core/ratings.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import type { Db } from '../app/src/platform/db.ts';
import { migrate, VERSIONS } from '../app/src/platform/schema.ts';
import { clockAt, freshDb, memoryDb } from './helpers.ts';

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
  await ratings.measures();
  await ratings.remove('focus');
  expect(await ratings.add(pottery)).toMatchObject({ name: 'Pottery', slot: MOST_MEASURES });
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
  await ratings.measures();
  await ratings.remove('focus');
  const added = await ratings.add(pottery);
  await ratings.rate(added.id, '2026-12-27', 9);
  const other = await freshDb();
  await importData(other, await exportData(db, clock));
  expect(await new Ratings(other, clock).measures()).toEqual(await ratings.measures());
  expect(await new Ratings(other, clock).between()).toEqual(await ratings.between());
});

test('what was removed stays removed, also when it was the last one', async () => {
  for (const { id } of await ratings.measures()) await ratings.remove(id);
  expect(await ratings.measures()).toEqual([]);
  expect((await ratings.add(pottery)).slot).toBe(1);
  // An empty app starts with the usual ones again.
  await deleteEverything(db);
  expect(await ratings.measures()).toHaveLength(FIRST_MEASURES.length);
});

test('a new phone that was already looked at gets the measures of the file, and not the usual ones too', async () => {
  await ratings.measures();
  await ratings.remove('people');
  await ratings.hide('energy');
  await ratings.change('sleep', { ...pottery, name: 'Rest' });
  const other = new Ratings(await freshInto(), clock);
  expect(await other.measures({ hidden: true })).toEqual(await ratings.measures({ hidden: true }));

  async function freshInto() {
    const fresh = await freshDb();
    // Today asks for the measures before anyone can import.
    await new Ratings(fresh, clock).measures();
    await importData(fresh, await exportData(db, clock));
    return fresh;
  }
});

test('an import never leaves more to rate than there are colors, or one color twice', async () => {
  const other = await freshDb();
  const here = new Ratings(other, clock);
  for (const one of [here, ratings]) {
    await one.measures();
    await one.remove('focus');
  }
  await here.add({ ...pottery, name: 'Here' });
  await here.rate('sleep', '2026-12-26', 3);
  await ratings.measures();
  await ratings.hide('stress');
  await ratings.hide('energy');
  const there = [await ratings.add({ ...pottery, name: 'A' }), await ratings.add({ ...pottery, name: 'B' }), await ratings.add({ ...pottery, name: 'C' })];
  await ratings.rate(there[0]!.id, '2026-12-27', 9);
  await here.hide('balance');
  await importData(other, await exportData(db, clock));
  const shown = await here.measures();
  expect(shown.map(({ name }) => name).sort()).toEqual(['A', 'Energy', 'Here', 'People', 'Sleep', 'Stress']);
  expect(shown.map(({ slot }) => slot).sort()).toEqual([1, 2, 3, 4, 5, 6]);
  // The others are kept, and can be brought back when there is room.
  expect((await here.measures({ hidden: true })).map(({ name }) => name)).toEqual(expect.arrayContaining(['B', 'C']));
  expect(await here.between()).toHaveLength(2);
});

test('the sample fills an empty app once, and never one in use', async () => {
  await fillSample(db, clock());
  const all = await ratings.between();
  expect(all.length).toBeGreaterThan(250);
  await fillSample(db, clock());
  expect(await ratings.between()).toEqual(all);
  await importData(await freshDb(), await exportData(db, clock));
});

describe('the sixth thing to rate, on a phone that has the first five', () => {
  const FIVE = FIRST_MEASURES.slice(0, 5);
  async function phoneWith(change: (db: Db) => Promise<unknown> = async () => {}) {
    const phone = memoryDb();
    await migrate(phone, VERSIONS.slice(0, 6));
    for (const [i, { id, name, low, high, better }] of FIVE.entries()) {
      await phone.run("INSERT INTO measures VALUES (?, ?, ?, ?, ?, ?, 0, '2026-12-01T12:00:00.000Z')", [id, name, low, high, better, i + 1]);
    }
    await change(phone);
    await migrate(phone);
    return new Ratings(phone, clock).measures({ hidden: true });
  }
  const names = FIVE.map(({ name }) => name);

  test('comes last when they are as they came, with its own color', async () => {
    const all = await phoneWith();
    expect(all).toEqual(FIRST_MEASURES.map((one, i) => ({ ...one, slot: i + 1, hidden: false })));
  });
  test.each([
    ["UPDATE measures SET name = 'Rest' WHERE id = 'sleep'", ['Rest', ...names.slice(1)]],
    ["UPDATE measures SET hidden = 1 WHERE id = 'people'", names],
    ["DELETE FROM measures WHERE id = 'people'", names.slice(0, 4)],
    ["INSERT INTO settings (key, value) VALUES ('measuresChosen', 'true')", names],
  ])('stays away after %s', async (sql, left) => {
    expect((await phoneWith((db) => db.run(sql))).map(({ name }) => name)).toEqual(left);
  });
  test('an empty phone gets all six from the app', async () => {
    const phone = await freshDb();
    expect(await phone.all('SELECT id FROM measures')).toEqual([]);
    expect(await new Ratings(phone, clock).measures()).toHaveLength(6);
  });
});

test('usual is the two weeks before the day, from at least five days', () => {
  const on = (date: string, value: number) => ({ measureId: 'sleep', date, value });
  const five = ['2026-12-13', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-26'].map((date) => on(date, 4));
  expect(usualOf([...five, on('2026-12-27', 10), on('2026-12-12', 10)], '2026-12-27').get('sleep')).toBe(4);
  expect(usualOf(five.slice(1), '2026-12-27').size).toBe(0);
});

test('leaves grow for what is better, and never for what is worse', () => {
  const [high, low] = [{ better: 'high' }, { better: 'low' }] as const;
  expect([leavesOf(high, 8, 5), leavesOf(high, 6, 5), leavesOf(high, 5, 5), leavesOf(high, 2, 5)]).toEqual([2, 1, 0, 0]);
  expect([leavesOf(low, 2, 5), leavesOf(low, 9, 5)]).toEqual([2, 0]);
  expect([leavesOf(high, undefined, 5), leavesOf(high, 9, undefined)]).toEqual([0, 0]);
});
