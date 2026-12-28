import { expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { Events } from '../app/src/core/events.ts';
import { Life, type LifeItem } from '../app/src/core/life.ts';
import { Lived } from '../app/src/core/lived.ts';
import { groupWeek } from '../app/src/core/mobile.ts';
import type { EventInput, Occurrence } from '../app/src/core/schedule.ts';
import { suggest } from '../app/src/core/suggest.ts';
import { migrate, VERSIONS } from '../app/src/platform/schema.ts';
import { clockAt, freshDb, memoryDb } from './helpers.ts';

/** Round 3 of the lab, where its pieces meet. */

const MONDAY = '2026-12-21';
const clock = clockAt('2026-12-27T21:00:00');
const input = (over: Partial<EventInput> = {}): EventInput => ({
  title: 'Run', kind: 'life', date: MONDAY, startTime: '09:00', endTime: '10:00', allDay: false, repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, ...over,
});

test('the answer of the ring goes along when one date of a repeat, or a single event, is edited', async () => {
  const db = await freshDb();
  const [events, lived] = [new Events(db), new Lived(db, clock)];
  const [repeat, single] = await events.add([input({ repeatDays: ['mon', 'tue'] }), input({ title: 'Once' })]);
  const on = (eventId: string, date: string) => ({ eventId, date, lifeItemId: null });
  await lived.set(on(repeat!, MONDAY), { state: 'moved', start: 660 });
  await lived.set(on(repeat!, '2026-12-22'), { state: 'slipped', start: null });
  await lived.set(on(single!, MONDAY), { state: 'kept', start: null });

  await events.changeOne(repeat!, MONDAY, input({ title: 'Long run' }));
  const long = (await events.list()).find(({ title }) => title === 'Long run')!;
  expect((await lived.on(MONDAY)).get(long.id)).toEqual({ state: 'moved', start: 660 });
  expect((await lived.on(MONDAY)).has(repeat!)).toBe(false);

  // A new title keeps "slipped". Another date asks again.
  await events.changeOne(repeat!, '2026-12-22', input({ title: 'Short run', date: '2026-12-22' }));
  const short = (await events.list()).find(({ title }) => title === 'Short run')!;
  expect((await lived.on('2026-12-22')).get(short.id)?.state).toBe('slipped');
  await events.change(short.id, input({ title: 'Short run', date: '2026-12-23' }));
  expect((await lived.on('2026-12-23')).size).toBe(0);

  await events.change(single!, input({ title: 'Once', date: '2026-12-24' }));
  expect((await lived.on('2026-12-24')).get(single!)?.state).toBe('kept');
  await events.change(repeat!, input({ repeatDays: ['mon', 'tue', 'wed'] }));
});

test('deleting an event or a life item that has answers leaves nothing broken', async () => {
  const db = await freshDb();
  const events = new Events(db);
  const [lived, life] = [new Lived(db, clock), new Life(db, events, clock)];
  const item = await life.add({ type: 'bucket', title: 'Pottery', estimateMinutes: 60, target: null });
  const [one, two] = await events.add([input({ lifeItemId: item }), input({ lifeItemId: item, startTime: '12:00', endTime: '13:00' })]);
  await lived.set({ eventId: one!, date: MONDAY, lifeItemId: item }, { state: 'kept', start: null });
  await events.remove([one!]);
  expect((await life.get(item))!.doneOn).toBe(MONDAY);
  await lived.set({ eventId: two!, date: MONDAY, lifeItemId: item }, { state: 'moved', start: 900 });
  await life.remove(item);
  expect((await lived.on(MONDAY)).get(two!)).toEqual({ state: 'moved', start: 900 });
  await lived.set({ eventId: two!, date: MONDAY, lifeItemId: null }, null);
  expect(await db.all('PRAGMA foreign_key_check')).toEqual([]);
  await importData(await freshDb(), await exportData(db, clock));
});

test.each([1, 2, 3, 4, 5])('a phone at version %i keeps its data and gets the newest tables', async (version) => {
  const phone = memoryDb();
  await migrate(phone, VERSIONS.slice(0, version));
  const at = '2026-12-01T12:00:00.000Z';
  await phone.run(`INSERT INTO entries (id, text, created_at, updated_at, tags) VALUES ('a', 'Hello', '${at}', '${at}', '[]')`);
  if (version >= 4) await phone.run("UPDATE entries SET date = '2026-12-01'");
  if (version >= 2) await phone.run(`INSERT INTO events (id, title, kind, date, start_time, end_time, time_zone, all_day, repeat_days) VALUES ('e', 'Run', 'life', '${MONDAY}', '09:00', '10:00', 'UTC', 0, '[]')`);
  if (version >= 3) {
    await phone.run(`INSERT INTO life_items (id, type, title, created_at) VALUES ('i', 'bucket', 'Run', '${at}')`);
    await phone.run(`INSERT INTO life_progress (id, item_id, date, amount, event_id) VALUES ('p', 'i', '${MONDAY}', 1, 'e')`);
  }
  if (version >= 5) {
    await phone.run(`INSERT INTO measures VALUES ('sleep', 'Sleep', '', '', 'high', 1, 0, '${at}')`);
    await phone.run(`INSERT INTO ratings VALUES ('sleep', '${MONDAY}', 7, '${at}')`);
  }
  await migrate(phone);
  await migrate(phone);
  const file = await exportData(phone, clock);
  const other = await freshDb();
  expect((await importData(other, file)).added).toBe(1);
  expect(JSON.parse(await exportData(other, clock)).tables).toEqual(JSON.parse(file).tables);
  // Something from before the ring has its answer there too.
  expect((await new Lived(other, clock).on(MONDAY)).size).toBe(version >= 3 ? 1 : 0);

  // A file from before the ring has no such table.
  const old = JSON.parse(file);
  delete old.tables.lived;
  await importData(await freshDb(), JSON.stringify(old));
  await deleteEverything(phone);
  expect(JSON.parse(await exportData(phone, clock)).tables.events).toEqual([]);
});

const item = (estimateMinutes = 60): LifeItem => ({
  id: 'a', type: 'bucket', title: 'A', estimateMinutes, target: null, since: MONDAY, doneOn: null, hiddenUntil: null, progress: 0, history: [], plannedFor: null, plannedDates: [],
});
const busy = (date: string, start: number, end: number): Occurrence => ({
  eventId: `${date} ${start}`, title: 'Busy', kind: 'work', date, allDay: false, start, end, openEnded: false, repeats: false,
});

test('an idea starts on the quarter hour, or on five minutes when the gap is small', () => {
  expect(suggest([item(45)], [], '2026-12-27', 20 * 60 + 19)).toMatchObject({ start: 20 * 60 + 45, end: 21 * 60 + 30 });
  expect(suggest([item()], [busy('2026-12-27', 0, 1007), busy('2026-12-27', 1100, 1440)], '2026-12-27', 0)).toMatchObject({ start: 1025 });
  // Before an odd end it is early rather than late.
  expect(suggest([item()], [busy('2026-12-28', 17 * 60 + 52, 1440)], '2026-12-28', 0)).toMatchObject({ start: 16 * 60 + 30 });
});

test('words of danger are on no disc of the mobile, but keep their weight', () => {
  const groups = groupWeek([{ ...busy(MONDAY, 600, 660), title: 'Kill myself' }], MONDAY);
  expect(groups).toMatchObject([{ title: 'Something else', minutes: 60 }]);
  expect(groups[0]!.key).not.toContain('kill');
});
