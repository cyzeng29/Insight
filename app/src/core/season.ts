import { addDays, daysBetween, formatDate } from './dates.ts';
import { TOP, type Measure, type Rating } from './ratings.ts';
import { weekDates, weekStart } from './schedule.ts';

/** The last weeks as rows, from Monday to Sunday, with one rating for each day. */

/** As many rows as a phone shows at once. */
export const MOST_WEEKS = 12;
/** A week has an average from this many rated days. */
const RATED = 4;

export interface SeasonDay {
  date: string;
  /** Missing on a day that was not rated. */
  value?: number;
}
export interface SeasonWeek {
  monday: string;
  /** All seven, also those still to come. */
  days: SeasonDay[];
  /** The average of the week, once enough of it is rated to say something. */
  mean?: number;
}

/** The weeks from the first one with any rating up to this one, so that every measure has the same rows. */
export function seasonOf(ratings: Rating[], measureId: string, today: string): SeasonWeek[] {
  const past = ratings.filter(({ date }) => date <= today);
  if (past.length === 0) return [];
  const [last, first] = [weekStart(today), weekStart(past.reduce((a, b) => (a.date < b.date ? a : b)).date)];
  const count = Math.min(MOST_WEEKS, daysBetween(first, last) / 7 + 1);
  const values = new Map(past.filter((one) => one.measureId === measureId).map(({ date, value }) => [date, value]));
  return Array.from({ length: count }, (_, i) => {
    const monday = addDays(last, (i + 1 - count) * 7);
    const days = weekDates(monday).map((date) => ({ date, value: values.get(date) }));
    const known = days.flatMap(({ value }) => value ?? []);
    return { monday, days, mean: known.length < RATED ? undefined : known.reduce((a, b) => a + b, 0) / known.length };
  });
}

/** Weeks are only compared when there are enough of them. */
const WEEKS = 4;
/** How far the best week must be ahead of the next one, on average, and how pleasant it must have been. */
const AHEAD = 0.8;
const PLEASANT = 6;

/**
 * The best week for a measure, if one is clearly ahead. A fact, never a reason, and nothing about the hardest one.
 * `unsaid` are dates with a page that was kept out of the pictures: nobody is told that this was a good week.
 */
export function seasonFact(weeks: SeasonWeek[], { name, better }: Pick<Measure, 'name' | 'better'>, today: string, unsaid: ReadonlySet<string>): string | undefined {
  // This week may still change.
  const known = weeks.flatMap(({ monday, days, mean }) =>
    mean === undefined || days[6]!.date >= today ? [] : [{ monday, days, pleasant: better === 'high' ? mean : TOP - mean }],
  );
  if (known.length < WEEKS) return undefined;
  const [best, next] = known.sort((a, b) => b.pleasant - a.pleasant);
  if (best!.pleasant < PLEASANT || best!.pleasant - next!.pleasant < AHEAD || best!.days.some(({ date }) => unsaid.has(date))) return undefined;
  const week = `in the week of ${formatDate(best!.monday, { month: 'short', day: 'numeric' })}`;
  if (/^sleep$/i.test(name.trim())) return `Your best sleep was ${week}.`;
  if (/^energy$/i.test(name.trim())) return `You had the most energy ${week}.`;
  const top = better === 'high' ? 'highest' : 'lowest';
  // The name is chosen right above, so a long one is not said again.
  return name.length > 12 ? `${top[0]!.toUpperCase()}${top.slice(1)} ${week}.` : `${name} was ${top} ${week}.`;
}
