import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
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
  block.openEnded ? formatTime(block.start) : `${formatTime(block.start)} to ${formatTime(block.realEnd ?? block.end)}`;

const DAY_NAMES: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
export const dayName = (day: Weekday) => DAY_NAMES[day];

/** For small labels: "M–F", "Tue·Sat". */
export function shortDays(days: Weekday[]): string {
  const sorted = WEEKDAYS.filter((day) => days.includes(day));
  if (sorted.length === 7) return 'Daily';
  return sorted.join() === WEEKDAYS.slice(0, 5).join() ? 'M–F' : sorted.map(dayName).join('·');
}

/** For small labels: "7 PM". */
export const shortTime = (minutes: number): string => formatTime(minutes).replace(':00', '');

/** The time as a clock face shows it, without AM or PM. */
export const clockTime = (minutes: number): string => formatTime(minutes).split(' ')[0]!;

/** A guess at how long something takes: "~2 hrs". */
export function aboutSpan(minutes: number): string {
  if (minutes < 60) return `~${minutes} min`;
  const hours = Math.round(minutes / 30) / 2;
  return `~${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
}

/** For small labels: "2.5h". */
export const shortSpan = (minutes: number): string => (minutes > 0 && minutes < 60 ? `${minutes}min` : `${Math.round(minutes / 6) / 10}h`);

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

/** What, and when: "Call Grandma" and "in 3 h 43 min". The two parts are never broken inside. */
export function splitLine(text: string): [what: string, when: string] {
  const found = /^(.+) ((?:in|until) \d.*)$/.exec(text);
  return found ? [found[1]!, found[2]!] : [text, ''];
}

const NUMBERS = ['nothing', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const number = (n: number) => NUMBERS[n] ?? String(n);
/** "once", "twice", "three times". */
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${number(n)} times`);
