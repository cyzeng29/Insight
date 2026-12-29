import { needsSupport } from './care.ts';
import { formatDate } from './dates.ts';
import type { Answer } from './lived.ts';
import { byDay, TOP, type Measure, type Rating } from './ratings.ts';
import { DAY, dayPlan, freeGaps, type Occurrence, type Span } from './schedule.ts';
import { blocksOf, clamp, smooth } from './wheel.ts';
import { formatBlock, formatSpan } from './words.ts';

/** A week as seven rows, one for each day, with the morning on the left and the night on the right. */

/** Something planned, on its row. `lane` of `lanes` is its place beside what is at the same time. */
export interface Piece extends Span {
  key: string;
  kind: Occurrence['kind'];
  /** Known not to have happened. What nobody was asked about stays as it was planned. */
  missed: boolean;
  lane: number;
  lanes: number;
  event: Occurrence;
}
export interface Strip {
  date: string;
  pieces: Piece[];
  /** By measure. */
  values: Map<string, number>;
}
/** What became of plans, by date and event. */
export type Answers = Map<string, Map<string, Answer>>;

export function stripsOf(dates: string[], all: Occurrence[], { answers, ratings = [] }: { answers?: Answers; ratings?: Rating[] } = {}): Strip[] {
  const answer = (one: Occurrence) => answers?.get(one.date)?.get(one.eventId);
  // What was moved lies where it really was.
  const lived = all.map((one) => {
    const { state, start } = answer(one) ?? {};
    return state === 'moved' && start != null ? { ...one, start, end: start + one.end - one.start } : one;
  });
  const values = byDay(ratings);
  return dates.map((date) => ({
    date,
    pieces: blocksOf(dayPlan(lived, date).blocks, () => 0).map(({ key, start, end, lane, lanes, event }) => ({
      key, start, end, lane, lanes, event, kind: event.kind, missed: answer(event)?.state === 'slipped',
    })),
    values: values.get(date) ?? new Map(),
  }));
}

/** The hours that all rows show: from six in the morning, or from the first thing before that. */
export function hoursShown(strips: Strip[]): Span {
  const first = Math.min(...strips.flatMap(({ pieces }) => pieces.map(({ start }) => start)), 6 * 60);
  return { start: Math.floor(first / 60) * 60, end: DAY };
}

/** Energy comes first. The others stay in their order. */
export const energyFirst = (measures: Measure[]): Measure[] => [...measures].sort((a, b) => Number(isEnergy(b)) - Number(isEnergy(a)));
const isEnergy = ({ name }: Measure) => /^energy$/i.test(name.trim());

/** The rating at the end of the rows: the chosen one, or else the first that this week has. */
export const ratingShown = (measures: Measure[], strips: Strip[], chosen?: string): Measure | undefined =>
  measures.find(({ id }) => id === chosen) ?? measures.find(({ id }) => strips.some(({ values }) => values.has(id))) ?? measures[0];

/** One true thing about the week, or nothing. A fact, never a reason. */
export function factOf(strips: Strip[], measure: Measure | undefined, today: string): string | undefined {
  return (measure && ratingFact(strips, measure, today)) ?? fullestFact(strips);
}

function ratingFact(strips: Strip[], { id, name, better, ...rest }: Measure, today: string): string | undefined {
  const rated = strips.flatMap(({ date, values }) => (values.has(id) ? [{ date, value: values.get(id)! }] : []));
  if (rated.length < 3) return undefined;
  const [first, second] = rated.sort((a, b) => (better === 'high' ? b.value - a.value : a.value - b.value));
  if (first!.value === second!.value) return undefined;
  const day = formatDate(first!.date, { weekday: 'long' });
  const far = strips.at(-1)!.date > today ? ' so far' : '';
  const number = `${first!.value} of ${TOP}`;
  if (isEnergy({ id, name, better, ...rest })) return `${day} had your most energy${far}, ${number}.`;
  const top = better === 'high' ? 'highest' : 'lowest';
  // A long name stands above the numbers already, and the sentence stays on one line.
  return name.length > 12 ? `${top[0]!.toUpperCase()}${top.slice(1)} on ${day}${far}, ${number}.` : `${name} was ${top} on ${day}${far}, ${number}.`;
}

function fullestFact(strips: Strip[]): string | undefined {
  // Nobody knows how long something without an end takes.
  if (strips.some(({ pieces }) => pieces.some(({ event }) => event.openEnded))) return undefined;
  const planned = strips
    .map(({ date, pieces }) => ({ date, minutes: DAY - freeGaps(pieces, 0, DAY).reduce((sum, { start, end }) => sum + end - start, 0) }))
    .sort((a, b) => b.minutes - a.minutes);
  const [first, second] = planned;
  if (first!.minutes < 120 || first!.minutes - second!.minutes < 60) return undefined;
  return `${formatDate(first!.date, { weekday: 'long' })} had the most planned, ${formatSpan(first!.minutes)}.`;
}

const KINDS = { work: 'work', life: 'life', phone: 'calendar' };
/** A row in words. Titles with words of danger are left out. */
export function stripLabel({ date, pieces, values }: Strip, measure?: Measure): string {
  const said = pieces.map(({ kind, missed, event }) => {
    const what = needsSupport(event.title) ? KINDS[kind] : `${event.title}, ${KINDS[kind]}`;
    return `${what[0]!.toUpperCase()}${what.slice(1)}, ${formatBlock(event)}${missed ? ', didn’t happen' : ''}.`;
  });
  const value = measure && values.get(measure.id);
  return [
    `${formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}.`,
    ...(said.length > 0 ? said : ['Nothing planned.']),
    measure && (value === undefined ? `${measure.name} not rated.` : `${measure.name} ${value} of ${TOP}.`),
  ]
    .filter(Boolean)
    .join(' ');
}

/** The rows of the story, one after the other. Then the ratings land, and the sentence comes last. All from 0 to 1. */
export const drawing = {
  /** How far a day is drawn, from morning to night. */
  row: (now: number, i: number) => clamp((now - i * 0.095) / 0.15, 0, 1),
  value: (now: number, i: number) => smooth(now, 0.74 + i * 0.02, 0.82 + i * 0.02),
  fact: (now: number) => smooth(now, 0.94, 1),
};
