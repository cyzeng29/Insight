import { expect, test } from 'vitest';
import { feltOf, hoursByDay, toGoal } from '../app/src/core/balance.ts';
import { columnsOf, hoursOf, movedInput, movedLine, movedSeries, placeOf, shiftTo, stretchTo, withMoved } from '../app/src/core/carry.ts';
import { Events } from '../app/src/core/events.ts';
import { Lived } from '../app/src/core/lived.ts';
import { occurrences, totalsOf, weekDates, type EventInput, type PlannedEvent } from '../app/src/core/schedule.ts';
import { clockAt, freshDb } from './helpers.ts';

const MONDAY = '2026-12-28';
const input = (over: Partial<EventInput> = {}): EventInput => ({
  title: 'Study', kind: 'work', date: MONDAY, startTime: '09:00', endTime: '11:00', allDay: false, repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, ...over,
});
const planned = (over: Partial<PlannedEvent> = {}): PlannedEvent => ({ ...input(over), id: 'a', skips: [], ...over });
const week = (event: PlannedEvent) => occurrences([event], MONDAY, '2027-01-03');

test('a carried event changes the week before anything is saved', () => {
  const all = week(planned());
  const to = { ...placeOf(all[0]!), kind: 'life' as const, date: '2026-12-30' };
  expect(totalsOf(all, MONDAY)).toMatchObject({ work: 120, life: 0 });
  const next = withMoved(all, all[0]!, to);
  expect(totalsOf(next, MONDAY)).toMatchObject({ work: 0, life: 120 });
  expect(hoursByDay(next, weekDates(MONDAY))[2]).toEqual({ date: '2026-12-30', work: 0, life: 120 });
});

test('it stays in the day and never gets shorter than a quarter of an hour', () => {
  const place = placeOf(week(planned())[0]!);
  expect(shiftTo(place, -30)).toMatchObject({ start: 0, end: 120 });
  expect(shiftTo(place, 2000)).toMatchObject({ start: 1425, end: 1545 });
  expect(stretchTo(place, 100)).toMatchObject({ start: 540, end: 555 });
  const open = placeOf(week(planned({ endTime: null }))[0]!);
  expect(movedInput(input(), shiftTo(open, 600))).toMatchObject({ startTime: '10:00', endTime: null });
  expect(movedInput(input(), stretchTo(open, 1500))).toMatchObject({ startTime: '09:00', endTime: '01:00' });
});

test('one weekday of a repeat takes the place of another', () => {
  const at = (event: PlannedEvent, from: string, date: string) => {
    const one = occurrences([event], from, from)[0]!;
    const moved = movedSeries(event, from, { ...placeOf(one), date });
    return moved && occurrences([{ id: 'a', ...moved.input, skips: moved.skips }], '2026-12-14', '2027-01-10').map((other) => other.date.slice(5));
  };
  const both = planned({ date: '2026-12-21', repeatDays: ['mon', 'wed'], skips: ['2026-12-30'] });
  expect(at(both, '2026-12-28', '2026-12-29')).toEqual(['12-22', '12-23', '12-29', '01-05', '01-06']);
  // A date that was taken out stays out.
  expect(at(both, '2026-12-23', '2026-12-24')).toEqual(['12-21', '12-24', '12-28', '01-04', '01-07']);
  expect(at(both, '2026-12-28', '2026-12-30')).toBeNull();
  expect(at(planned({ date: '2026-12-23', repeatDays: ['wed'], repeatUntil: '2026-12-30' }), '2026-12-30', '2026-12-28')).toEqual(['12-21', '12-28']);
});

test('what overlaps stands side by side, also when it is only short', () => {
  expect(columnsOf([{ start: 540, end: 660 }, { start: 600, end: 610 }, { start: 620, end: 700 }, { start: 700, end: 760 }])).toEqual([
    { at: 0, of: 3 }, { at: 1, of: 3 }, { at: 2, of: 3 }, { at: 0, of: 1 },
  ]);
});

test('the hours leave room to drag into', () => {
  expect(hoursOf([], weekDates(MONDAY))).toEqual({ start: 420, end: 1380 });
  expect(hoursOf(week(planned({ startTime: '05:30', endTime: '23:30' })), weekDates(MONDAY))).toEqual({ start: 240, end: 1440 });
});

test('says in a word what moved', () => {
  const from = placeOf(week(planned())[0]!);
  expect(movedLine(from, shiftTo(from, 600))).toBe('Moved to 10:00 AM');
  expect(movedLine(from, { ...from, kind: 'life' })).toBe('Moved to Life');
  expect(movedLine(from, { ...from, date: '2026-12-29' })).toBe('Moved to Tuesday');
  expect(movedLine(from, stretchTo(from, 720))).toBe('Ends at 12:00 PM');
});

test('one date of a repeat can go back, with its answer', async () => {
  const db = await freshDb();
  const events = new Events(db);
  const lived = new Lived(db, clockAt(`${MONDAY}T21:00:00`));
  const [id] = await events.add([input({ repeatDays: ['mon'] })]);
  await lived.set({ eventId: id!, date: MONDAY, lifeItemId: null }, { state: 'kept', start: null });
  const before = await events.list();
  const newId = await events.changeOne(id!, MONDAY, input({ date: '2026-12-29' }));
  expect((await lived.on('2026-12-29')).get(newId)?.state).toBe('kept');
  await events.putBack(id!, MONDAY, newId);
  expect(await events.list()).toEqual(before);
  expect((await lived.on(MONDAY)).get(id!)?.state).toBe('kept');
});

test('two ways to the goal', () => {
  expect(toGoal(34 * 60, 6 * 60, 30)).toEqual({ add: 9 * 60, swap: 6 * 60 });
  expect(toGoal(600, 600, 30)).toBeNull();
  expect(toGoal(600, 0, 0)).toBeNull();
  expect(toGoal(600, 0, 100)).toEqual({ add: null, swap: 600 });
  expect(feltOf([{ value: 8, better: 'high' }, { value: 2, better: 'low' }])).toBe(8);
  expect(feltOf([])).toBeNull();
});
