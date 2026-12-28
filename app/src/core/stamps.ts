import { needsSupport } from './care.ts';
import { formatDate } from './dates.ts';
import type { LifeItem } from './life.ts';
import { seeded } from './seed.ts';

/** The stamp of something that was done. */

export type Shape = 'circle' | 'box' | 'oval' | 'octagon' | 'arch';

/** The room around a stamp. */
export const PLACE = { width: 160, height: 132 };
/** Its size, and the room for its title. `down` moves the words where the shape is wider. */
export const SHAPES: Record<Shape, { width: number; height: number; line: number; text: number; down: number }> = {
  circle: { width: 122, height: 122, line: 100, text: 52, down: 0 },
  box: { width: 142, height: 84, line: 124, text: 44, down: 0 },
  oval: { width: 150, height: 94, line: 114, text: 44, down: 0 },
  octagon: { width: 134, height: 104, line: 114, text: 54, down: 0 },
  arch: { width: 112, height: 120, line: 96, text: 58, down: 5 },
};
const NAMES = Object.keys(SHAPES) as Shape[];

/** The same item always has the same stamp. `color` is one of `--m1` to `--m6`. */
export function stampLook(id: string): { shape: Shape; color: number } {
  const roll = seeded(id);
  return { shape: NAMES[Math.floor(roll() * NAMES.length)]!, color: 1 + Math.floor(roll() * 6) };
}

export interface Fitted {
  size: number;
  lines: string[];
}
const SIZES = [21, 19, 17, 15, 13.5, 12, 11];

/** Sets a title as large as it fits, in up to four lines. What is still too long is cut. */
export function fitTitle(title: string, line: number, height: number): Fitted {
  const words = title.trim().split(/\s+/);
  for (const size of SIZES) {
    const lines = wrap(words, line / size);
    if (lines.length <= 4 && lines.length * size * 1.16 <= height && lines.every((one) => widthOf(one) * size <= line)) return { size, lines };
  }
  const size = SIZES.at(-1)!;
  const most = Math.min(4, Math.floor(height / (size * 1.16)));
  const all = wrap(words, line / size);
  const lines = all.slice(0, most).map((one, i) => cut(one, line / size, i === most - 1 && all.length > most));
  return { size, lines };
}

function wrap(words: string[], room: number): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;
    if (lines.length > 0 && widthOf(longer) <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

function cut(line: string, room: number, more: boolean): string {
  if (!more && widthOf(line) <= room) return line;
  const letters = [...line];
  while (letters.length > 1 && widthOf(`${letters.join('')}…`) > room) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}

/** About how wide the words are in Lora, for a letter size of 1. A little too much is better than too little. */
export function widthOf(text: string): number {
  let width = 0;
  for (const letter of text) {
    if (/[ilj.,’'!|:;]/.test(letter)) width += 0.3;
    else if (/[frtI\s()-]/.test(letter)) width += 0.4;
    else if (/[mwMW@]/.test(letter)) width += 0.9;
    else if (/[A-Z0-9]/.test(letter)) width += 0.69;
    else if (/[a-z]/.test(letter)) width += 0.56;
    // Other alphabets and signs can be as wide as they are high.
    else width += /[\u00c0-\u024f]/.test(letter) ? 0.65 : 1.05;
  }
  return width;
}

/** What was done from the bucket list, the newest first. Words of danger are nothing to look back on here. */
export const doneItems = (items: LifeItem[]): LifeItem[] =>
  items.filter((item) => item.type === 'bucket' && item.doneOn && !needsSupport(item.title)).sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));

/** The date, above and below the title. */
export function stampDate(doneOn: string, shape: Shape): { above: string; below: string } {
  if (shape === 'box') return { above: '', below: formatDate(doneOn, { month: 'short', day: 'numeric', year: 'numeric' }) };
  return { above: formatDate(doneOn, { month: 'short', day: 'numeric' }), below: doneOn.slice(0, 4) };
}
