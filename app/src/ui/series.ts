import { addDays, daysBetween } from '../core/dates.ts';
import { smooth } from '../core/patterns.ts';
import { leavesOf, type Measure, type Rating } from '../core/ratings.ts';

/** The numbers behind the lines on the Patterns page. */

export type Range = 'fortnight' | 'month' | 'quarter' | 'all';
const LENGTHS: Record<Exclude<Range, 'all'>, number> = { fortnight: 14, month: 30, quarter: 91 };
/** A shorter time would make a few days look like a story. */
const SHORTEST = 14;

/** The first day to show. Time before the first rating is left out. */
export function startOf(range: Range, first: string | undefined, today: string): string {
  const shortest = addDays(today, 1 - SHORTEST);
  const wanted = range === 'all' ? '0000-01-01' : addDays(today, 1 - LENGTHS[range]);
  const start = first && first > wanted ? first : wanted;
  return !first || start > shortest ? shortest : start;
}

/** Every date from one to the other, both included. */
export const datesBetween = (from: string, to: string): string[] =>
  Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));

/** The numbers of each measure by date. */
export function byMeasure(ratings: Rating[]): Map<string, Map<string, number>> {
  const found = new Map<string, Map<string, number>>();
  for (const { measureId, date, value } of ratings) {
    if (!found.has(measureId)) found.set(measureId, new Map());
    found.get(measureId)!.set(date, value);
  }
  return found;
}

/** Null without any number, which is not the same as 0. */
export const average = (values: number[]): number | null =>
  values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

export const oneDecimal = (value: number): string => (Math.round(value * 10) / 10).toFixed(1);

/** With fewer rated days, an average says more than is known. */
export const ENOUGH = 7;

/** The parts of a line without a gap in them. */
export function stretches(values: (number | null)[]): { at: number; value: number }[][] {
  const parts: { at: number; value: number }[][] = [];
  values.forEach((value, at) => {
    if (value === null) return;
    const last = parts.at(-1);
    if (last && last.at(-1)!.at === at - 1) last.push({ at, value });
    else parts.push([{ at, value }]);
  });
  return parts;
}

/**
 * The line of the averages around each day. Every part begins and ends on a rated day,
 * or scattered ratings would leave lines over days when nothing was rated.
 */
export function lineParts(dates: string[], byDate: Map<string, number>): { at: number; value: number }[][] {
  const rated = ({ at }: { at: number }) => byDate.has(dates[at]!);
  return stretches(smooth(dates, byDate))
    .map((part) => part.slice(Math.max(0, part.findIndex(rated)), part.findLastIndex(rated) + 1))
    .filter((part) => part.length > 1);
}

/** A name in the middle of a sentence. Names such as "PhD" stay as they are. */
export const inSentence = (name: string): string => (/^[A-Z][a-z-]*( |$)/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name);

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** What the leaves say. Never what was worse. Empty when there is nothing to say. */
export function betterThanUsual(measures: Measure[], values: Map<string, number>, usual: Map<string, number>): string {
  const names = measures.filter((one) => leavesOf(one, values.get(one.id), usual.get(one.id)) > 0).map(({ name }) => inSentence(name));
  return names.length > 0 ? `Better than usual: ${listed(names)}.` : '';
}
