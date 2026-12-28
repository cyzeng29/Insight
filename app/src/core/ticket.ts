import { formatDate, localDate } from './dates.ts';

/** The words on a ticket, and how far it is torn. */

/** "On your list since March" */
export const sinceLine = (since: string, now: Date): string =>
  since.slice(0, 7) === localDate(now).slice(0, 7)
    ? `Added ${formatDate(since, { month: 'short', day: 'numeric' })}`
    : `On your list since ${formatDate(since, { month: 'long' })}`;

/** How far a stub is pulled before it comes off, in pixels. */
export const TEAR = 92;
/** The perforation gives way in this many steps, each with a small tap in the hand. */
export const STEPS = 7;

export interface Pull {
  /** From 0, whole, to 1, off. */
  torn: number;
  /** How many steps of the perforation have given way. */
  steps: number;
  /** The end of the perforation that still holds. */
  hinge: 'top' | 'bottom';
  /** Degrees, away from the ticket. */
  turn: number;
  /** How far the stub has come away, in pixels. */
  gap: number;
}

/**
 * Pulling a stub to the right, away from its ticket. `down` is the way beside the perforation, and `grip` where the
 * stub is held along it, from 0 to 1. It tears first on the side that is pulled.
 */
export function pull(right: number, down: number, grip: number): Pull {
  const hinge = grip + down / 120 >= 0.5 ? 'top' : 'bottom';
  const torn = Math.min(1, Math.hypot(Math.max(0, right), down * 0.7) / TEAR);
  const steps = Math.floor(torn * STEPS);
  // Between two steps the paper only stretches. Then the next bit gives way at once.
  const within = torn * STEPS - steps;
  const given = Math.min(1, (steps + within ** 3) / STEPS);
  return { torn, steps, hinge, turn: 9 * given, gap: 5 * given };
}

/** Let go more than halfway, or quickly, and it comes off. */
export const comesOff = ({ torn }: Pull, speed: number): boolean => torn >= 0.6 || (torn >= 0.25 && speed > 0.7);
