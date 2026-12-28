import { addDays } from './dates.ts';
import { periodStart, type LifeItem } from './life.ts';
import { dayPlan, freeGaps, weekdayOf, type Occurrence } from './schedule.ts';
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

/** Not done, and not set aside for now. */
export const mayOffer = (item: LifeItem, today: string): boolean => !item.doneOn && !(item.hiddenUntil && item.hiddenUntil > today);

/** One thing the user wants to do, in a gap where it fits. Worked out on the phone, without AI. */
export function suggest(items: LifeItem[], planned: Occurrence[], today: string, now: number): Suggestion | null {
  const open = items.filter((item) => mayOffer(item, today));
  // Starting at another item each day keeps one of them from always coming first.
  const first = open.length > 0 ? Math.floor(Date.parse(today) / 86_400_000) % open.length : 0;
  for (const item of [...open.slice(first), ...open.slice(0, first)]) {
    const [idea] = freeTimes(item, planned, today, now, 1);
    if (idea) return idea;
  }
  return null;
}

/** When something fits in the next days, one time a day, the nearest first. */
export function freeTimes(item: LifeItem, planned: Occurrence[], today: string, now: number, most = 4): Suggestion[] {
  const times: Suggestion[] = [];
  const minutes = item.estimateMinutes ?? DEFAULT_ESTIMATE;
  for (let day = 0; day < DAYS && times.length < most; day++) {
    const date = addDays(today, day);
    const start = wants(item, date, today) ? bestSlot(planned, date, day === 0 ? now : 0, minutes) : null;
    if (start !== null) times.push({ item, date, start, end: start + minutes });
  }
  return times;
}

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

/** The start closest to a pleasant time: early evening on weekdays, 10 AM at the weekend. */
function bestSlot(planned: Occurrence[], date: string, now: number, minutes: number): number | null {
  const pleasant = ['sat', 'sun'].includes(weekdayOf(date)) ? 10 * 60 : 17.5 * 60;
  const from = Math.max(WAKING.start, now);
  if (from >= WAKING.end) return null;
  const starts = freeGaps(dayPlan(planned, date).blocks, from, WAKING.end)
    .filter((gap) => gap.end - gap.start >= minutes + 2 * MARGIN)
    .map((gap) => tidy(pleasant, gap.start + MARGIN, gap.end - MARGIN - minutes));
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
