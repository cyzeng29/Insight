import { addDays, formatDate, localDate, toDate } from './dates.ts';
import type { Headline } from './headlines.ts';
import type { Entry } from './journal.ts';
import { mayShow } from './patterns.ts';
import { weekStart } from './schedule.ts';
import { countWords } from './sky.ts';

/** A month of moons: every night is a moon, lit by how much was written. */

export interface Night {
  /** Oldest first. */
  entries: Entry[];
  words: number;
  /** How much of the moon is lit, from 0.18 to 1. */
  full: number;
}

/** Few words are a small moon, also in a journal of few words. */
const LEAST_LONG = 25;

/** Every night with something to show, by date. A full moon is a long night by the user's own measure, not by anybody else's. */
export function nights(entries: Entry[]): Map<string, Night> {
  const byDate = new Map<string, Entry[]>();
  for (const entry of entries.filter(mayShow)) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  const counted = [...byDate].map(([date, list]) => ({
    date,
    entries: list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
    words: list.reduce((sum, { text }) => sum + countWords(text), 0),
  }));
  const sorted = counted.map(({ words }) => words).sort((a, b) => a - b);
  const long = Math.max(LEAST_LONG, sorted[Math.floor((sorted.length - 1) * 0.8)] ?? 0);
  return new Map(counted.map(({ date, entries, words }) => [date, { entries, words, full: Math.max(0.18, Math.min(1, (words / long) ** 1.6)) }]));
}

const FULL = 0.95;

export function moonName(full: number): string {
  if (full >= FULL) return 'a full moon';
  if (full >= 0.6) return 'a nearly full moon';
  return full >= 0.42 ? 'a half moon' : 'a crescent moon';
}

/** The first day of the month that is this many months away. */
export function monthFrom(date: string, months = 0): string {
  const at = toDate(date);
  return localDate(new Date(at.getFullYear(), at.getMonth() + months, 1, 12));
}

/** The dates of a month in weeks from Monday to Sunday. Null is a day of another month. */
export function monthWeeks(date: string): (string | null)[][] {
  const first = monthFrom(date);
  const last = addDays(monthFrom(date, 1), -1);
  const weeks = [];
  for (let monday = weekStart(first); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => (day >= first && day <= last ? day : null)));
  }
  return weeks;
}

/** What is true about a month, said shortly. A night without a page is nothing to talk about. `kept` are nights with a page that is not shown. */
export function moonsLine(month: string, all: Map<string, Night>, today: string, kept = new Set<string>()): Headline {
  const own = [...all].filter(([date]) => date.slice(0, 7) === month.slice(0, 7)).map(([, night]) => night);
  const full = own.filter((night) => night.full >= FULL).length;
  if (own.length === 0 && [...kept].some((date) => date.slice(0, 7) === month.slice(0, 7))) return { lead: 'The nights', accent: `of ${formatDate(month, { month: 'long' })}.` };
  if (own.length === 0) return today.slice(0, 7) === month.slice(0, 7) ? { lead: 'Tonight', accent: 'is still open.' } : { lead: 'No moons', accent: `in ${formatDate(month, { month: 'long' })}.` };
  if (full > 1) return { lead: 'Some nights you', accent: 'filled the page.' };
  if (own.length === 1) return { lead: 'One night', accent: full ? 'you filled the page.' : 'left a light.' };
  return full ? { lead: 'One night you', accent: 'filled the page.' } : { lead: 'Some nights', accent: 'left a light.' };
}

/** The lit part of a moon, from the right. `full` goes from 0, a new moon, to 1. */
export function moonPath(r: number, full: number): string {
  if (full <= 0.001) return '';
  const inner = Math.abs(2 * full - 1) * r;
  return `M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${inner.toFixed(2)} ${r} 0 0 ${full > 0.5 ? 1 : 0} 0 ${-r}`;
}

// The picture

/** One of the 42 places on the page. Every number can move smoothly to that of another month. */
export interface Spot {
  x: number;
  y: number;
  /** The dark disc. Days to come are a dot, and other months nothing. */
  r: number;
  full: number;
  /** The ring for a rating, as a part of the whole circle, and how visible it is. */
  arc: number;
  rated: number;
}

export const SKY = { width: 353, height: 268, r: 17, dot: 1.8 };
const COLUMN = SKY.width / 7;

export interface Look {
  weeks: (string | null)[][];
  nights: Map<string, Night>;
  today: string;
  /** What was rated by date, if a rating is shown. */
  values?: Map<string, number>;
}

export function spotsFor({ weeks, nights: all, today, values }: Look): Spot[] {
  // A month of four or five weeks has the same rows, so that the page does not jump. Six weeks are a little closer.
  const row = SKY.height / Math.max(5, weeks.length);
  return Array.from({ length: 42 }, (_, i) => {
    const date = weeks[Math.floor(i / 7)]?.[i % 7] ?? null;
    const value = date === null ? undefined : values?.get(date);
    return {
      x: ((i % 7) + 0.5) * COLUMN,
      y: (Math.floor(i / 7) + 0.5) * row,
      // Room for the rings.
      r: date === null ? 0 : date > today ? SKY.dot : values ? SKY.r - 2.5 : SKY.r,
      full: (date !== null && all.get(date)?.full) || 0,
      arc: (value ?? 0) / 10,
      rated: value === undefined ? 0 : 1,
    };
  });
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const soft = (n: number) => n * n * (3 - 2 * n);
const between = (a: number, b: number, part: number) => a + (b - a) * part;

/**
 * The sky between two looks, for `part` from 0 to 1. In another month the light goes out and comes back on its own nights,
 * column by column, like a cloud that passes. `way` 1 comes from the right, -1 from the left, and 0 is everywhere at once.
 */
export function passing(from: Spot[], to: Spot[], part: number, way: -1 | 0 | 1): Spot[] {
  if (part >= 1) return to;
  return from.map((a, i) => {
    const b = to[i]!;
    const column = way === 1 ? 6 - (i % 7) : i % 7;
    const wait = way === 0 ? 0 : (column + Math.floor(i / 7) * 0.4) / 9;
    const own = clamp(part * 1.6 - wait * 0.6);
    const move = soft(own);
    const full = way === 0 ? between(a.full, b.full, move) : own < 0.5 ? a.full * (1 - soft(own * 2)) : b.full * soft(own * 2 - 1);
    return {
      x: b.x,
      y: between(a.y, b.y, move),
      r: between(a.r, b.r, move),
      full,
      arc: between(a.rated ? a.arc : 0, b.rated ? b.arc : 0, move),
      rated: between(a.rated, b.rated, move),
    };
  });
}
