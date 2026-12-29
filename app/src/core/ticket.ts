import { formatDate, localDate } from './dates.ts';

/** The words on a ticket, and how far it is torn. */

/** "On your list since March" */
export const sinceLine = (since: string, now: Date): string =>
  since.slice(0, 7) === localDate(now).slice(0, 7)
    ? `Added ${formatDate(since, { month: 'short', day: 'numeric' })}`
    : `On your list since ${formatDate(since, { month: 'long' })}`;

/** How far a part is pulled before it comes off, in pixels. */
export const TEAR = 72;
/** The perforation gives way in this many steps, each with a small tap in the hand. */
export const STEPS = 6;

export interface Pull {
  /** From 0, whole, to 1, off. */
  torn: number;
  /** How many steps of the perforation have given way. */
  steps: number;
  /** The end of the perforation that still holds. */
  hinge: 'top' | 'bottom';
  /** Where the part is now: pixels to the right and down, and degrees clockwise around the hinge. */
  x: number;
  y: number;
  turn: number;
}

/**
 * Pulling the stub or the ticket, in any direction. `grip` is where it is held along the perforation, from 0 to 1.
 * It gives a little from the first pixel, tears first on the side that is pulled, and then comes with the hand.
 */
export function pull(right: number, down: number, grip: number): Pull {
  const far = Math.hypot(right, down);
  const hinge = grip + down / 120 >= 0.5 ? 'top' : 'bottom';
  const torn = Math.min(1, far / TEAR);
  const steps = Math.floor(torn * STEPS);
  // Between two steps the paper only stretches. Then the next bit gives way at once.
  const within = torn * STEPS - steps;
  const given = Math.min(1, (steps + within ** 3) / STEPS);
  const turn = far === 0 ? 0 : (right / far) * 9 * given * (hinge === 'top' ? -1 : 1);
  const follow = torn >= 1 ? 0.92 : 0.12 + 0.1 * given;
  return { torn, steps, hinge, x: right * follow, y: down * follow, turn };
}

/** Let go more than halfway, or quickly, and it comes off. */
export const comesOff = ({ torn }: Pull, speed: number): boolean => torn >= 0.6 || (torn >= 0.25 && speed > 0.5);
