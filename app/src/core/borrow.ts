import { needsSupport } from './care.ts';
import type { Entry } from './journal.ts';
import { mayShow } from './patterns.ts';
import { byDay, TOP, type Measure, type Rating } from './ratings.ts';
import { DAY, dayPlan, type EventInput, type Occurrence } from './schedule.ts';

/** Borrowing a day: what was done for life on a good past day, laid over a coming one. */

/** From this average on, out of 10, a day was good. */
const GOOD = 6.5;
/** Nothing on a good day was rated as low as this. */
const LOW = 3;
const MOST = 6;

export interface GoodDay {
  date: string;
  /** What was best about it. */
  best: { name: string; value: number };
  /** What was planned for life then, in order. */
  life: Occurrence[];
}

/**
 * Past days that were rated well and had something for life in them, the best first. A day with an entry that may not
 * be shown is never one of them, and neither is the day of the support card.
 */
export function goodDays(measures: Measure[], ratings: Rating[], entries: Entry[], past: Occurrence[], today: string, supportDate: string | null): GoodDay[] {
  const hard = new Set([supportDate, ...entries.filter((entry) => !mayShow(entry)).map(({ date }) => date)]);
  const shown = new Map(measures.map((measure) => [measure.id, measure]));
  const days = [...byDay(ratings)].flatMap(([date, values]) => {
    if (date >= today || hard.has(date)) return [];
    // A low number is the good end for things like stress.
    const rated = [...values].flatMap(([id, value]) => {
      const measure = shown.get(id);
      return measure ? [{ name: measure.name, value, good: measure.better === 'high' ? value : TOP - value }] : [];
    });
    const average = rated.reduce((sum, { good }) => sum + good, 0) / rated.length;
    if (rated.length === 0 || average < GOOD || rated.some(({ good }) => good <= LOW)) return [];
    const life = past
      .filter((one) => one.date === date && one.kind === 'life' && !one.allDay && !needsSupport(one.title))
      .sort((a, b) => a.start - b.start);
    if (life.length === 0) return [];
    const { name, value } = rated.reduce((best, one) => (one.good > best.good ? one : best));
    return [{ date, best: { name, value }, life, average }];
  });
  return days
    .sort((a, b) => b.average - a.average || b.date.localeCompare(a.date))
    .map(({ date, best, life }) => ({ date, best, life }));
}

export interface Laid {
  one: Occurrence;
  /** What is in the way on the coming day, in a few words. Null if it fits. */
  taken: string | null;
}

/** Lays them over the coming day, at the same times. `planned` is what is there. What is planned already is left out. */
export function layOver(life: Occurrence[], planned: Occurrence[], date: string): Laid[] {
  const { blocks } = dayPlan(planned, date);
  return life
    .filter((one) => !blocks.some((block) => block.title === one.title && block.kind === 'life'))
    .map((one) => {
      const over = blocks.filter((block) => block.start < one.end && one.start < block.end);
      const first = over.find(({ kind }) => kind === 'work') ?? over[0];
      const name = first?.kind === 'work' ? 'work' : first && !needsSupport(first.title) ? first.title : 'something';
      return { one, taken: first ? `${name} is there` : null };
    });
}

/** The days that have something to give to the coming one. One with several things comes before one with a single one. */
export function daysFor(days: GoodDay[], planned: Occurrence[], date: string): GoodDay[] {
  const fits = ({ life }: GoodDay) => Math.min(2, layOver(life, planned, date).filter(({ taken }) => !taken).length);
  return days.filter((day) => fits(day) > 0).sort((a, b) => fits(b) - fits(a)).slice(0, MOST);
}

const timeOf = (minutes: number) => `${String(Math.floor((minutes % DAY) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** The same thing, once, on the coming day. `lifeItemId` is kept only for what can be done again. */
export const borrowed = (one: Occurrence, date: string, again: Set<string>): EventInput => ({
  title: one.title,
  kind: 'life',
  date,
  startTime: timeOf(one.start),
  endTime: one.openEnded ? null : timeOf(one.end),
  allDay: false,
  repeatDays: [],
  repeatUntil: null,
  sourceText: null,
  lifeItemId: one.lifeItemId && again.has(one.lifeItemId) ? one.lifeItemId : null,
});

const NUMBERS = ['', '', 'two', 'three', 'four', 'five'];
/** "Keep these two" */
export const keepLine = (count: number): string =>
  count === 0 ? 'Choose what to keep' : count === 1 ? 'Keep this one' : `Keep these ${NUMBERS[count] ?? count}`;
