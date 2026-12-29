import { daysBetween } from './dates.ts';
import { soundOf } from './feeling.ts';
import { chance } from './grains.ts';
import type { Entry } from './journal.ts';
import { wordsOf } from './language.ts';
import type { Theme } from './patterns.ts';
import { TOP, type Measure, type Rating } from './ratings.ts';

/** The journal as one long wave: calm where the days were alike, and high where the writing changed. */

/** A day with something written on it. */
export interface Moment {
  date: string;
  /** Oldest first. */
  entries: Entry[];
  /** The one that says most about this day. */
  main: Entry;
  /** Days since the first entry. */
  day: number;
  /** How the day sounds, from -1, heavy, to 1, light. */
  level: number;
  /** How different that is from the days before it. Below 0 is heavier. */
  shift: number;
  /** The same as a height from 0 to 1, by the person's own largest change. */
  height: number;
  /** What it is compared with. Null for the first day. */
  than: 'the week before' | 'the days before' | null;
  /** Up to three of the person's own words that made the difference. None when it was the ratings of that day. */
  words: string[];
}

export interface Wave {
  moments: Moment[];
  /** Days from the first entry to today. */
  span: number;
  /** The largest changes, most first. They get a name. */
  peaks: Moment[];
  /** Too little is written to compare anything. */
  calm: boolean;
}

/** With fewer days, there is nothing to compare. */
export const FEWEST = 4;
const PEAKS = 3;
/** Smaller changes than this get no name. */
const CLEAR = 0.3;
const MUCH = 0.5;
const LITTLE = 0.18;
const WEEK = 7;

/** Reads the pages in short steps, so that a large journal does not stop the screen. `waveOf` works without it. */
export async function listenAhead(entries: Entry[]): Promise<void> {
  let start = performance.now();
  for (const { text } of entries) {
    soundOf(text);
    if (performance.now() - start < 8) continue;
    await new Promise((resolve) => setTimeout(resolve));
    start = performance.now();
  }
}

/** `entries` are the ones that may be in a picture, see `forPictures`. */
export function waveOf(entries: Entry[], today: string, measures: Measure[] = [], ratings: Rating[] = [], themes: Theme[] = []): Wave {
  const byDate = new Map<string, Entry[]>();
  for (const entry of entries) if (entry.date <= today) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  const dates = [...byDate.keys()].sort();
  if (dates.length === 0) return { moments: [], span: 0, peaks: [], calm: true };
  const first = dates[0]!;
  const rated = ratedLevels(measures, ratings);
  const calm = dates.length < FEWEST;

  const moments: Moment[] = [];
  for (const date of dates) {
    const own = byDate.get(date)!.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const read = own.map(({ text }) => soundOf(text));
    const strength = (i: number) => Math.abs(read[i]!.level) * read[i]!.sure;
    const main = own.reduce((best, _, i) => (strength(i) > strength(best) ? i : best), 0);
    const level = levelOf(read, rated.get(date));
    const day = daysBetween(first, date);
    const { shift, than } = compare(moments, day, level);
    moments.push({ date, entries: own, main: own[main]!, day, level, shift, than, height: 0, words: [] });
  }
  const most = Math.max(0.6, ...moments.map(({ shift }) => Math.abs(shift)));
  for (const moment of moments) {
    if (calm) moment.shift = 0;
    moment.height = (Math.abs(moment.shift) / most) ** 2;
    if (Math.abs(moment.shift) >= LITTLE) moment.words = tellingWords(moment, themes);
  }
  const span = daysBetween(first, today);
  return { moments, span, peaks: calm ? [] : highest(moments, span), calm };
}

/** The words weigh more when they say more, and the ratings of the day fill in the rest. */
function levelOf(read: ReturnType<typeof soundOf>[], rated: number | undefined): number {
  const sure = read.reduce((sum, one) => sum + one.sure, 0);
  const written = sure > 0 ? read.reduce((sum, { level, sure: part }) => sum + level * part, 0) / sure : 0;
  if (rated === undefined) return written;
  const words = 0.25 + Math.min(1, sure);
  return (written * words + rated * 0.7) / (words + 0.7);
}

/** How each rated day was, from -1 to 1. High stress is heavy, and high energy light. */
function ratedLevels(measures: Measure[], ratings: Rating[]): Map<string, number> {
  const better = new Map(measures.map((one) => [one.id, one.better === 'high' ? 1 : -1]));
  const all = new Map<string, number[]>();
  for (const { measureId, date, value } of ratings) {
    const way = better.get(measureId);
    if (way) all.set(date, [...(all.get(date) ?? []), way * (value / (TOP / 2) - 1)]);
  }
  return new Map([...all].map(([date, values]) => [date, values.reduce((a, b) => a + b, 0) / values.length]));
}

/** Against the person's own days: those of the week before, or the last ones before a pause. */
function compare(before: Moment[], day: number, level: number): Pick<Moment, 'shift' | 'than'> {
  if (before.length === 0) return { shift: 0, than: null };
  const week = before.filter((one) => day - one.day <= WEEK);
  const near = week.length > 0 ? week : before.slice(-3);
  const usual = near.reduce((sum, one) => sum + one.level, 0) / near.length;
  // One day alone is a weak measure, so a change from it counts a little less.
  return { shift: (level - usual) * (near.length === 1 ? 0.8 : 1), than: week.length > 0 ? 'the week before' : 'the days before' };
}

