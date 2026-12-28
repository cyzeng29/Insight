import { needsSupport } from './care.ts';
import { weekStart } from './schedule.ts';
import { daysBetween } from './dates.ts';
import { number, type Headline } from './headlines.ts';
import type { LifeItem } from './life.ts';
import { seeded } from './seed.ts';

/** Resolutions as things: a running track, books on a shelf, and stones piled along a path. */

export type Kind = 'track' | 'shelf' | 'cairn';
/** A shelf holds this many. Larger goals are piled in stones, which can stand for more than one. */
const MOST_BOOKS = 36;
const MOST_STONES = 30;

/** Weeks go round a track. A year, or anything to read, fills a shelf. The rest is a pile of stones. */
export function objectFor({ title, target }: LifeItem): Kind {
  if (target!.period === 'week') return 'track';
  const fits = target!.count <= MOST_BOOKS;
  return fits && (target!.period === 'year' || /\b(read|books?)\b/i.test(title)) ? 'shelf' : 'cairn';
}

export const keptUp = (items: LifeItem[]): LifeItem[] => items.filter((item) => item.type === 'resolution' && item.target && !needsSupport(item.title));

// ---- The track

export const TRACK = { width: 352, height: 198, band: 28 };

export interface Lap {
  /** Where it starts, and how long it is, along the middle of the lane. */
  from: number;
  length: number;
  /** From 0 to 1. */
  full: number;
  thisWeek: boolean;
  /** Before the goal was set. */
  before: boolean;
}

export function trackLength(): number {
  const { width, height, band } = TRACK;
  return 2 * (width - height) + Math.PI * (height - band);
}

/** The middle of the lane, clockwise from the finish line at the top. */
export function trackPath(): string {
  const { width, height, band } = TRACK;
  const r = (height - band) / 2;
  const [left, right, top, bottom] = [height / 2, width - height / 2, band / 2, height - band / 2];
  return `M${width / 2} ${top}H${right}A${r} ${r} 0 0 1 ${right} ${bottom}H${left}A${r} ${r} 0 0 1 ${left} ${top}Z`;
}

/** Eight weeks, once round. Each time has its own stretch, unless there are so many that a week is one stretch. */
export function trackLaps(item: LifeItem, today: string): Lap[] {
  const { count } = item.target!;
  const each = count <= 7 ? count : 1;
  const weeks = item.history.length;
  const first = weeks - 1 - daysBetween(weekStart(item.since), weekStart(today)) / 7;
  const [wide, thin] = [7, count > 4 ? 2 : 3];
  const length = (trackLength() - weeks * (wide + (each - 1) * thin)) / (weeks * each);
  const laps: Lap[] = [];
  let from = wide / 2;
  item.history.forEach((done, week) => {
    for (let i = 0; i < each; i++) {
      laps.push({
        from,
        length,
        full: Math.min(1, each === 1 ? done / count : Math.max(0, done - i)),
        thisWeek: week === weeks - 1,
        before: week < first && done === 0,
      });
      from += length + (i === each - 1 ? wide : thin);
    }
  });
  return laps;
}

/** What the track shows: how often, out of how often since the goal was set. */
export function trackCount(item: LifeItem, today: string): { done: number; of: number; weeks: number; extra: number } {
  const { count } = item.target!;
  const since = daysBetween(weekStart(item.since), weekStart(today)) / 7 + 1;
  // Something counted before the goal was set makes its week part of it.
  const oldest = item.history.length - item.history.findIndex((done) => done > 0);
  const weeks = Math.min(item.history.length, Math.max(1, since, oldest <= item.history.length ? oldest : 1));
  const total = item.history.reduce((sum, n) => sum + n, 0);
  const done = item.history.reduce((sum, n) => sum + Math.min(n, count), 0);
  return { done, of: weeks * count, weeks, extra: total - done };
}

// ---- The shelf

export const SHELF = { width: 352, height: 112 };

export interface Book {
  row: number;
  /** The lower left corner. */
  x: number;
  width: number;
  height: number;
  cover: number;
  /** Degrees to the left. Only the newest one leans. */
  lean: number;
  done: boolean;
}

/** Books stand from left to right. The newest leans on the one before it, and those to come are gaps. */
export function shelfBooks(item: LifeItem): Book[] {
  const roll = seeded(item.id);
  const books: Book[] = [];
  let [row, x] = [0, 4];
  const count = Math.max(item.target!.count, Math.min(item.progress, MOST_BOOKS));
  let cover = -1;
  for (let i = 0; i < count; i++) {
    const width = Math.round(17 + roll() ** 1.6 * 16);
    const height = Math.round(80 + roll() * 22);
    // Never two of the same color side by side.
    cover = (cover + 1 + Math.floor(roll() * 4)) % 5;
    const done = i < item.progress;
    const before = books.at(-1);
    const leans = done && i === item.progress - 1 && !!before;
    if (x + width + (leans ? 24 : 0) > SHELF.width - 4) [row, x] = [row + 1, 4];
    let lean = 0;
    if (leans && x > 4) {
      const room = 15;
      x += room;
      lean = leanOn(room + 1.5, height, before!.height);
    }
    books.push({ row, x, width, height, cover, lean, done });
    x += width + (lean ? 9 : 1.5);
  }
  return books;
}

