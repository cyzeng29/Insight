import { needsSupport } from './care.ts';
import type { Entry } from './journal.ts';
import { localDate } from './dates.ts';
import { mayShow } from './patterns.ts';
import { TOP, type Rating } from './ratings.ts';
import { DAY, dayPlan, type Occurrence } from './schedule.ts';
import { clamp, dayOf, inDay, MINUTES_PER_RADIAN, mix, smooth, type Block } from './wheel.ts';

/**
 * Zooming out of the day. The one ring opens into the seven rings of its week, and the week becomes the last
 * ring of a season, like a tree's. Times are those of the wheel, and lengths are in the units of the dial.
 */

export const WEEK = 7 * DAY;
/** Zoom goes on below 0, the whole day. */
export const WEEK_ZOOM = -1;
export const SEASON_ZOOM = -2;
export type Level = 'hours' | 'day' | 'week' | 'season';
export const levelOf = (zoom: number): Level => (zoom > 0.3 ? 'hours' : zoom > -0.5 ? 'day' : zoom > -1.5 ? 'week' : 'season');

/** How far the week has opened, and how far it has closed again into a season. Both go from 0 to 1. */
export const opened = (zoom: number) => smooth(-zoom);
export const grown = (zoom: number) => smooth(-zoom, 1, 2);

/* Days and weeks. `weekday` is that of today, with 0 for Monday. */

/** The week a day is in: 0 is this week, -1 the last. */
export const weekOf = (day: number, weekday: number) => Math.floor((day + weekday) / 7);
/** Its place in the week, from 0 for Monday. */
export const placeInWeek = (day: number, weekday: number) => (((day + weekday) % 7) + 7) % 7;
/** The first day of a week. */
export const mondayOf = (week: number, weekday: number) => week * 7 - weekday;

/* The record: seven rings */

export const RECORD = { inner: 50, outer: 141, groove: 10.2 };
const PITCH = (RECORD.outer - RECORD.inner) / 7;
/** Where the ring of the day is, before it opens. */
const ONE = { inner: 105, width: 26, middle: 118 };

export interface Groove {
  radius: number;
  width: number;
}

/** The ring of one day while the record opens. All seven come out from under the one of the day in sight. */
export function grooveAt(place: number, open: number, inSight: boolean): Groove {
  const lane = ONE.width / 7;
  const start = inSight ? { radius: ONE.middle, width: ONE.width } : { radius: ONE.inner + lane * (place + 0.5), width: lane };
  return {
    radius: mix(start.radius, RECORD.inner + PITCH * (place + 0.5), open),
    width: mix(start.width, RECORD.groove, open),
  };
}
/** The ring under a finger. */
export const grooveUnder = (distance: number) => clamp(Math.floor((distance - RECORD.inner) / PITCH), 0, 6);

/** Half of the gap at midnight where the letters stand, as an angle. The gap is as wide on every ring. */
export const gapAt = (radius: number, open: number) => Math.asin(mix(1.25, 7.5, open) / radius);

/** Hours of work and life between Monday and Sunday, in minutes. Like the totals on Week, without what has no end. */
export function recordTotals(planned: Occurrence[], dates: string[]): { work: number; life: number } {
  const totals = { work: 0, life: 0 };
  for (const date of dates) {
    for (const { kind, openEnded, start, end } of dayPlan(planned, date).blocks) {
      if (kind !== 'phone' && !openEnded) totals[kind] += end - start;
    }
  }
  return totals;
}

/** What happens at the same time on the most days of a week, and so lines up as a spoke. It takes three days. */
export function spokeOf(blocks: Block[], monday: number): { title: string; at: number; kind: Occurrence['kind'] } | undefined {
  const spokes = new Map<string, { title: string; at: number; kind: Occurrence['kind']; days: Set<number> }>();
  for (const { start, event } of blocks) {
    const day = dayOf(start);
    if (day < monday || day >= monday + 7) continue;
    const key = `${event.title} ${inDay(start)}`;
    const spoke = spokes.get(key) ?? { title: event.title, at: inDay(start), kind: event.kind, days: new Set() };
    spoke.days.add(day);
    spokes.set(key, spoke);
  }
  const [most] = [...spokes.values()].filter(({ title, days }) => days.size >= 3 && !needsSupport(title)).sort((a, b) => b.days.size - a.days.size || a.at - b.at);
  return most && { title: most.title, at: most.at, kind: most.kind };
}

/* The season: a ring for each week, all the way round from Monday to Sunday */

/** The middle is kept free for the number of the day in sight. */
export const SEASON = { inner: 35, outer: 140, most: 12 };
export const MINUTES_PER_SEASON_RADIAN = MINUTES_PER_RADIAN * 7;
/** Where a time is on the rings of the season, clockwise from the start of Monday. It counts on through the weeks. */
export const seasonAngle = (time: number, weekday: number) => (time + weekday * DAY) / MINUTES_PER_SEASON_RADIAN;

