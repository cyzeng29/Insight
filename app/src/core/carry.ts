import { WEEKDAYS } from '../../../shared/contracts.ts';
import { addDays, daysBetween, formatDate } from './dates.ts';
import { DAY, dayPlan, timeOf, weekdayOf, type EventInput, type Kind, type Occurrence, type PlannedEvent, type Span } from './schedule.ts';
import { firstDate, type Shift } from './events.ts';
import { formatTime } from './words.ts';

/** Moving an event with a finger or the arrow keys: where it can go, and what is saved. Nothing here knows about the screen. */

export const STEP = 15;

/** Where an event is, or would be. */
export interface Place {
  date: string;
  start: number;
  /** Goes past 24:00 when it ends the next day. */
  end: number;
  kind: Kind;
  openEnded: boolean;
}

export const placeOf = ({ date, start, end, realEnd, kind, openEnded }: Occurrence): Place => ({
  date, start, end: realEnd ?? end, kind: kind === 'phone' ? 'work' : kind, openEnded,
});
export const samePlace = (a: Place, b: Place) =>
  a.date === b.date && a.start === b.start && a.end === b.end && a.kind === b.kind && a.openEnded === b.openEnded;

/** Moves it, keeping its length. The start stays on this day. */
export function shiftTo(place: Place, start: number, from = 0, to = DAY - STEP): Place {
  const next = Math.max(from, Math.min(to, start));
  return { ...place, start: next, end: next + place.end - place.start };
}
/** Changes the length. An event without an end gets one. */
export const stretchTo = (place: Place, end: number, last = place.start + DAY - STEP): Place => ({
  ...place, end: Math.max(place.start + STEP, Math.min(last, end)), openEnded: false,
});
export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP;

const isOne = (one: Occurrence, other: Occurrence) => one.eventId === other.eventId && one.date === other.date;

/** The week as it would be with this event in its new place. */
export const withMoved = (all: Occurrence[], one: Occurrence, to: Place): Occurrence[] =>
  all.map((other) => (isOne(one, other) ? { ...other, ...to } : other));

/** The hours the week shows, the same for each of its days, so that nothing jumps from day to day. */
export function hoursOf(all: Occurrence[], dates: string[]): Span {
  const blocks = dates.flatMap((date) => dayPlan(all, date).blocks);
  const first = Math.min(8 * 60, ...blocks.map(({ start }) => start));
  const last = Math.max(22 * 60, ...blocks.map(({ end }) => end));
  // An hour of air on both ends, to drag into.
  return { start: Math.max(0, Math.floor(first / 60) - 1) * 60, end: Math.min(24, Math.ceil(last / 60) + 1) * 60 };
}

export interface Column {
  at: number;
  of: number;
}
/** Puts what overlaps side by side. Short events take up at least `least` minutes on the screen. */
export function columnsOf(blocks: Span[], least = 30): Column[] {
  const found: Column[] = blocks.map(() => ({ at: 0, of: 1 }));
  const order = blocks.map((_, i) => i).sort((a, b) => blocks[a]!.start - blocks[b]!.start || blocks[b]!.end - blocks[a]!.end);
  let group: number[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const i of group) found[i]!.of = ends.length;
    [group, ends] = [[], []];
  };
  for (const i of order) {
    const { start, end } = blocks[i]!;
    if (ends.every((last) => last <= start)) close();
    const free = ends.findIndex((last) => last <= start);
    const at = free < 0 ? ends.length : free;
    ends[at] = Math.max(end, start + least);
    found[i]!.at = at;
    group.push(i);
  }
  close();
  return found;
}

/** What to save for a single event, or for one date of a repeat. */
export const movedInput = (input: EventInput, to: Place): EventInput => ({
  ...input, date: to.date, kind: to.kind, startTime: timeOf(to.start), endTime: to.openEnded ? null : timeOf(to.end),
});

/**
 * What to save when every date of a repeat moves along. On another weekday, that weekday takes the place of the old one.
 * Null if it already happens on that weekday: two of one series cannot be on the same day.
 */
export function movedSeries(event: PlannedEvent, from: string, to: Place): { input: EventInput; skips: string[] } | null {
  const { id: _, skips, ...input } = event;
  const moved = { ...movedInput(input, to), date: event.date };
  const by = daysBetween(from, to.date);
  if (by === 0) return { input: moved, skips };
  const { repeatDays, repeatUntil } = event;
  const [old, next] = [weekdayOf(from), weekdayOf(to.date)];
  if (repeatDays.includes(next)) return null;
  const alone = repeatDays.length === 1;
  const days = WEEKDAYS.filter((day) => day === next || (day !== old && repeatDays.includes(day)));

  // The first and the last one move too, also past the ends that the repeat had.
  const nearest = (date: string, step: 1 | -1) => {
    while (weekdayOf(date) !== old) date = addDays(date, step);
    return addDays(date, by);
  };
  const [first, last] = [nearest(event.date, 1), repeatUntil && nearest(repeatUntil, -1)];
  const start = alone || first < event.date ? first : event.date;
  const until = last && (alone || last > repeatUntil!) ? last : repeatUntil;
  // Near those ends, the new weekdays would also fall on dates that nothing was planned for.
  const was = (date: string) => date >= event.date && (!repeatUntil || date <= repeatUntil) && repeatDays.includes(weekdayOf(date));
  const extra = Array.from({ length: 14 }, (_, i) => [addDays(start, i), ...(until ? [addDays(until, -i)] : [])])
    .flat()
    .filter((date) => days.includes(weekdayOf(date)) && !was(weekdayOf(date) === next ? addDays(date, -by) : date));
  const kept = skips.filter(was).map((date) => (weekdayOf(date) === old ? addDays(date, by) : date));
  return {
    input: { ...moved, date: start, repeatDays: days, repeatUntil: until },
    skips: [...new Set([...kept, ...extra])].sort(),
  };
}

/**
 * What else to save when a weekly repeat was given another weekday in the form: the dates that were taken out of it
 * and the answers move along. Otherwise a cancelled class would come back, and a run would be counted twice.
 */
export function changedSeries({ date, repeatDays, skips }: PlannedEvent, next: EventInput): { skips: string[]; shift: Shift } | null {
  if (repeatDays.length !== 1 || next.repeatDays.length !== 1 || repeatDays[0] === next.repeatDays[0]) return null;
  const by = daysBetween(date, firstDate(next)) % 7;
  return { skips: skips.map((one) => addDays(one, by)), shift: { from: date, by } };
}

/** "Moved to Tuesday", or whatever changed most. */
export function movedLine(from: Place, to: Place): string {
  if (from.date !== to.date) return `Moved to ${formatDate(to.date, { weekday: 'long' })}${from.start === to.start ? '' : `, ${formatTime(to.start)}`}`;
  if (from.kind !== to.kind) return `Moved to ${to.kind === 'work' ? 'Work' : 'Life'}${from.start === to.start ? '' : `, ${formatTime(to.start)}`}`;
  return from.start === to.start ? `Ends at ${formatTime(to.end)}` : `Moved to ${formatTime(to.start)}`;
}
