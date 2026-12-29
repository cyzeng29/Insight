import { beforeEach, expect, test } from 'vitest';
import { exportData, importData } from '../app/src/core/backup.ts';
import { Events } from '../app/src/core/events.ts';
import { Life } from '../app/src/core/life.ts';
import { Lived } from '../app/src/core/lived.ts';
import type { EventInput } from '../app/src/core/schedule.ts';
import type { Db } from '../app/src/platform/db.ts';
import { clockAt, freshDb } from './helpers.ts';

const clock = clockAt('2026-12-27T09:00:00');
const input = (over: Partial<EventInput> = {}): EventInput => ({
  title: 'Standup', kind: 'work', date: '2026-12-28', startTime: '09:00', endTime: '09:15', allDay: false,
  repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, ...over,
});
const weekly = input({ repeatDays: ['mon'] });
let db: Db;
let events: Events;

beforeEach(async () => {
  db = await freshDb();
  events = new Events(db);
});
const on = async (from: string, to: string) => (await events.between(from, to)).map((o) => `${o.date} ${o.title}`);

test('saves and reads back every field', async () => {
  const all = input({ kind: 'life', repeatDays: ['mon', 'thu'], repeatUntil: '2027-05-01', sourceText: 'every Monday' });
  const [id] = await events.add([all]);
  expect(await events.get(id!)).toEqual({ id, ...all, skips: [] });
});

test('a repeat starts on the first matching weekday', async () => {
  const [id] = await events.add([input({ date: '2026-12-27', repeatDays: ['wed'] })]);
  expect((await events.get(id!))!.date).toBe('2026-12-30');
});

test.each([
  [{ title: '  ' }, 'title'],
  [{ date: '2026-02-30' }, 'date'],
  [{ startTime: null }, 'start'],
  [{ startTime: '25:00' }, 'start'],
  [{ endTime: '09:00' }, 'end'],
  [{ repeatDays: ['mon'] as const, repeatUntil: '2026-12-01' }, 'until'],
])('refuses %j and saves nothing', async (over, problem) => {
  await expect(events.add([input(), input(over as Partial<EventInput>)])).rejects.toThrow(problem);
  expect(await events.between('2026-01-01', '2027-12-31')).toEqual([]);
});

test('all-day items drop their times', async () => {
  const [id] = await events.add([input({ allDay: true })]);
  expect(await events.get(id!)).toMatchObject({ startTime: null, endTime: null });
});

test('changing one date leaves the others alone', async () => {
  const [id] = await events.add([weekly]);
  await events.changeOne(id!, '2027-01-04', { ...weekly, title: 'Moved', date: '2027-01-05' });
  expect(await on('2026-12-28', '2027-01-11')).toEqual(['2026-12-28 Standup', '2027-01-05 Moved', '2027-01-11 Standup']);
});

test('changing all dates keeps skipped ones skipped', async () => {
  const [id] = await events.add([weekly]);
  await events.removeOne(id!, '2027-01-04');
  await events.change(id!, { ...weekly, title: 'Renamed' });
  expect(await on('2026-12-28', '2027-01-11')).toEqual(['2026-12-28 Renamed', '2027-01-11 Renamed']);
});

test('removing takes away every date', async () => {
  const ids = await events.add([weekly, input({ title: 'Other' })]);
  await events.remove([ids[0]!]);
  expect(await on('2026-12-28', '2027-01-11')).toEqual(['2026-12-28 Other']);
});

test('events and skipped dates survive export and import', async () => {
  const [id] = await events.add([weekly]);
  await events.removeOne(id!, '2027-01-04');
  const other = await freshDb();
  await importData(other, await exportData(db, clock));
  expect(await new Events(other).get(id!)).toEqual(await events.get(id!));
});

test('an export made before planning existed still imports', async () => {
  const file = JSON.parse(await exportData(db, clock));
  delete file.tables.events;
  delete file.tables.event_skips;
  expect(await importData(db, JSON.stringify(file))).toEqual({ added: 0 });
});

test('what was changed or deleted comes back whole, with its cancelled dates and its answers', async () => {
  const lived = new Lived(db, clock);
  const [id] = await events.add([weekly]);
  await events.removeOne(id!, '2027-01-04');
  await lived.set({ eventId: id!, date: '2026-12-28', lifeItemId: null }, { state: 'kept', start: null });
  const [before, back] = [await events.get(id!), await events.remember(id!)];

  await events.change(id!, { ...weekly, title: 'Other', repeatDays: ['tue'] }, []);
  await back();
  expect(await events.get(id!)).toEqual(before);
  await events.remove([id!]);
  await back();
  expect(await events.get(id!)).toEqual(before);
  expect((await lived.on('2026-12-28')).get(id!)).toEqual({ state: 'kept', start: null });
  await events.removeOne(id!, '2027-01-11');
  await back();
  expect(await events.get(id!)).toEqual(before);
});

test('something from Life that is deleted and brought back counts as before', async () => {
  const life = new Life(db, events, clock);
  await life.add({ type: 'resolution', title: 'Run', estimateMinutes: null, target: { count: 2, period: 'week' } });
  const [item] = await life.list();
  const [id] = await events.add([input({ date: '2026-12-26', lifeItemId: item!.id })]);
  await new Lived(db, clock).set({ eventId: id!, date: '2026-12-26', lifeItemId: item!.id }, { state: 'kept', start: null });
  const [counted] = await life.list();
  expect(counted!.progress).toBe(1);
  const back = await events.remember(id!);
  await events.remove([id!]);
  await back();
  expect(await life.list()).toEqual([counted]);
  expect((await new Lived(db, clock).on('2026-12-26')).get(id!)?.state).toBe('kept');
});
