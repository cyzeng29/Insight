import type { Place } from './patterns.ts';

/** The sentences of an entry in which certain words stand, short enough for a card. */

/** A part of a card. The word itself has a mark. */
export interface Piece {
  text: string;
  mark?: 'yes' | 'not';
}

/** A shorter sentence, such as "Ran!", takes the next one along. */
const SHORT = 26;
/** More than this does not fit on a card. */
const LONG = 125;

/** Every sentence of a text, with its place. */
export function sentences(text: string): { start: number; end: number }[] {
  const found: { start: number; end: number }[] = [];
  const pattern = /[^\s].*?(?:[.!?…]+["”’')]*(?=\s|$)|(?=\n)|$)/gmu;
  for (const match of text.matchAll(pattern)) found.push({ start: match.index, end: match.index + match[0].length });
  return found;
}

/** The sentences around these places, cut to what a card can hold, exactly as the user wrote them. */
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
