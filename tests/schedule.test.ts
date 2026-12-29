import { describe, expect, test } from 'vitest';
import { addDays } from '../app/src/core/dates.ts';
import {
  dayPlan, freeGaps, nextBlock, occurrences, overlapping, totalsOf, weekStart, type PlannedEvent,
} from '../app/src/core/schedule.ts';
import { dialLabel, formatBlock } from '../app/src/core/words.ts';

const weekTotals = (events: PlannedEvent[], monday: string) => totalsOf(occurrences(events, monday, addDays(monday, 6)), monday);

let n = 0;
const event = (over: Partial<PlannedEvent>): PlannedEvent => ({
  id: `e${++n}`, title: 'Event', kind: 'work', date: '2026-12-28', startTime: '09:00', endTime: '10:00',
  allDay: false, repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, skips: [], ...over,
});
const dates = (events: PlannedEvent[], from: string, to: string) => occurrences(events, from, to).map((o) => o.date);
const plan = (events: PlannedEvent[], date: string) => dayPlan(occurrences(events, date, date), date);

describe('repeats', () => {
  test('a single event appears on its date only', () => {
    expect(dates([event({})], '2026-12-01', '2027-01-31')).toEqual(['2026-12-28']);
  });
  test('a weekly event appears on its weekdays from its first date', () => {
    const standup = event({ date: '2026-12-30', repeatDays: ['mon', 'wed', 'fri'] });
    expect(dates([standup], '2026-12-28', '2027-01-04')).toEqual(['2026-12-30', '2027-01-01', '2027-01-04']);
  });
  test('stops after its last date and leaves out skipped dates', () => {
    const run = event({ repeatDays: ['mon'], repeatUntil: '2027-01-11', skips: ['2027-01-04'] });
    expect(dates([run], '2026-12-28', '2027-02-28')).toEqual(['2026-12-28', '2027-01-11']);
  });
  test('keeps its clock time across a clock change', () => {
    const early = event({ date: '2026-03-07', repeatDays: ['sat', 'sun', 'mon'], startTime: '09:00' });
    const found = occurrences([early], '2026-03-07', '2026-03-09');
    expect(found.map((o) => [o.date, o.start])).toEqual([['2026-03-07', 540], ['2026-03-08', 540], ['2026-03-09', 540]]);
  });
});

describe('a day', () => {
  test('is ordered by time, with all-day items apart', () => {
    const day = plan([event({ title: 'late', startTime: '20:00', endTime: '21:00' }), event({ title: 'early' }), event({ title: 'due', allDay: true, startTime: null, endTime: null })], '2026-12-28');
    expect(day.blocks.map((b) => b.title)).toEqual(['early', 'late']);
    expect(day.allDay.map((b) => b.title)).toEqual(['due']);
  });
  test('an event past midnight shows on both days', () => {
    const night = [event({ startTime: '23:00', endTime: '01:30' })];
    expect(plan(night, '2026-12-28').blocks).toMatchObject([{ start: 1380, end: 1440, realEnd: 1530 }]);
    expect(formatBlock(plan(night, '2026-12-28').blocks[0]!)).toBe('11:00 PM to 1:30 AM');
    expect(dialLabel(plan(night, '2026-12-28'), 540)).toContain('11:00 PM to 1:30 AM');
    expect(plan(night, '2026-12-29').blocks).toMatchObject([{ start: 0, end: 90 }]);
    expect(plan(night, '2026-12-30').blocks).toEqual([]);
  });
  test('an event without an end takes up an hour and says so', () => {
    expect(plan([event({ endTime: null })], '2026-12-28').blocks).toMatchObject([{ start: 540, end: 600, openEnded: true }]);
  });
  test('finds free time between events', () => {
    const { blocks } = plan([event({ startTime: '09:00', endTime: '12:00' }), event({ startTime: '11:00', endTime: '11:30' }), event({ startTime: '15:00', endTime: '16:00' })], '2026-12-28');
    expect(freeGaps(blocks, 480, 1320)).toEqual([{ start: 480, end: 540 }, { start: 720, end: 900 }, { start: 960, end: 1320 }]);
  });
  test('a full window has no free time, and an empty one is all free', () => {
    const { blocks } = plan([event({ startTime: '07:00', endTime: '23:00' })], '2026-12-28');
    expect(freeGaps(blocks, 480, 1320)).toEqual([]);
    expect(freeGaps([], 480, 1320)).toEqual([{ start: 480, end: 1320 }]);
  });
  test('knows what is next', () => {
    const { blocks } = plan([event({ title: 'a' }), event({ title: 'b', startTime: '14:00', endTime: '15:00' })], '2026-12-28');
    expect(nextBlock(blocks, 500)?.title).toBe('a');
    expect(nextBlock(blocks, 545)?.title).toBe('b');
    expect(nextBlock(blocks, 900)).toBeNull();
  });
});

describe('a week', () => {
  test('starts on Monday', () => {
    expect(['2026-12-27', '2026-12-28', '2027-01-03'].map(weekStart)).toEqual(['2026-12-21', '2026-12-28', '2026-12-28']);
  });
  test('adds up hours by kind, worked out by hand', () => {
    const events = [
      event({ repeatDays: ['mon', 'tue', 'wed', 'thu', 'fri'], startTime: '09:00', endTime: '09:15' }), // 5 x 15 = 75
      event({ startTime: '14:00', endTime: '16:00' }), // 120
      event({ kind: 'life', repeatDays: ['mon', 'sat'], startTime: '07:00', endTime: '08:00' }), // 2 x 60
      event({ kind: 'life', date: '2027-01-03', startTime: '23:00', endTime: '02:00' }), // only 60 before the week ends
      event({ kind: 'life', endTime: null }), // no end: not counted
      event({ allDay: true, startTime: null, endTime: null }),
    ];
    expect(weekTotals(events, '2026-12-28')).toEqual({ work: 195, life: 180, uncounted: 1 });
  });
  test('counts the part of last Sunday night that falls in this week', () => {
    expect(weekTotals([event({ date: '2026-12-27', startTime: '23:00', endTime: '02:00' })], '2026-12-28')).toEqual({ work: 120, life: 0, uncounted: 0 });
  });
});

test('finds overlaps, but not with back-to-back events or itself', () => {
  const existing = [event({ title: 'class', startTime: '10:00', endTime: '11:00' }), event({ title: 'lab', startTime: '12:00', endTime: '13:00' })];
  const planned = occurrences(existing, '2026-12-28', '2026-12-28');
  expect(overlapping(event({ startTime: '10:30', endTime: '12:00' }), planned).map((o) => o.title)).toEqual(['class']);
  expect(overlapping(event({ startTime: '11:00', endTime: '12:00' }), planned)).toEqual([]);
  expect(overlapping(existing[0]!, planned)).toEqual([]);
  expect(overlapping(event({ date: '2026-12-27', startTime: '23:00', endTime: '11:00' }), planned).map((o) => o.title)).toEqual(['class']);
});
