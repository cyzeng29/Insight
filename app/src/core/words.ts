import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
import { formatDate } from './dates.ts';
import { freeGaps, longest, nextBlock, type DayPlan, type Occurrence, type Span } from './schedule.ts';

/** Turning times and plans into words. */

/** The part of a day in which free time is worth pointing out. */
export const WAKING: Span = { start: 8 * 60, end: 22 * 60 };

export function formatTime(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function formatSpan(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ') || '0 min';
}

export const formatBlock = (block: Occurrence): string =>
  block.openEnded ? formatTime(block.start) : `${formatTime(block.start)} to ${formatTime(block.end)}`;

const DAY_NAMES: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
export const dayName = (day: Weekday) => DAY_NAMES[day];

export function formatRepeat(days: Weekday[], until: string | null): string {
  const sorted = WEEKDAYS.filter((day) => days.includes(day));
  const names =
    sorted.length === 7 ? 'day' : sorted.join() === WEEKDAYS.slice(0, 5).join() ? 'weekday' : sorted.map(dayName).join(', ');
  return `Every ${names}${until ? ` until ${formatDate(until, { month: 'short', day: 'numeric' })}` : ''}`;
}

/** The longest stretch of free waking time from now on. */
export const freeTime = (plan: DayPlan, now: number): Span | null => {
  const from = Math.max(WAKING.start, now);
  return from < WAKING.end ? longest(freeGaps(plan.blocks, from, WAKING.end)) : null;
};

/** Everything the dial shows, for people who don't see it. */
export function dialLabel(plan: DayPlan, now: number): string {
  const start = `Now ${formatTime(now)}.`;
  if (plan.blocks.length === 0 && plan.allDay.length === 0) return `${start} Nothing planned.`;
  const next = nextBlock(plan.blocks, now);
  const free = freeTime(plan, now);
  return [
    start,
    next && `Next: ${next.title} at ${formatTime(next.start)}.`,
    ...plan.allDay.map((one) => `${one.title}, all day.`),
    ...plan.blocks.map((block) => `${block.title}, ${formatBlock(block)}.`),
    free && `Longest free time: ${formatTime(free.start)} to ${formatTime(free.end)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}
