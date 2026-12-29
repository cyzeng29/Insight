import type { Entry } from './journal.ts';
import { localDate } from './dates.ts';
import { mayShow } from './patterns.ts';
import type { Rating } from './ratings.ts';
import { smooth } from './wheel.ts';

/**
 * Zooming out of the day, and what a day left behind. The ring makes way for the rows of its week (see strips.ts).
 */

/** Zoom goes on below 0, the whole day. */
export const WEEK_ZOOM = -1;
export type Level = 'hours' | 'day' | 'week';
export const levelOf = (zoom: number): Level => (zoom > 0.3 ? 'hours' : zoom > -0.5 ? 'day' : 'week');

/** How far the week has opened, from 0 to 1. */
export const opened = (zoom: number) => smooth(-zoom);

/* Days and weeks. `weekday` is that of today, with 0 for Monday. */

/** The week a day is in: 0 is this week, -1 the last. */
export const weekOf = (day: number, weekday: number) => Math.floor((day + weekday) / 7);
/** Its place in the week, from 0 for Monday. */
export const placeInWeek = (day: number, weekday: number) => (((day + weekday) % 7) + 7) % 7;
/** The first day of a week. */
export const mondayOf = (week: number, weekday: number) => week * 7 - weekday;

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
