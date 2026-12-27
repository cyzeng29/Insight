import type { Place } from './patterns.ts';
import { TOP } from './ratings.ts';

/** Following a word through the journal: what stands on each slip, and where it is pinned. */

/** A part of a slip. The word itself has a mark. */
export interface Piece {
  text: string;
  mark?: 'yes' | 'not';
}

/** A shorter sentence, such as "Ran!", takes the next one along. */
const SHORT = 26;
/** More than this does not fit on a slip. */
const LONG = 125;

/** Every sentence of a text, with its place. */
function sentences(text: string): { start: number; end: number }[] {
  const found: { start: number; end: number }[] = [];
  const pattern = /[^\s].*?(?:[.!?…]+["”’')]*(?=\s|$)|(?=\n)|$)/gmu;
  for (const match of text.matchAll(pattern)) found.push({ start: match.index, end: match.index + match[0].length });
  return found;
}

/** The sentences around these places, cut to what a slip can hold, exactly as the user wrote them. */
export function clip(text: string, places: Place[]): Piece[] {
  const all = sentences(text);
  const has = ({ start, end }: { start: number; end: number }) => places.some((one) => one.start >= start && one.start < end);
  const first = all.findIndex(has);
  if (first < 0) return [];
  const parts = [{ ...all[first]! }];
  const size = () => parts.reduce((sum, { start, end }) => sum + end - start, 0);
  for (let i = first + 1; i < all.length; i++) {
    const next = all[i]!;
    const short = i === first + 1 && size() < SHORT;
    if (!short && !has(next)) continue;
    if (size() + next.end - next.start > LONG) break;
    const last = parts.at(-1)!;
    if (i > 0 && all[i - 1]!.end === last.end) last.end = next.end;
    else parts.push({ ...next });
  }
  const pieces: Piece[] = [];
  for (const [i, part] of parts.entries()) {
    const near = places.filter((one) => one.start >= part.start && one.end <= part.end);
    const { start, end } = shorten(text, part, near[0]!);
    if (i > 0) pieces.push({ text: start > part.start ? ' ' : ' … ' });
    if (start > part.start) pieces.push({ text: '…' });
    let at = start;
    for (const place of near) {
      if (place.start < at || place.end > end) continue;
      if (place.start > at) pieces.push({ text: flat(text.slice(at, place.start)) });
      pieces.push({ text: flat(text.slice(place.start, place.end)), mark: place.negated ? 'not' : 'yes' });
      at = place.end;
    }
    if (end > at) pieces.push({ text: flat(text.slice(at, end)) });
    if (end < part.end) pieces.push({ text: '…' });
  }
  return pieces;
}

const flat = (text: string) => text.replace(/\s+/g, ' ');

/** The words around a place, for a sentence that goes on and on. */
function shorten(text: string, { start, end }: { start: number; end: number }, place: Place): { start: number; end: number } {
  if (end - start <= LONG * 1.25) return { start, end };
  let from = Math.max(start, Math.min(place.start - LONG * 0.45, end - LONG));
  let to = Math.min(end, from + LONG);
  from = Math.floor(from);
  to = Math.max(place.end, Math.floor(to));
  while (from > start && from < place.start && !/\s/.test(text[from - 1]!)) from++;
  while (to < end && to > place.end && !/\s/.test(text[to]!)) to--;
  if (from > place.start) from = place.start;
  return { start: from, end: to };
}

/** How wide a slip is, as a part of the page. */
export const SLIP = 0.56;
/** How far the pin is from the edge of its slip, as a part of the slip. */
const PIN = 0.1;
const EDGE = SLIP * PIN;
/** Slips are pinned up by hand. */
const TILTS = [-3, 2.4, -2, 3.2, -1.4, 1.8, -2.6];
/** So that the line down the middle is not straight. */
const DRIFT = [0, 0.02, -0.015, 0.03, 0.01];

export interface Hung {
  /** From 0 to 1 across the page. */
  pin: number;
  /** The left edge of the slip. */
  left: number;
  /** The side of the pin where the slip hangs. */
  side: 'left' | 'right';
  tilt: number;
}

/** Where 0 to 10 is across the page. */
export const across = (value: number): number => EDGE + (1 - 2 * EDGE) * (value / TOP);

/**
 * Where each slip hangs. Without ratings they take turns, left and right.
 * With them, each pin sits at that day's number, and one without a number between its neighbors.
 */
export function hang(count: number, values?: (number | undefined)[]): Hung[] {
  const known = values && between(values);
  const hung: Hung[] = [];
  for (let i = 0; i < count; i++) {
    const tilt = TILTS[i % TILTS.length]!;
    const value = known?.[i];
    let side: Hung['side'] = i % 2 === 0 ? 'left' : 'right';
    let pin = (side === 'left' ? 0.5 : 0.5) + (side === 'left' ? 1 : -1) * DRIFT[i % DRIFT.length]!;
    if (value !== undefined) {
      pin = across(value);
      if (Math.abs(pin - 0.5) > 0.01) side = pin > 0.5 ? 'left' : 'right';
    }
    const left = side === 'left' ? pin - SLIP * (1 - PIN) : pin - EDGE;
    hung.push({ pin, left: Math.max(0, Math.min(1 - SLIP, left)), side, tilt });
  }
  return hung;
}

/** Fills the gaps with a straight line. Undefined if there is no number at all. */
function between(values: (number | undefined)[]): number[] | undefined {
  const known = values.flatMap((value, at) => (value === undefined ? [] : [{ value, at }]));
  if (known.length === 0) return undefined;
  return values.map((value, i) => {
    if (value !== undefined) return value;
    const before = known.findLast(({ at }) => at < i);
    const after = known.find(({ at }) => at > i);
    if (!before || !after) return (before ?? after)!.value;
    return before.value + ((after.value - before.value) * (i - before.at)) / (after.at - before.at);
  });
}