/** How far a book tips before it touches the one beside it, in degrees. */
export function leanOn(room: number, height: number, beside: number): number {
  const top = Math.asin(Math.min(1, room / height));
  // Taller than its neighbor, it rests on that one's upper corner instead.
  const angle = height * Math.cos(top) <= beside ? top : Math.atan(room / beside);
  return (angle * 180) / Math.PI;
}

// ---- The stones

export const CAIRN = { width: 352, height: 190 };

export interface Stone {
  x: number;
  /** Its middle, up from the ground. */
  up: number;
  width: number;
  height: number;
  turn: number;
  tone: number;
  path: string;
  /** A pale line across some of them. */
  vein: string | null;
  /** From 0, still to come, to 1, set down. Between them when a stone stands for several times. */
  full: number;
}

/** Piles of up to five stones, each smaller than the one below it. `each` is how much one stone stands for. */
export function cairnStones(item: LifeItem): { stones: Stone[]; each: number } {
  const { count } = item.target!;
  const each = Math.ceil(count / MOST_STONES);
  const total = Math.ceil(count / each);
  const piles = Math.ceil(total / 5);
  const roll = seeded(item.id);
  const wide = Math.min(150, CAIRN.width / piles);
  const stones: Stone[] = [];
  let tone = -1;
  for (let pile = 0; pile < piles; pile++) {
    const size = Math.floor(total / piles) + (pile < total % piles ? 1 : 0);
    const middle = CAIRN.width / 2 + (pile - (piles - 1) / 2) * wide;
    let up = 0;
    for (let i = 0; i < size; i++) {
      const width = wide * (0.9 - i * 0.135) * (0.94 + roll() * 0.1);
      const height = Math.min(33 - i * 2, width * 0.62) * (0.9 + roll() * 0.18);
      stones.push({
        x: middle + (roll() - 0.5) * wide * 0.08,
        up: up + height / 2,
        width,
        height,
        turn: (roll() - 0.5) * 5,
        tone: (tone = (tone + 1 + Math.floor(roll() * 3)) % 4),
        path: pebble(width, height, roll),
        vein: roll() < 0.7 ? vein(width, height, roll) : null,
        full: Math.max(0, Math.min(1, item.progress / each - stones.length)),
      });
      up += height - 1;
    }
  }
  return { stones, each };
}

/** A round stone with a flat bottom, a little different every time. */
function pebble(width: number, height: number, roll: () => number): string {
  const [w, h] = [width / 2, height / 2];
  const [a, b, c] = [roll() * 0.14, roll() * 0.14, (roll() - 0.5) * 0.3];
  const at = (x: number, y: number) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`;
  return `M${at(-1, 0.15)}C${at(-1, -0.55 - a)} ${at(-0.62 + c, -1)} ${at(c, -1)}C${at(0.6 + c, -1)} ${at(1, -0.6 - b)} ${at(1, 0.1)}C${at(1, 0.75)} ${at(0.7, 1)} ${at(0.35, 1)}L${at(-0.4, 1)}C${at(-0.75, 1)} ${at(-1, 0.75)} ${at(-1, 0.15)}Z`;
}

/** Goes around the stone, from one side to the other. */
function vein(width: number, height: number, roll: () => number): string {
  const x = (width * 0.485).toFixed(1);
  const [left, right] = [roll(), roll()].map((n) => ((n * 0.2 - 0.04) * height).toFixed(1));
  return `M-${x} ${left}Q${((roll() - 0.5) * width * 0.5).toFixed(1)} ${(height * (0.2 + roll() * 0.18)).toFixed(1)} ${x} ${right}`;
}

// ---- The words above them

const THINGS: [RegExp, string, string][] = [
  [/\b(run|jog)/i, 'run', 'runs'],
  [/\bwalk/i, 'walk', 'walks'],
  [/\bswim/i, 'swim', 'swims'],
  [/\bread\b|\bbooks?\b/i, 'book', 'books'],
  [/\b(call|phone)\b/i, 'call', 'calls'],
  [/\b(cook|bake)\b/i, 'meal', 'meals'],
];

/** "Eleven runs." and "Nine books." for the first two that have a word of their own. */
export function objectsLine(items: LifeItem[]): Headline {
  const said = items.flatMap((item) => {
    const thing = THINGS.find(([words]) => words.test(item.title));
    const done = item.target!.period === 'week' ? item.history.reduce((sum, n) => sum + n, 0) : item.progress;
    if (!thing || done === 0) return [];
    const text = `${number(done)} ${done === 1 ? thing[1] : thing[2]}.`;
    return [text[0]!.toUpperCase() + text.slice(1)];
  });
  const [first, second] = [...new Set(said)];
  if (first && second) return { lead: first, accent: second };
  return { lead: first ?? 'Things you', accent: first ? 'And room for more.' : 'keep doing.' };
}
