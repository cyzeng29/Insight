import { needsSupport } from './care.ts';
import { formatDate } from './dates.ts';
import { number, type Headline } from './headlines.ts';
import type { LifeItem } from './life.ts';
import { seeded } from './seed.ts';
import { aboutSpan } from './words.ts';

/** The passport: what was done is an ink stamp, what is to come is an outline in the same place. */

export type Shape = 'circle' | 'box' | 'oval' | 'octagon' | 'arch';

export interface StampLook {
  shape: Shape;
  ink: 1 | 2 | 3 | 4;
  /** Degrees. */
  turn: number;
  /** How far from the middle of its place. */
  x: number;
  y: number;
  /** Which part of the worn rubber it was cut from. */
  wear: number;
}

/** A place in the passport. */
export const PLACE = { width: 176, height: 141 };
/** Its size, and the room for its title. `down` moves the words where the shape is wider. */
export const SHAPES: Record<Shape, { width: number; height: number; line: number; text: number; down: number }> = {
  circle: { width: 122, height: 122, line: 100, text: 52, down: 0 },
  box: { width: 142, height: 84, line: 124, text: 44, down: 0 },
  oval: { width: 150, height: 94, line: 114, text: 44, down: 0 },
  octagon: { width: 134, height: 104, line: 114, text: 54, down: 0 },
  arch: { width: 112, height: 120, line: 96, text: 58, down: 5 },
};
const NAMES = Object.keys(SHAPES) as Shape[];

export function stampLook(id: string): StampLook {
  const roll = seeded(id);
  const around = (range: number) => (roll() * 2 - 1) * range;
  return {
    shape: NAMES[Math.floor(roll() * NAMES.length)]!,
    ink: (1 + Math.floor(roll() * 4)) as StampLook['ink'],
    turn: (roll() < 0.5 ? -1 : 1) * (2 + roll() * 6),
    x: around(5),
    y: around(4),
    wear: Math.floor(roll() * 1000),
  };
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

export interface Place {
  item: LifeItem;
  /** Its number on the bucket list. */
  number: number;
}

export const PER_PAGE = 3;

/** Everybody keeps their place, in the order things were added, so that ink lands on its own outline. */
export function passportPages(items: LifeItem[]): Place[][] {
  const places = items
    .filter((item) => item.type === 'bucket')
    .map((item, index) => ({ item, number: index + 1 }))
    // Words of danger are not something to look forward to.
    .filter(({ item }) => !needsSupport(item.title));
  const pages: Place[][] = [];
  for (let i = 0; i < places.length; i += PER_PAGE) pages.push(places.slice(i, i + PER_PAGE));
  while (pages.length < 2 || pages.length % 2 === 1) pages.push([]);
  return pages;
}

export function passportLine(pages: Place[][], quiet: boolean): Headline {
  const all = pages.flat();
  const done = all.filter(({ item }) => item.doneOn).length;
  const open = all.length - done;
  if (quiet) return { lead: 'Your', accent: 'passport.' };
  if (all.length === 0) return { lead: 'A new passport,', accent: 'still empty.' };
  const big = (n: number) => number(n).replace(/^./, (letter) => letter.toUpperCase());
  if (done === 0) return { lead: 'No ink yet.', accent: `${big(open)} waiting.` };
  return { lead: `${big(done)} stamped.`, accent: open > 0 ? `${big(open)} waiting.` : 'Room for more.' };
}

/** The small words above and below the title. */
export function stampWords({ doneOn, plannedFor, estimateMinutes }: LifeItem, shape: Shape): { above: string; below: string } {
  if (doneOn) {
    const flat = shape === 'box';
    return flat
      ? { above: '', below: formatDate(doneOn, { month: 'short', day: 'numeric', year: 'numeric' }) }
      : { above: formatDate(doneOn, { month: 'short', day: 'numeric' }), below: doneOn.slice(0, 4) };
  }
  if (plannedFor) return { above: '', below: formatDate(plannedFor, { weekday: 'short', month: 'short', day: 'numeric' }) };
  return { above: '', below: estimateMinutes ? aboutSpan(estimateMinutes).replace('~', 'about ') : 'someday' };
}

/** Fine wavy lines, as on the paper of a banknote. Two waves that drift apart and meet again. */
export function guilloche(width: number, height: number): string {
  const lines: string[] = [];
  for (let row = 0; row * 17 < height + 10; row++) {
    for (const side of [0, 1]) {
      let path = '';
      for (let x = 0; x <= width; x += 4) {
        const swell = 3 + 1.8 * Math.sin(x / 41 + row * 0.9);
        const y = 6 + row * 17 + swell * Math.sin(x / 11 + row * 0.55 + side * Math.PI * 0.72);
        path += `${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(1)}`;
      }
      lines.push(path);
    }
  }
  return lines.join('');
}
