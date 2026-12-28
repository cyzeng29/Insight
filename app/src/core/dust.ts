import { chance, smoothstep } from './grains.ts';

/** The page of a saved entry turns to dust, and the dust flows into the wave of the journal. Only the sums are here; ui/dust.ts draws. */

/** When things happen, in seconds. */
export const DUST = {
  /** The first and the last bit of paper let go. */
  crumbles: [0.08, 0.86],
  /** The screen below appears. */
  clears: [0.75, 1.35],
  /** On another screen, the dust draws together and goes into the Journal of the dock. */
  settles: [1.55, 1.85],
  ends: 1.9,
} as const;

/** How wide the cloud is while it gathers above the dock. */
const LARGE = 25;

export interface Point {
  x: number;
  y: number;
}

/** Breaks text into lines the way a text field does. `measure` gives the width of a piece of text. */
export function wrapLines(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    // A line can end after spaces and dashes. Spaces at its end hang over the edge.
    for (const word of paragraph.split(/(?<=\s)(?=\S)|(?<=[-–—])(?=\S)/)) {
      if (measure((line + word).trimEnd()) <= width) {
        line += word;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      // Too long for any line, such as a link.
      while (line.length > 1 && measure(line.trimEnd()) > width) {
        let fits = line.length - 1;
        while (fits > 1 && measure(line.slice(0, fits)) > width) fits--;
        lines.push(line.slice(0, fits));
        line = line.slice(fits);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Smooth noise from 0 to 1: places that are close get numbers that are close. */
export function noise(x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [smoothstep(0, 1, x - left), smoothstep(0, 1, y - top)];
  const corner = (i: number, j: number) => chance((left + i) * 12.7 + (top + j) * 71.3 + 3);
  const upper = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * across;
  const lower = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * across;
  return upper + (lower - upper) * down;
}

/** When a place on the page lets go, in seconds. From the top to the bottom, with a ragged, sandy edge. `x` and `y` go from 0 to 1. */
export function letsGo(x: number, y: number, seed: number): number {
  const ragged = (noise(x * 3, y * 5) - 0.5) * 0.42 + (noise(x * 14, y * 22) - 0.5) * 0.16;
  // Most of the sand goes at once, and some holds on for a while.
  const sandy = (chance(seed) ** 2 - 0.33) * 0.32;
  const order = Math.min(1, Math.max(0, 0.13 + y * 0.72 + (1 - x) * 0.06 + ragged + sandy));
  return DUST.crumbles[0] + (DUST.crumbles[1] - DUST.crumbles[0]) * order;
}

/** How long a grain is in the air. The last one lands before the end. */
export const airTime = (seed: number): number => 0.68 + 0.24 * chance(seed + 0.5);

/** How strongly a grain is drawn to its goal: not at all when it lets go, and completely when it lands. */
export const pull = (part: number): number => smoothstep(0.05, 1, part) ** 1.3;

/** The wind at one place of the page. It is nearly the same close by, so that grains fly in veils and not one by one. */
export interface Gust extends Point {
  /** How far the way to the goal bends to a side. */
  bend: number;
}
export function gustAt({ x, y }: Point): Gust {
  const angle = (noise(x / 80, y / 60) - 0.3) * 5.5;
  const strength = 34 + 80 * noise(x / 30 + 9, y / 30);
  return { x: Math.cos(angle) * strength + 24, y: Math.sin(angle) * strength * 0.8 - 26, bend: (noise(x / 95 + 40, y / 130) - 0.5) * 230 };
}

/**
 * Where a grain is. `part` is how much of its flight is over. It lifts off with the wind, together with the ones
 * around it, and then turns in to its goal. `place` is its own place, seen from there.
 */
export function flight(from: Point, gust: Gust, goal: Point, place: Point, part: number): Point {
  if (part <= 0) return from;
  if (part >= 1) return { x: goal.x + place.x, y: goal.y + place.y };
  const drawn = pull(part);
  const [x, y] = [from.x + gust.x * part, from.y + gust.y * part];
  // Around it once, closer and closer.
  const turn = (1 - drawn) * 2.6;
  const wide = 1 + (1 - drawn) * 1.5;
  const near = {
    x: goal.x + (place.x * Math.cos(turn) - place.y * Math.sin(turn)) * wide,
    y: goal.y + (place.x * Math.sin(turn) + place.y * Math.cos(turn)) * wide,
  };
  const aside = Math.sin(Math.PI * drawn) * gust.bend;
  return { x: x + (near.x - x) * drawn + aside * 0.8, y: y + (near.y - y) * drawn + Math.abs(aside) * 0.15 };
}

/** How wide the cloud above the dock is, until it is as small as the icon. */
export const cloudAt = (time: number, radius: number): number => LARGE + (radius - LARGE) * smoothstep(...DUST.settles, time);
