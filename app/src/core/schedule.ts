import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
import { addDays, toDate } from './dates.ts';

/** Working out which events fall on which day. Times are clock times in minutes after midnight. */

export const DAY = 24 * 60;
/** How much room an event without an end time takes up. */
const OPEN_ENDED_MINUTES = 60;

export type Kind = 'work' | 'life';

export interface EventInput {
  title: string;
  kind: Kind;
  /** The first date it happens. */
  date: string;
  startTime: string | null;
  /** At or before the start means the next day. Missing means not known. */
  endTime: string | null;
  allDay: boolean;
  /** Weekdays it repeats on. Empty for a single event. */
  repeatDays: Weekday[];
  repeatUntil: string | null;
  /** The words it was planned from. */
  sourceText: string | null;
  /** The bucket list item or resolution this is for. */
  lifeItemId: string | null;
}

export interface PlannedEvent extends EventInput {
  id: string;
  /** Dates of a repeat that were removed. */
  skips: string[];
}

/** One event on one date. */
export interface Occurrence {
  eventId: string;
  title: string;
  /** Events from the iPhone's calendar have no work or life kind. */
  kind: Kind | 'phone';
  date: string;
  allDay: boolean;
  start: number;
  /** Goes past 24:00 when it ends the next day. */
  end: number;
  /** The end in minutes after this date's midnight, if `end` was cut off at the next one. */
  realEnd?: number;
  openEnded: boolean;
  repeats: boolean;
  lifeItemId?: string | null;
}

export interface DayPlan {
  allDay: Occurrence[];
  /** In order of start, and cut off at midnight on both sides. */
  blocks: Occurrence[];
}

export interface Span {
  start: number;
  end: number;
}

export const weekdayOf = (date: string): Weekday => WEEKDAYS[(toDate(date).getDay() + 6) % 7]!;

export const weekStart = (date: string): string => addDays(date, -WEEKDAYS.indexOf(weekdayOf(date)));

export const weekDates = (monday: string): string[] => WEEKDAYS.map((_, i) => addDays(monday, i));

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours! * 60 + minutes!;
}

/** "17:30". Past midnight it is a time of the next day. */
export function timeOf(minutes: number): string {
  const at = ((minutes % DAY) + DAY) % DAY;
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

function datesBetween(from: string, to: string): string[] {
  const dates = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

function happensOn(event: PlannedEvent, date: string): boolean {
  if (event.repeatDays.length === 0) return date === event.date;
  return (
    date >= event.date &&
    (!event.repeatUntil || date <= event.repeatUntil) &&
    event.repeatDays.includes(weekdayOf(date)) &&
    !event.skips.includes(date)
  );
}

function occurrence(event: PlannedEvent, date: string): Occurrence {
  const start = event.startTime ? minutesOf(event.startTime) : 0;
  const end = event.endTime ? minutesOf(event.endTime) : start + OPEN_ENDED_MINUTES;
  return {
    eventId: event.id,
    title: event.title,
    kind: event.kind,
    date,
    allDay: event.allDay,
    start,
    end: event.allDay ? DAY : end <= start ? end + DAY : end,
    openEnded: !event.allDay && !event.endTime,
    repeats: event.repeatDays.length > 0,
    lifeItemId: event.lifeItemId,
  };
}

/** Everything that touches these dates, including what runs over from the night before. */
export function occurrences(events: PlannedEvent[], from: string, to: string): Occurrence[] {
  return datesBetween(addDays(from, -1), to).flatMap((date) =>
    events
      .filter((event) => happensOn(event, date))
      .map((event) => occurrence(event, date))
      .filter((one) => date >= from || one.end > DAY),
  );
}

export function dayPlan(all: Occurrence[], date: string): DayPlan {
  const yesterday = addDays(date, -1);
  const today = all.filter((one) => one.date === date);
  const overnight = all
    .filter((one) => one.date === yesterday && one.end > DAY)
    .map((one) => ({ ...one, start: 0, end: one.end - DAY }));
  return {
    allDay: today.filter((one) => one.allDay),
    blocks: [...overnight, ...today.filter((one) => !one.allDay)]
      .map((one) => (one.end > DAY ? { ...one, end: DAY, realEnd: one.end } : one))
      .sort((a, b) => a.start - b.start || a.end - b.end),
  };
}

export function freeGaps(blocks: Span[], from: number, to: number): Span[] {
  const gaps: Span[] = [];
  let free = from;
  for (const block of [...blocks].sort((a, b) => a.start - b.start)) {
    if (block.start > free) gaps.push({ start: free, end: Math.min(block.start, to) });
    free = Math.max(free, block.end);
    if (free >= to) return gaps;
  }
  return [...gaps, { start: free, end: to }];
}

export const longest = (gaps: Span[]): Span | null =>
  gaps.reduce<Span | null>((best, gap) => (!best || gap.end - gap.start > best.end - best.start ? gap : best), null);

export const nextBlock = (blocks: Occurrence[], now: number): Occurrence | null =>
  blocks.find((block) => block.start >= now) ?? null;

export interface Totals {
  work: number;
  life: number;
  /** Events left out because they have no end time. */
  uncounted: number;
}

export const totalsOf = (all: Occurrence[], monday: string): Totals => sumOf(all, weekDates(monday));

export function sumOf(all: Occurrence[], dates: string[]): Totals {
  const totals: Totals = { work: 0, life: 0, uncounted: 0 };
  for (const date of dates) {
    for (const block of dayPlan(all, date).blocks) {
      if (block.kind === 'phone') continue;
      if (block.openEnded) totals.uncounted += block.date === date ? 1 : 0;
      else totals[block.kind] += block.end - block.start;
    }
  }
  return totals;
}

/** What is already planned at the same time as this event. */
export function overlapping(event: PlannedEvent, planned: Occurrence[]): Occurrence[] {
  const others = planned.filter((one) => !one.allDay && one.eventId !== event.id);
  if (event.allDay || others.length === 0) return [];
  const dates = others.map((one) => one.date).sort();
  const mine = occurrences([event], addDays(dates[0]!, -1), addDays(dates.at(-1)!, 1));
  const at = (one: Occurrence) => (Date.parse(`${one.date}T00:00:00Z`) / 60_000);
  return others.filter((other) =>
    mine.some((one) => at(one) + one.start < at(other) + other.end && at(other) + other.start < at(one) + one.end),
  );
}
