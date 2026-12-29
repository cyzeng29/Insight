import { addDays, formatDate } from './dates.ts';
import type { Entry } from './journal.ts';
import { mayShow, weekStory, type WeekStory } from './patterns.ts';
import { TOP, type Measure, type Rating } from './ratings.ts';
import { weekDates, weekStart, type Occurrence } from './schedule.ts';
import { energyFirst, factOf, ratingShown, stripsOf, type Answers, type Strip } from './strips.ts';

/** The story of a week: a few pictures that play one after the other, each only if it has something true to show. */

/** The ratings of one day, by measure. */
export interface Shape {
  date: string;
  values: Map<string, number>;
}

interface Telling {
  title: string;
  /** The facts below it. */
  detail: string;
  /** How long it takes, and how much of that the picture moves. */
  seconds: number;
  moving: number;
}

export type Panel = Telling &
  (
    | { kind: 'strips'; strips: Strip[]; measures: Measure[]; today: string }
    | { kind: 'shape'; measures: Measure[]; shapes: Shape[] }
    | { kind: 'word'; word: string; dates: string[]; week: string[] }
    | { kind: 'line'; text: string; entryId: string; date: string }
    /** With something to write about, but not after a hard week. */
    | { kind: 'end'; ask?: string }
  );

export interface Story {
  panels: Panel[];
  /** A hard week is told more quietly. */
  quiet: boolean;
}

export interface Week {
  monday: string;
  /** The time now. Nothing that is still to come is told. */
  today: string;
  minutes: number;
  entries: Entry[];
  measures: Measure[];
  ratings: Rating[];
  planned: Occurrence[];
  answers?: Answers;
}

const inWeek = (date: string, monday: string) => date >= monday && date <= addDays(monday, 6);

/** The week that Today offers: this one on Sunday, and the last one on Monday. */
export function weekToTell(today: string): string | null {
  const monday = weekStart(today);
  if (today === addDays(monday, 6)) return monday;
  return today === monday ? addDays(monday, -7) : null;
}

