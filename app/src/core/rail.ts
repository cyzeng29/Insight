import { STEP } from './carry.ts';
import { needsSupport } from './care.ts';
import { periodStart, type LifeItem } from './life.ts';
import { DAY, freeGaps, type Span } from './schedule.ts';
import { mayOffer } from './suggest.ts';
import { WAKING } from './words.ts';
import { clamp, dayOf } from './wheel.ts';

/**
 * Filling free time from the list in Life. Times are those of the wheel: minutes after today's midnight, and past
 * 1440 for the days that come.
 */

/** What can still be planned on a day of the wheel: on today, from the next quarter of an hour. */
export function freeParts(blocks: Span[], day: number, now: number): Span[] {
  const [first, last] = [day * DAY, (day + 1) * DAY];
  const from = Math.max(first, Math.ceil(now / STEP) * STEP);
  if (from >= last) return [];
  return freeGaps(blocks.filter(({ start, end }) => end > from && start < last), from, last).filter(({ start, end }) => end - start >= STEP);
}

/** The free time around a moment. By day it ends at bedtime, not at midnight. Null where something is planned, or in the past. */
export function slotAt(blocks: Span[], time: number, now: number): Span | null {
  const day = dayOf(time);
  const part = freeParts(blocks, day, now).find(({ start, end }) => time >= start - STEP && time < end);
  if (!part) return null;
  const bedtime = day * DAY + WAKING.end;
  const wakes = day * DAY + WAKING.start;
  return {
    start: part.start < wakes && time >= wakes && part.end > wakes ? wakes : part.start,
    end: part.end > bedtime && time < bedtime - 30 && part.start < bedtime ? bedtime : part.end,
  };
}

/** The start closest to the one that is wished for, in the parts where it fits */
export function fitNear(parts: Span[], wish: number, minutes: number): number | null {
  const starts = parts
    .filter(({ start, end }) => end - start >= minutes)
    .map(({ start, end }) => clamp(wish, start, end - minutes));
  return starts.length > 0 ? starts.reduce((a, b) => (Math.abs(b - wish) < Math.abs(a - wish) ? b : a)) : null;
}

/** The parts of a slot that are still free. */
export const partsIn = (slot: Span, parts: Span[]): Span[] =>
  parts.map(({ start, end }) => ({ start: Math.max(start, slot.start), end: Math.min(end, slot.end) })).filter(({ start, end }) => end - start >= STEP);

export const longestOf = (parts: Span[]): number => Math.max(0, ...parts.map(({ start, end }) => end - start));

/** What hangs on the rail for a date: resolutions that are still open in its week, month or year, then what is wanted once. */
export function ordersFor(items: LifeItem[], date: string, today: string): LifeItem[] {
  const open = items.filter((item) => {
    if (!mayOffer(item, today) || needsSupport(item.title) || item.plannedDates.includes(date)) return false;
    if (!item.target) return item.plannedDates.length === 0;
    const { count, period } = item.target;
    const start = periodStart(date, period);
    const done = start === periodStart(today, period) ? item.progress : 0;
    return done + item.plannedDates.filter((one) => periodStart(one, period) === start).length < count;
  });
  return [...open.filter((item) => item.target), ...open.filter((item) => !item.target)];
}

/** "30 min", "1 hr", "1.5 hrs". */
export function hoursLine(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 15) / 4;
  return `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
}
export const LENGTHS = [30, 60, 120, 180];

/** Puts parts together that touch. */
export function joined(all: Span[], next: Span): Span[] {
  const last = all.at(-1);
  if (!last || next.start > last.end) return [...all, next];
  return [...all.slice(0, -1), { start: last.start, end: Math.max(last.end, next.end) }];
}
