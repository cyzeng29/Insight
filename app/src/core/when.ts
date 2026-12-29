import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
import { addDays, daysBetween, formatDate } from './dates.ts';
import { firstDate } from './events.ts';
import { DAY, minutesOf, timeOf, type EventInput } from './schedule.ts';
import { shortTime } from './words.ts';

/** The day and time of an event as one short line: "Tomorrow, 5 to 5:30 PM". */

const LONG: Record<Weekday, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};

/** "Today", "Friday", "Sat, Jan 9". */
export function dayWords(date: string, today: string): string {
  const away = daysBetween(today, date);
  if (away >= -1 && away <= 1) return ['Yesterday', 'Today', 'Tomorrow'][away + 1]!;
  if (away > 0 && away < 7) return formatDate(date, { weekday: 'long' });
  // Near the turn of the year the month says enough.
  const far = Math.abs(away) > 180;
  return formatDate(date, { weekday: 'short', month: 'short', day: 'numeric', ...(far && { year: 'numeric' }) });
}

/** "Every Monday", "Weekdays", "Mon, Wed and Fri". */
export function repeatWords(days: Weekday[]): string {
  const sorted = WEEKDAYS.filter((day) => days.includes(day));
  const all = sorted.join();
  if (sorted.length === 7) return 'Every day';
  if (all === 'mon,tue,wed,thu,fri') return 'Weekdays';
  if (all === 'sat,sun') return 'Weekends';
  if (sorted.length === 1) return `Every ${LONG[sorted[0]!]}`;
  const names = sorted.map((day) => LONG[day].slice(0, 3));
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "5 to 5:30 PM", "11 AM to 1 PM", "5 PM". */
export function timeWords(startTime: string, endTime: string | null): string {
  const [start, end] = [minutesOf(startTime), endTime ? minutesOf(endTime) : null];
  if (end === null) return shortTime(start);
  const same = end > start && start < 720 === end < 720;
  return `${same ? shortTime(start).slice(0, -3) : shortTime(start)} to ${shortTime(end)}`;
}

type When = Pick<EventInput, 'startTime' | 'endTime' | 'allDay' | 'repeatDays' | 'repeatUntil'> & { date: string | null };

/** All of it. What is missing is said. */
export function whenLine({ date, startTime, endTime, allDay, repeatDays, repeatUntil }: When, today: string): string {
  const time = allDay ? 'all day' : startTime ? timeWords(startTime, endTime) : 'no time yet';
  return `${date ? daysWords({ date, repeatDays, repeatUntil }, today) : 'No day yet'}, ${time}`;
}

/** "Tomorrow", or "Weekdays until Feb 28". */
export function daysWords({ date, repeatDays, repeatUntil }: Pick<EventInput, 'date' | 'repeatDays' | 'repeatUntil'>, today: string): string {
  if (repeatDays.length === 0) return dayWords(date, today);
  const first = firstDate({ date, repeatDays });
  const short = (day: string) => formatDate(day, { month: 'short', day: 'numeric' });
  // It starts with the next one, or it already did: then nothing needs to be said.
  const later = first > addDays(today, 6) ? ` from ${short(first)}` : '';
  return `${repeatWords(repeatDays)}${later}${repeatUntil ? ` until ${short(repeatUntil)}` : ''}`;
}

/** Another start, with the same length. `usual` is the length in minutes if there is no end yet. */
export function startAt<T extends Pick<EventInput, 'startTime' | 'endTime' | 'allDay'>>(input: T, startTime: string, usual?: number | null): T {
  const length = input.startTime && input.endTime ? (minutesOf(input.endTime) - minutesOf(input.startTime) + DAY) % DAY : usual;
  return { ...input, startTime, endTime: length ? timeOf(minutesOf(startTime) + length) : null, allDay: false };
}