/** One week, from Monday to Sunday. What was not rated has no value. */
export interface SeasonWeek {
  week: number;
  values: (number | undefined)[];
}

/** The weeks from the first one that has a rating, but never more than fit. `day` says how many days after today a date is. */
export function seasonOf(ratings: Rating[], measureId: string, day: (date: string) => number, weekday: number): SeasonWeek[] {
  const days = ratings.map(({ date, ...rest }) => ({ ...rest, day: day(date) })).filter((one) => one.day <= 0);
  if (days.length === 0) return [];
  const first = Math.max(1 - SEASON.most, Math.min(...days.map((one) => weekOf(one.day, weekday))));
  const weeks = Array.from({ length: 1 - first }, (_, i): SeasonWeek => ({ week: first + i, values: Array(7).fill(undefined) as undefined[] }));
  for (const { measureId: id, day: at, value } of days) {
    const week = weeks[weekOf(at, weekday) - first];
    if (week && id === measureId) week.values[placeInWeek(at, weekday)] = value;
  }
  return weeks;
}

/** How much was rated around a ring, and whether it was, from 0 to 1. Smooth, with each value in the middle of its day. */
export function aroundRing(values: (number | undefined)[], part: number): { value: number; there: number } {
  const at = part * 7 - 0.5;
  const before = Math.floor(at);
  const [a, b] = [values[(before + 7) % 7], values[(before + 1) % 7]];
  const rest = smooth(at - before);
  const known = [a, b].filter((one) => one !== undefined);
  const spare = known[0] ?? 0;
  return { value: mix(a ?? spare, b ?? spare, rest), there: mix(a === undefined ? 0 : 1, b === undefined ? 0 : 1, rest) };
}

/** How much room a ring has there, with the air around its line. Good room for high numbers lets the tree grow a little uneven. */
const thickness = ({ value, there }: { value: number; there: number }) => 6 + there * (0.3 + (value / TOP) * 2.6);
/** Half of the line that is cut into that room, from a hair to a little under half of it. */
export const halfLine = (room: number, value: number, there: number) => 0.3 + there * (0.1 + (value / TOP) ** 1.7 * room * 0.21);

/** The edges of all rings, from the innermost to the bark: `edges[ring][step]`, with the last step being the first again. */
export function seasonEdges(weeks: SeasonWeek[], steps: number): number[][] {
  const edges = [Array<number>(steps + 1).fill(0)];
  for (const { values } of weeks) {
    const before = edges.at(-1)!;
    edges.push(before.map((edge, i) => edge + thickness(aroundRing(values, (i % steps) / steps))));
  }
  // A young tree stays small. An old one fills the disc.
  const room = SEASON.outer - SEASON.inner;
  const scale = Math.min(1.3, room / Math.max(...edges.at(-1)!));
  return edges.map((ring) => ring.map((edge) => SEASON.inner + edge * scale));
}

/** The ring and the place around it under a finger. */
export function cellUnder(edges: number[][], angle: number, distance: number): { ring: number; place: number } {
  const part = (((angle / (2 * Math.PI)) % 1) + 1) % 1;
  const steps = edges[0]!.length - 1;
  const step = Math.round(part * steps);
  const found = edges.slice(1).findIndex((ring) => distance < ring[step]!);
  return { ring: found < 0 ? edges.length - 2 : found, place: Math.floor(part * 7) % 7 };
}

/* What a day left behind */

export interface Page {
  id: string;
  text: string;
  /** Minutes after midnight. Missing when it was another day where the phone was then. */
  at?: number;
}
export interface DayMemory {
  pages: Page[];
  /** Something was written that stays out of every picture. It is still in the journal. */
  kept?: boolean;
  /** By measure. */
  values: Map<string, number>;
}

/** Everything written and rated, by date. Pages kept out for care are only counted as there. */
export function memoryOf(entries: Entry[], ratings: Rating[]): Map<string, DayMemory> {
  const days = new Map<string, DayMemory>();
  const on = (date: string) => {
    const day = days.get(date) ?? { pages: [], values: new Map<string, number>() };
    days.set(date, day);
    return day;
  };
  for (const { measureId, date, value } of ratings) on(date).values.set(measureId, value);
  for (const entry of [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const { id, text, date, createdAt } = entry;
    if (!mayShow(entry)) {
      on(date).kept = true;
      continue;
    }
    const at = new Date(createdAt);
    on(date).pages.push({ id, text, at: localDate(at) === date ? at.getHours() * 60 + at.getMinutes() : undefined });
  }
  return days;
}
