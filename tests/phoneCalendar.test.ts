import { expect, test } from 'vitest';
import { phoneOccurrences } from '../app/src/core/phoneCalendar.ts';
import { dayPlan } from '../app/src/core/schedule.ts';
import { dialLabel, formatBlock, formatSpan, formatTime } from '../app/src/core/words.ts';

const at = (iso: string) => new Date(iso).getTime();
const event = (start: string, end: string, isAllDay = false) => ({ id: 'x', title: 'Dentist', startDate: at(start), endDate: at(end), isAllDay });

test('a timed event keeps its local times', () => {
  expect(phoneOccurrences([event('2026-12-28T09:30:00', '2026-12-28T10:15:00')])).toMatchObject([
    { date: '2026-12-28', start: 570, end: 615, kind: 'phone', allDay: false },
  ]);
});

test('a long event covers each day it touches', () => {
  const all = phoneOccurrences([event('2026-12-28T22:00:00', '2026-12-30T01:00:00')]);
  expect(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].map((d) => dayPlan(all, d).blocks.map((b) => [b.start, b.end]))).toEqual([
    [[1320, 1440]], [[0, 1440]], [[0, 60]], [],
  ]);
});

test('an event past midnight is described with its real end', () => {
  const [first, second] = phoneOccurrences([event('2026-12-28T22:00:00', '2026-12-29T01:30:00')]);
  expect(formatBlock(first!)).toBe('10:00 PM to 1:30 AM');
  expect(formatBlock(second!)).toBe('12:00 AM to 1:30 AM');
});

test('an all-day event does not leak into the next day', () => {
  expect(phoneOccurrences([event('2026-12-28T00:00:00', '2026-12-29T00:00:00', true)]).map((o) => o.date)).toEqual(['2026-12-28']);
  expect(phoneOccurrences([event('2026-12-28T00:00:00', '2026-12-29T23:59:59', true)]).map((o) => o.date)).toEqual(['2026-12-28', '2026-12-29']);
});

test('an event ending at midnight stays on its day', () => {
  expect(phoneOccurrences([event('2026-12-28T22:00:00', '2026-12-29T00:00:00')])).toMatchObject([{ date: '2026-12-28', start: 1320, end: 1440 }]);
});

test('times read naturally', () => {
  expect([0, 540, 720, 870, 1440].map(formatTime)).toEqual(['12:00 AM', '9:00 AM', '12:00 PM', '2:30 PM', '12:00 AM']);
  expect([15, 60, 90, 120].map(formatSpan)).toEqual(['15 min', '1 h', '1 h 30 min', '2 h']);
});

test('the dial says everything it shows', () => {
  const plan = dayPlan(phoneOccurrences([event('2026-12-28T09:30:00', '2026-12-28T10:15:00')]), '2026-12-28');
  expect(dialLabel(plan, 480)).toBe('Now 8:00 AM. Next: Dentist at 9:30 AM. Dentist, 9:30 AM to 10:15 AM. Longest free time: 10:15 AM to 10:00 PM.');
  expect(dialLabel({ allDay: [], blocks: [] }, 480)).toBe('Now 8:00 AM. Nothing planned.');
});