/** The largest changes, far enough apart that each has room for its name. */
function highest(moments: Moment[], span: number): Moment[] {
  const found: Moment[] = [];
  for (const one of [...moments].sort((a, b) => Math.abs(b.shift) - Math.abs(a.shift))) {
    if (found.length === PEAKS || Math.abs(one.shift) < CLEAR) break;
    if (found.every((other) => Math.abs(other.day - one.day) >= span * 0.19)) found.push(one);
  }
  return found;
}

/** Hard to meet again on a picture, even in one's own words. */
const HARSH = /^(?:hate|worthless|failure|hopeless|helpless|pathetic|panic|miserable|depress|unbearable|ugly)/i;

function tellingWords({ main, shift }: Moment, themes: Theme[]): string[] {
  const all = wordsOf(main.text);
  const open = new Set(all.filter(({ weight, form }) => weight !== 'barred' && !HARSH.test(form)).map(({ at }) => at));
  const way = Math.sign(shift);
  const felt = soundOf(main.text)
    .words.filter(({ at, weight }) => weight * way > 0 && open.has(at))
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  if (felt.length === 0) return [];
  const topics = themes.filter(({ id, entryIds }) => entryIds.includes(main.id) && !id.startsWith('next ')).flatMap(({ id, label }) => {
    const word = all.find(({ base }) => base === id.split(' ')[0]);
    if (!word) return [];
    const named = label !== label.toLowerCase() || id.includes(' ');
    return [{ form: named ? label : word.form.toLowerCase(), at: word.at }];
  });
  // Up to two words for how it sounds, and then what it was about.
  const chosen: { form: string; at: number }[] = [];
  for (const one of [...felt.slice(0, 2).map(({ form, at }) => ({ form: form.toLowerCase(), at })), ...topics]) {
    if (chosen.length < 3 && !chosen.some(({ form, at }) => form.toLowerCase() === one.form.toLowerCase() || at === one.at)) chosen.push(one);
  }
  return chosen.sort((a, b) => a.at - b.at).map(({ form }) => form);
}

/** "much lighter", for a label. */
export function change({ shift, than }: Pick<Moment, 'shift' | 'than'>): string {
  if (than === null || Math.abs(shift) < LITTLE) return 'about the same';
  return `${Math.abs(shift) >= MUCH ? 'much' : 'a little'} ${shift > 0 ? 'lighter' : 'heavier'}`;
}

/** The same as a sentence. It is about how the writing sounds, never about the person. */
export function says(moment: Pick<Moment, 'shift' | 'than'>, calm = false): string {
  if (moment.than === null) return 'Your first page';
  if (calm) return 'One of your first pages';
  const same = Math.abs(moment.shift) < LITTLE;
  const how = change(moment);
  return `${how[0]!.toUpperCase()}${how.slice(1)} ${same ? 'as' : 'than'} ${moment.than}`;
}

// The shape

/** How high the wave is, and which way it leans, at any place from 0 to 1 along it. */
export interface Shape {
  /** Where each moment is. */
  places: number[];
  height: Float32Array;
  /** From -1, heavier, to 1, lighter. */
  lean: Float32Array;
}
export const STEPS = 240;

export function shapeOf({ moments, span }: Wave): Shape {
  // Not up to the very ends, so that the first and the newest one have both of their sides.
  const places = moments.map(({ day }) => (span > 0 ? 0.035 + (0.915 * day) / span : 0.5));
  const height = new Float32Array(STEPS + 1);
  const lean = new Float32Array(STEPS + 1);
  const wide = Math.max(0.017, Math.min(0.035, 0.6 / Math.max(1, moments.length)));
  for (let i = 0; i <= STEPS; i++) {
    let most = 0;
    let sum = 0;
    let weights = 0.12;
    moments.forEach((moment, k) => {
      const away = (i / STEPS - places[k]!) / wide;
      if (Math.abs(away) > 4) return;
      const near = Math.exp(-0.5 * away * away);
      most = Math.max(most, moment.height * near);
      const weight = near * (0.05 + moment.height);
      sum += weight * Math.sign(moment.shift) * Math.min(1, 0.25 + moment.height * 1.1);
      weights += weight;
    });
    height[i] = most;
    lean[i] = sum / weights;
  }
  return { places, height, lean };
}

/** What a shape says at a place between its steps. */
export function valueAt(values: Float32Array, place: number): number {
  const at = Math.max(0, Math.min(1, place)) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(at));
  return values[i]! + (values[i + 1]! - values[i]!) * (at - i);
}

/** Where a grain belongs: a place along the wave, and a row from -1, at the back, to 1, in front. */
export interface Seat {
  place: number;
  row: number;
}

/** Shares the grains over the rows of the wave. Steep and high parts are longer, so they get more. */
export function seats({ height }: Shape, count: number, rows: number): Seat[] {
  const until = [0];
  for (let i = 0; i < STEPS; i++) until.push(until[i]! + 0.55 + height[i]! * 1.6 + Math.abs(height[i + 1]! - height[i]!) * 13);
  const all = until[STEPS]!;
  const each = Math.ceil(count / rows);
  return Array.from({ length: count }, (_, i): Seat => {
    const row = i % rows;
    const wanted = (((Math.floor(i / rows) + chance(row + 3)) / each) % 1) * all;
    let [low, high] = [0, STEPS];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (until[middle]! <= wanted) low = middle;
      else high = middle;
    }
    return { place: (low + (wanted - until[low]!) / (until[high]! - until[low]!)) / STEPS, row: rows > 1 ? (row / (rows - 1)) * 2 - 1 : 0 };
  });
}

/** The rows in front of and behind the ridge are lower. */
export const slope = (row: number): number => Math.exp(-3.4 * row * row);
