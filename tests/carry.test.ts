import { expect, test } from 'vitest';
import { hoursByDay, toGoal } from '../app/src/core/balance.ts';
import { changedSeries, columnsOf, hoursOf, movedInput, movedLine, movedSeries, placeOf, shiftTo, stretchTo, withMoved } from '../app/src/core/carry.ts';
import { addDays } from '../app/src/core/dates.ts';
import { Events } from '../app/src/core/events.ts';
import { Life } from '../app/src/core/life.ts';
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

test('every date of a repeat moves along, also in its first and its last week, and none is added', () => {
  const dates = (event: PlannedEvent) => occurrences([event], '2026-11-30', '2027-02-14').map((one) => one.date);
  const days = weekDates(MONDAY);
  for (const repeatDays of [['mon'], ['tue', 'fri'], ['mon', 'wed', 'sun']] as const) {
    for (const date of weekDates('2026-12-14')) {
      for (const repeatUntil of [null, ...weekDates('2027-01-18')]) {
        const first = occurrences([planned({ date, repeatDays: [...repeatDays] })], date, '2027-01-01')[0]!.date;
        const event = planned({ date: first, repeatDays: [...repeatDays], repeatUntil, skips: ['2027-01-06', '2027-01-08'] });
        for (const from of dates(event).filter((one) => days.includes(one))) {
          for (const to of days) {
            const moved = movedSeries(event, from, { ...placeOf(occurrences([event], from, from)[0]!), date: to });
            if (!moved) continue;
            const by = days.indexOf(to) - days.indexOf(from);
            const wanted = dates(event).map((one) => (days.indexOf(from) === (new Date(`${one}T12:00:00`).getDay() + 6) % 7 ? addDays(one, by) : one));
            expect(dates({ id: 'a', ...moved.input, skips: moved.skips }), `${repeatDays} from ${first} until ${repeatUntil}, ${from} to ${to}`).toEqual(wanted.filter((one) => one <= '2027-02-14').sort());
          }
        }
      }
    }
  }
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
  expect(movedLine(from, { ...shiftTo(from, 600), date: '2026-12-29' })).toBe('Moved to Tuesday, 10:00 AM');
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

test('when every date moves to another weekday, the answers go along, and nothing is asked twice', async () => {
  const db = await freshDb();
  const events = new Events(db);
  const clock = clockAt('2026-12-30T21:00:00');
  const lived = new Lived(db, clock);
  const life = new Life(db, events, clock);
  const run = await life.add({ type: 'resolution', title: 'Run', estimateMinutes: null, target: { count: 2, period: 'week' } });
  const [id] = await events.add([input({ title: 'Run', kind: 'life', date: '2026-12-21', repeatDays: ['mon'], lifeItemId: run })]);
  await lived.set({ eventId: id!, date: '2026-12-21', lifeItemId: run }, { state: 'slipped', start: null });
  await lived.set({ eventId: id!, date: MONDAY, lifeItemId: run }, { state: 'kept', start: null });
  const [event] = await events.list();
  const { id: _, skips, ...before } = event!;
  const next = movedSeries(event!, MONDAY, { ...placeOf(week(event!)[0]!), date: '2026-12-29' })!;
  await events.change(id!, next.input, next.skips, { from: MONDAY, by: 1 });
  expect(await life.waiting()).toEqual([]);
  expect((await lived.on('2026-12-29')).get(id!)?.state).toBe('kept');
  expect((await life.get(run))!.progress).toBe(1);
  await events.change(id!, before, skips, { from: '2026-12-29', by: -1 });
  expect(await events.list()).toEqual([event]);
  expect((await lived.on('2026-12-21')).get(id!)?.state).toBe('slipped');
  expect((await lived.on(MONDAY)).get(id!)?.state).toBe('kept');
  // A "no" for the date that is moved is asked again.
  await lived.set({ eventId: id!, date: MONDAY, lifeItemId: run }, { state: 'slipped', start: null });
  await events.change(id!, next.input, next.skips, { from: MONDAY, by: 1 });
  expect((await life.waiting()).map(({ date }) => date)).toEqual(['2026-12-29']);
});

test('two ways to the goal', () => {
  expect(toGoal(34 * 60, 6 * 60, 30)).toEqual({ add: 9 * 60, swap: 6 * 60 });
  expect(toGoal(600, 600, 30)).toBeNull();
  expect(toGoal(600, 0, 0)).toBeNull();
  expect(toGoal(600, 0, 100)).toEqual({ add: null, swap: 600 });
});

test('a weekly repeat that gets another weekday in the form keeps its cancelled dates and its answers', async () => {
  const db = await freshDb();
  const events = new Events(db);
  const [id] = await events.add([input({ date: '2026-12-01', repeatDays: ['tue'] })]);
  await events.removeOne(id!, '2026-12-15');
  await db.run("INSERT INTO lived (event_id, date, state, start_time, updated_at) VALUES (?, '2026-12-08', 'kept', NULL, '2026-12-08T22:00:00.000Z')", [id!]);
  const event = (await events.get(id!))!;
  // With the strip of days, with the checkboxes, and weeks later
  for (const [next, by] of [[{ date: '2026-12-03', repeatDays: ['thu'] }, 2], [{ repeatDays: ['thu'] }, 2], [{ date: '2026-12-17', repeatDays: ['thu'] }, 2], [{ date: '2026-11-30', repeatDays: ['mon'] }, -1]] as const) {
    expect(changedSeries(event, { ...event, ...next, repeatDays: [...next.repeatDays] })?.shift.by).toBe(by);
  }
  expect(changedSeries(event, { ...event, title: 'Other' })).toBeNull();
  const next = { ...event, date: '2026-12-03', repeatDays: ['thu' as const] };
  const { skips, shift } = changedSeries(event, next)!;
  await events.change(id!, next, skips, shift);
  expect((await events.between('2026-12-01', '2026-12-31')).map(({ date }) => date)).toEqual(['2026-12-03', '2026-12-10', '2026-12-24', '2026-12-31']);
  expect(await db.all('SELECT date FROM lived')).toEqual([{ date: '2026-12-10' }]);
});
