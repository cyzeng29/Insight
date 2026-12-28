import { formatDate, localDate } from './dates.ts';
import type { Occurrence } from './schedule.ts';
import type { Suggestion } from './suggest.ts';
import { shortTime } from './words.ts';

/** The words around a printed ticket, and how far it is torn. */

/** "On your list since March" */
export const sinceLine = (since: string, now: Date): string =>
  since.slice(0, 7) === localDate(now).slice(0, 7)
    ? `On your list since ${formatDate(since, { month: 'short', day: 'numeric' })}`
    : `On your list since ${formatDate(since, { month: 'long' })}`;

/** What comes after it on that day, so that it is clear how much room there is. */
export function beforeLine({ date, end }: Suggestion, planned: Occurrence[]): string {
  const next = planned
    .filter((one) => one.date === date && !one.allDay && one.start >= end)
    .sort((a, b) => a.start - b.start)[0];
  return next ? `Before ${next.title} at ${shortTime(next.start)}` : 'Nothing planned after it';
}

/** How far a stub is pulled before it comes off. */
export const TEAR = 84;

export interface Pull {
  /** From 0, whole, to 1, off. */
  torn: number;
  /** The end of the perforation that still holds. */
  hinge: 'start' | 'end';
  /** Degrees, away from the ticket. */
  turn: number;
}

/**
 * Pulling a stub away from its ticket. `away` is the distance straight from the perforation, `along` the distance
 * beside it, `grip` where it is held along the perforation, from 0 to 1. It tears first on the side that is pulled.
 */
export function pull(away: number, along: number, grip: number): Pull {
  const hinge = grip + along / 120 >= 0.5 ? 'start' : 'end';
  const torn = Math.min(1, Math.hypot(Math.max(0, away), along * 0.8) / TEAR);
  // Paper gives a little at first, and then all at once.
  return { torn, hinge, turn: 11 * torn ** 1.5 };
}

/** Let go more than halfway, or quickly, and it comes off. */
export const comesOff = ({ torn }: Pull, speed: number): boolean => torn >= 0.6 || (torn >= 0.25 && speed > 0.7);