/** Whether a week can be told: its Sunday has come, and there is a page, or numbers for more than one day. */
export function hasStory(entries: Entry[], ratings: Rating[], monday: string, today: string): boolean {
  if (addDays(monday, 6) > today) return false;
  if (entries.some((entry) => inWeek(entry.date, monday) && mayShow(entry))) return true;
  return new Set(ratings.filter(({ date }) => inWeek(date, monday)).map(({ date }) => date)).size > 1;
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** True when the numbers of the week were mostly on the unpleasant side, or when something was flagged for care. */
export function isHard(entries: Entry[], measures: Measure[], ratings: Rating[], monday: string): boolean {
  if (entries.some((entry) => inWeek(entry.date, monday) && !mayShow(entry))) return true;
  const better = new Map(measures.filter(({ hidden }) => !hidden).map((one) => [one.id, one.better]));
  const pleasant = ratings
    .filter(({ date, measureId }) => inWeek(date, monday) && better.has(measureId))
    .map(({ measureId, value }) => (better.get(measureId) === 'high' ? value : TOP - value));
  return pleasant.length > 0 && mean(pleasant) < 4.5;
}

export function tellWeek(week: Week): Story {
  const { monday, today, minutes, measures, planned, answers } = week;
  const entries = week.entries.filter(({ date }) => date <= today);
  const ratings = week.ratings.filter(({ date }) => date <= today);
  if (!hasStory(entries, ratings, monday, today)) return { panels: [], quiet: false };
  const quiet = isHard(entries, measures, ratings, monday);
  const found = weekStory(entries.filter(mayShow), measures, ratings, monday);
  const dates = weekDates(monday);
  const own = entries.filter((entry) => inWeek(entry.date, monday) && mayShow(entry));

  const panels: Panel[] = [];
  // What is still to come is not told.
  const strips = stripsOf(dates, planned, { answers, ratings }).map((strip) => {
    const until = strip.date < today ? Infinity : minutes;
    return { ...strip, pieces: strip.pieces.filter(({ start }) => start < until).map((one) => ({ ...one, end: Math.min(one.end, until) })) };
  });
  const shown = measures.filter((one) => !one.hidden && ratings.some(({ date, measureId }) => measureId === one.id && inWeek(date, monday)));
  const written = new Set(own.map(({ date }) => date)).size;
  panels.push(stripsPanel(strips, energyFirst(shown), written, today, quiet));
  const shapes = dates
    .map((date) => ({ date, values: new Map(ratings.filter((one) => one.date === date && shown.some(({ id }) => id === one.measureId)).map((one) => [one.measureId, one.value])) }))
    .filter(({ values }) => values.size > 0);
  if (shapes.length > 1) panels.push(shapePanel(shown, shapes, found, quiet));

  if (found.theme) {
    const ids = new Set(found.theme.entryIds);
    const days = [...new Set(own.filter(({ id }) => ids.has(id)).map(({ date }) => date))].sort();
    panels.push({
      kind: 'word', word: found.theme.label, dates: days, week: dates,
      title: 'On your mind',
      detail: `On ${listed(days.map((date) => formatDate(date, { weekday: 'long' })))}.`,
      seconds: 7.5, moving: 5,
    });
  }
  if (found.quote) {
    const reading = readTime(found.quote.text);
    panels.push({
      kind: 'line', ...found.quote,
      title: 'You wrote',
      detail: formatDate(found.quote.date, { weekday: 'long', month: 'long', day: 'numeric' }),
      seconds: reading + 3, moving: reading,
    });
  }
  panels.push({ kind: 'end', title: 'That was your week', ask: quiet ? undefined : own.length > 0 ? 'What would you keep from this week?' : 'What did the numbers leave out?', detail: '', seconds: 5, moving: 0.6 });
  return { panels: quiet ? panels.map((one) => ({ ...one, seconds: one.seconds * 1.2, moving: one.moving * 1.2 })) : panels, quiet };
}

function stripsPanel(strips: Strip[], measures: Measure[], written: number, today: string, quiet: boolean): Panel {
  const empty = strips.every(({ pieces, values }) => pieces.length === 0 && values.size === 0);
  return {
    kind: 'strips', strips, measures, today,
    title: 'Your week',
    detail: empty ? `You wrote on ${written === 1 ? 'one day' : `${written} days`}.` : ((!quiet && factOf(strips, ratingShown(measures, strips), today)) || ''),
    // The rows are drawn, and then there is time to read them.
    seconds: 13, moving: 7.6,
  };
}

function shapePanel(measures: Measure[], shapes: Shape[], { higher, lower }: WeekStory, quiet: boolean): Panel {
  const most = [higher, lower].filter((one) => one !== null).sort((a, b) => Math.abs(b.week - b.usual) - Math.abs(a.week - a.usual))[0];
  const moving = shapes.length * 0.95 + 0.6;
  const told = most && !quiet;
  return {
    kind: 'shape', measures, shapes,
    title: 'How it felt',
    detail: told ? `${most.measure.name}: ${most.week.toFixed(1)} on average, ${most.usual.toFixed(1)} in the weeks before.` : `From the ${shapes.length} days you rated.`,
    seconds: moving + 2.6, moving,
  };
}

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** How long a sentence takes to appear, word by word. */
export const readTime = (text: string): number => Math.min(4, 0.6 + text.split(' ').length * 0.14);

/** A shape between two days, for an `at` such as 2.4. A corner without a number closes. */
export function shapeAt(shapes: Shape[], measureId: string, at: number): number {
  const i = Math.max(0, Math.min(shapes.length - 1, Math.floor(at)));
  const value = (n: number) => shapes[Math.min(shapes.length - 1, n)]?.values.get(measureId) ?? 0;
  // It rests on each day, and then moves on.
  const part = Math.max(0, Math.min(1, (at - i - 0.45) / 0.55));
  return value(i) + (value(i + 1) - value(i)) * part * part * (3 - 2 * part);
}
