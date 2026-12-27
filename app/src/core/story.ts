import { addDays, formatDate } from './dates.ts';
import type { Headline } from './headlines.ts';
import type { Entry } from './journal.ts';
import { mayShow } from './moons.ts';
import { weekStory, type WeekStory } from './patterns.ts';
import { TOP, type Measure, type Rating } from './ratings.ts';
import { weekDates, weekStart, type DayPlan, type Occurrence } from './schedule.ts';

/** The story of a week: a few pictures that play one after the other, each only if it has something true to show. */

/** One day on the turning wheel. */
export interface Turn {
  date: string;
  blocks: { start: number; end: number; kind: Occurrence['kind'] }[];
  /** When something was written, in minutes after midnight. */
  pages: number[];
}

/** The ratings of one day, by measure. */
export interface Shape {
  date: string;
  values: Map<string, number>;
}

interface Telling {
  line: Headline;
  /** The facts below the line. */
  detail: string;
  /** How long it takes, and how much of that the picture moves. */
  seconds: number;
  moving: number;
}

export type Panel = Telling &
  (
    | { kind: 'wheel'; turns: Turn[] }
    | { kind: 'flower'; measures: Measure[]; shapes: Shape[] }
    | { kind: 'word'; word: string; dates: string[]; week: string[] }
    | { kind: 'line'; text: string; entryId: string; date: string }
    | { kind: 'end' }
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
  plans: Map<string, DayPlan>;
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
  const { monday, today, minutes, measures, plans } = week;
  const entries = week.entries.filter(({ date }) => date <= today);
  const ratings = week.ratings.filter(({ date }) => date <= today);
  if (!hasStory(entries, ratings, monday, today)) return { panels: [], quiet: false };
  const quiet = isHard(entries, measures, ratings, monday);
  const found = weekStory(entries.filter(mayShow), measures, ratings, monday);
  const dates = weekDates(monday);
  const own = entries.filter((entry) => inWeek(entry.date, monday) && mayShow(entry));

  const panels: Panel[] = [];
  const turns = dates.map((date): Turn => {
    const until = date < today ? Infinity : minutes;
    return {
      date,
      blocks: (plans.get(date)?.blocks ?? []).filter(({ start }) => start < until).map(({ start, end, kind }) => ({ start, end: Math.min(end, until), kind })),
      pages: own.filter((entry) => entry.date === date).map(({ createdAt }) => new Date(createdAt)).map((at) => at.getHours() * 60 + at.getMinutes()),
    };
  });
  if (turns.some(({ blocks, pages }) => blocks.length + pages.length > 0)) panels.push(wheelPanel(turns, quiet));

  const shown = measures.filter((one) => !one.hidden && ratings.some(({ date, measureId }) => measureId === one.id && inWeek(date, monday)));
  const shapes = dates
    .map((date) => ({ date, values: new Map(ratings.filter((one) => one.date === date && shown.some(({ id }) => id === one.measureId)).map((one) => [one.measureId, one.value])) }))
    .filter(({ values }) => values.size > 0);
  if (shapes.length > 1) panels.push(flowerPanel(shown, shapes, found, quiet));

  if (found.theme) {
    const ids = new Set(found.theme.entryIds);
    const days = [...new Set(own.filter(({ id }) => ids.has(id)).map(({ date }) => date))].sort();
    panels.push({
      kind: 'word', word: found.theme.label, dates: days, week: dates,
      line: { lead: 'One word', accent: 'came back.' },
      detail: `On ${listed(days.map((date) => formatDate(date, { weekday: 'long' })))}.`,
      seconds: 7.5, moving: 5,
    });
  }
  if (found.quote) {
    const writing = penTime(found.quote.text);
    panels.push({
      kind: 'line', ...found.quote,
      line: { lead: 'You wrote', accent: 'this down.' },
      detail: formatDate(found.quote.date, { weekday: 'long', month: 'long', day: 'numeric' }),
      seconds: writing + 3.2, moving: writing + 0.6,
    });
  }
  panels.push({ kind: 'end', line: lastWords(own.length, quiet), detail: '', seconds: 5, moving: 5 });
  return { panels: quiet ? panels.map((one) => ({ ...one, seconds: one.seconds * 1.2, moving: one.moving * 1.2 })) : panels, quiet };
}

