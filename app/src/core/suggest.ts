import { addDays } from './dates.ts';
import { periodStart, type LifeItem } from './life.ts';
import { dayPlan, freeGaps, weekdayOf, type Occurrence, type Span } from './schedule.ts';
import { WAKING } from './words.ts';

export interface Suggestion {
  item: LifeItem;
  date: string;
  start: number;
  end: number;
}

const DAYS = 7;
/** Starts are on the quarter hour, or at least on five minutes, wherever one fits. */
const STEPS = [15, 5];
/** Free time wanted before and after. */
const MARGIN = 15;
export const DEFAULT_ESTIMATE = 60;
/** What takes longer than this is for a weekend, by day. The evening is for short things. */
const SHORT = 90;
/** What takes longer than this needs a plan of its own, not a free afternoon. */
const LONGEST = 240;
const BY_DAY: Span = { start: 9 * 60, end: 18 * 60 };
/** Something that had a time of its own is offered at about that time, or not at all. */
const ABOUT = 120;

/** Not done, and not set aside for now. */
export const mayOffer = (item: LifeItem, today: string): boolean => !item.doneOn && !(item.hiddenUntil && item.hiddenUntil > today);

/** One thing the user wants to do, in a gap where it fits. Worked out on the phone, without AI. `at` is when it once was. */
export function suggest(items: LifeItem[], planned: Occurrence[], today: string, now: number, at?: number): Suggestion | null {
  for (const [idea] of offers(items, planned, today, now, at).values()) if (idea) return idea;
  return null;
}

/** The free times of every open item, the one of the day first. No two have their first time on the same day. */
export function offers(items: LifeItem[], planned: Occurrence[], today: string, now: number, at?: number): Map<string, Suggestion[]> {
  const open = items.filter((item) => mayOffer(item, today));
  // Starting at another item each day keeps one of them from always coming first.
  const first = open.length > 0 ? Math.floor(Date.parse(today) / 86_400_000) % open.length : 0;
  const [top, ...others] = [...open.slice(first), ...open.slice(0, first)];
  if (!top) return new Map();
  // The weekend is all that large things have, so they choose before the short ones.
  const order = [top, ...others.filter(isLarge), ...others.filter((item) => !isLarge(item))];
  const taken = new Set<string>();
  return new Map(
    order.map((item) => {
      const times = freeTimes(item, planned, today, now, { taken, at });
      if (times[0]) taken.add(times[0].date);
      return [item.id, times];
    }),
  );
}

interface Options {
  most?: number;
  /** Days that something else already has. */
  taken?: Set<string>;
  at?: number;
}

/** When something fits in the next days, one time a day, the nearest first. */
export function freeTimes(item: LifeItem, planned: Occurrence[], today: string, now: number, { most = 4, taken, at }: Options = {}): Suggestion[] {
  const times: Suggestion[] = [];
  const minutes = lengthOf(item);
  // A guess would be silly for something that is done once: it can take an hour or a week.
  if (minutes === null) return times;
  for (let day = 0; day < DAYS && times.length < most; day++) {
    const date = addDays(today, day);
    if (taken?.has(date)) continue;
    // One thing from Life is enough beside a large one.
    if (isLarge(item) && planned.some((one) => one.date === date && one.lifeItemId)) continue;
    const start = wants(item, date, today) ? bestSlot(planned, date, day === 0 ? now : 0, minutes, at) : null;
    if (start !== null) times.push({ item, date, start, end: start + minutes });
  }
  return times;
}

const lengthOf = ({ estimateMinutes, target }: LifeItem): number | null => estimateMinutes ?? (target ? DEFAULT_ESTIMATE : null);
const isLarge = (item: LifeItem) => (lengthOf(item) ?? 0) > SHORT;

/** A bucket list item is wanted until it is planned. A resolution is wanted until its week, month or year is covered. */
function wants(item: LifeItem, date: string, today: string): boolean {
  if (!item.target) return item.plannedDates.length === 0;
  if (item.plannedDates.includes(date)) return false;
  const { count, period } = item.target;
  const start = periodStart(date, period);
  const already = start === periodStart(today, period) ? item.progress : 0;
  const ahead = item.plannedDates.filter((planned) => periodStart(planned, period) === start).length;
  return already + ahead < count;
}

/** The start closest to a pleasant time: early evening on weekdays, 10 AM at the weekend, or `at`. Null if there is no good one. */
function bestSlot(planned: Occurrence[], date: string, now: number, minutes: number, at?: number): number | null {
  const weekend = ['sat', 'sun'].includes(weekdayOf(date));
  const large = at === undefined && minutes > SHORT;
  if (large && (!weekend || minutes > LONGEST)) return null;
  const pleasant = at ?? (weekend ? 10 * 60 : 17.5 * 60);
  const hours = large ? BY_DAY : WAKING;
  const from = Math.max(hours.start, now);
  if (from >= hours.end) return null;
  const starts = freeGaps(dayPlan(planned, date).blocks, from, hours.end)
    .filter((gap) => gap.end - gap.start >= minutes + 2 * MARGIN)
    .map((gap) => tidy(pleasant, gap.start + MARGIN, gap.end - MARGIN - minutes))
    .filter((start) => at === undefined || Math.abs(start - at) <= ABOUT);
  return starts.length > 0 ? starts.reduce((a, b) => (Math.abs(b - pleasant) < Math.abs(a - pleasant) ? b : a)) : null;
}

/** The time closest to `wish` from `first` to `last` that is easy to read on a clock. */
function tidy(wish: number, first: number, last: number): number {
  for (const step of STEPS) {
    const [low, high] = [Math.ceil(first / step) * step, Math.floor(last / step) * step];
    if (low <= high) return Math.min(Math.max(wish, low), high);
  }
  return Math.min(Math.max(wish, first), last);
}
