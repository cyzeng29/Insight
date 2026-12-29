import { expect, test } from 'vitest';
import { savedLine, startAt, whenLine } from '../app/src/core/when.ts';

const TODAY = '2026-12-29'; // A Tuesday
const input = { date: TODAY as string | null, startTime: '17:00' as string | null, endTime: '17:30' as string | null, allDay: false, repeatDays: [], repeatUntil: null };

test.each([
  [{}, 'Today, 5 to 5:30 PM'],
  [{ date: '2026-12-30' }, 'Tomorrow, 5 to 5:30 PM'],
  [{ date: '2026-12-28' }, 'Yesterday, 5 to 5:30 PM'],
  [{ date: '2027-01-04' }, 'Monday, 5 to 5:30 PM'],
  [{ date: '2027-01-05' }, 'Tue, Jan 5, 5 to 5:30 PM'],
  [{ date: '2027-12-01' }, 'Wed, Dec 1, 2027, 5 to 5:30 PM'],
  [{ startTime: '11:00', endTime: '13:15' }, 'Today, 11 AM to 1:15 PM'],
  [{ startTime: '23:00', endTime: '01:00' }, 'Today, 11 PM to 1 AM'],
  [{ startTime: '23:00', endTime: '22:00' }, 'Today, 11 PM to 10 PM'],
  [{ endTime: null }, 'Today, 5 PM'],
  [{ startTime: null, endTime: null }, 'Today, no time yet'],
  [{ date: null }, 'No day yet, 5 to 5:30 PM'],
  [{ allDay: true }, 'Today, all day'],
  [{ repeatDays: ['tue'] as const }, 'Every Tuesday, 5 to 5:30 PM'],
  [{ repeatDays: ['mon', 'wed', 'fri'] as const }, 'Mon, Wed and Fri, 5 to 5:30 PM'],
  [{ repeatDays: ['mon', 'tue', 'wed', 'thu', 'fri'] as const, repeatUntil: '2027-02-28' }, 'Weekdays until Feb 28, 5 to 5:30 PM'],
  [{ date: '2027-01-05', repeatDays: ['mon'] as const }, 'Every Monday from Jan 11, 5 to 5:30 PM'],
])('%j reads as "%s"', (change, line) => {
  expect(whenLine({ ...input, ...change, repeatDays: [...(('repeatDays' in change && change.repeatDays) || [])] }, TODAY)).toBe(line);
});

test('another start keeps the length, also over midnight', () => {
  const at = (startTime: string | null, endTime: string | null, next: string, usual?: number) => startAt({ startTime, endTime, allDay: false }, next, usual).endTime;
  expect(at('17:00', '17:30', '23:45')).toBe('00:15');
  expect(at('23:00', '01:00', '20:00')).toBe('22:00');
  expect(at('17:00', null, '18:00')).toBeNull();
  expect(at(null, null, '18:00', 30)).toBe('18:30');
});

test('the message says what was saved and when it is', () => {
  const line = (change: object) => savedLine('Added', [{ ...input, title: 'Dentist', repeatDays: [], ...change }], TODAY);
  expect(line({})).toBe('Added: Dentist, today 5 PM');
  expect(line({ date: '2026-12-30', startTime: '18:15' })).toBe('Added: Dentist, tomorrow 6:15 PM');
  expect(line({ date: '2027-01-04' })).toBe('Added: Dentist, Monday 5 PM');
  expect(line({ date: '2027-01-09' })).toBe('Added: Dentist, Sat, Jan 9, 5 PM');
  expect(line({ allDay: true })).toBe('Added: Dentist, today');
  expect(line({ repeatDays: ['tue'] })).toBe('Added: Dentist, every Tuesday 5 PM');
  expect(line({ date: null })).toBe('Added: Dentist, in Life');
  const all = ['Gym', 'Lunch', 'Run'].map((title) => ({ ...input, repeatDays: [], title }));
  expect(savedLine('Added', all.slice(0, 2), TODAY)).toBe('Added: Gym and Lunch');
  expect(savedLine('Added', all, TODAY)).toBe('Added: Gym, Lunch and 1 more');
  expect(savedLine('Changed', [{ ...all[0]!, title: 'A name that goes on and on and on, much longer than a message' }], TODAY)).toMatch(/^Changed: .{38,41}…, today 5 PM$/);
});