/** Whole hours are close enough for a week. */
const hours = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : minutes < 90 ? 'an hour' : `${Math.round(minutes / 60)} hours`);

function wheelPanel(turns: Turn[], quiet: boolean): Panel {
  const sum = (kind: string) => turns.flatMap(({ blocks }) => blocks).filter((one) => one.kind === kind).reduce((all, { start, end }) => all + end - start, 0);
  const [work, life] = [sum('work'), sum('life')];
  const written = turns.filter(({ pages }) => pages.length > 0).length;
  const busy = turns
    .map(({ date, blocks }) => ({ date, minutes: blocks.reduce((all, { start, end }) => all + end - start, 0) }))
    .sort((a, b) => b.minutes - a.minutes);
  const fullest = busy[1]!.minutes > 0 && busy[0]!.minutes >= busy[1]!.minutes * 1.2 ? busy[0]!.date : null;
  const planned = [work > 0 && `${hours(work)} of work`, life > 0 && `${hours(life)} of life`].filter(Boolean).join(' and ');
  const pages = written > 0 && `${written === 1 ? 'a page on one day' : `pages on ${written} days`}`;
  const detail = [planned && `${planned} planned`, pages].filter(Boolean).join(', ');
  return {
    kind: 'wheel', turns,
    line: quiet || !fullest ? { lead: 'Seven days,', accent: 'one turn each.' } : { lead: `${formatDate(fullest, { weekday: 'long' })} was`, accent: 'the full one.' },
    detail: detail ? `${detail[0]!.toUpperCase()}${detail.slice(1)}.` : '',
    seconds: 11, moving: 8.5,
  };
}

function flowerPanel(measures: Measure[], shapes: Shape[], { higher, lower }: WeekStory, quiet: boolean): Panel {
  const most = [higher, lower].filter((one) => one !== null).sort((a, b) => Math.abs(b.week - b.usual) - Math.abs(a.week - a.usual))[0];
  const moving = shapes.length * 0.95 + 0.6;
  const told = most && !quiet;
  return {
    kind: 'flower', measures, shapes,
    line: told ? { lead: `${most.measure.name},`, accent: most.week > most.usual ? 'higher than usual.' : 'lower than usual.' } : { lead: 'How the days', accent: 'felt.' },
    detail: told ? `${most.week.toFixed(1)} on average. In the weeks before, ${most.usual.toFixed(1)}.` : `From the ${shapes.length} days you rated.`,
    seconds: moving + 2.6, moving,
  };
}

/** Something to take along. A hard week is not asked for anything. */
function lastWords(pages: number, quiet: boolean): Headline {
  if (quiet) return { lead: 'That was the week.', accent: 'You can put it down here.' };
  if (pages === 0) return { lead: 'What did the numbers', accent: 'leave out?' };
  return { lead: 'What would you keep', accent: 'from this week?' };
}

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

// The pen

/** When each letter is written, in seconds. The pen slows down at the end of a word, and rests after a comma or a full stop. */
export function penStrokes(text: string): number[] {
  let at = 0;
  return [...text].map((letter) => {
    const start = at;
    at += letter === ' ' ? 0.075 : /[,;:]/.test(letter) ? 0.24 : /[.!?…]/.test(letter) ? 0.36 : 0.047;
    return start;
  });
}
/** Long sentences are not written slower than people like to wait. */
export const penTime = (text: string): number => Math.min(6.5, (penStrokes(text).at(-1) ?? 0) + 0.2);

/** How far the wheel has turned after this part of the time, in days. Each day starts and ends gently. */
export function turned(part: number, days = 7): number {
  const at = Math.max(0, Math.min(1, part)) * days;
  const day = Math.min(days - 1, Math.floor(at));
  const into = at - day;
  return day + into * 0.45 + 0.55 * into * into * (3 - 2 * into);
}

/** A shape between two days, for an `at` such as 2.4. Petals without a number close. */
export function shapeAt(shapes: Shape[], measureId: string, at: number): number {
  const i = Math.max(0, Math.min(shapes.length - 1, Math.floor(at)));
  const value = (n: number) => shapes[Math.min(shapes.length - 1, n)]?.values.get(measureId) ?? 0;
  // It rests on each day, and then moves on.
  const part = Math.max(0, Math.min(1, (at - i - 0.45) / 0.55));
  return value(i) + (value(i + 1) - value(i)) * part * part * (3 - 2 * part);
}
