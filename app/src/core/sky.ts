/**
 * The journal as grains of dust: where they rest, and how they travel.
 * Lengths are pixels from the middle of the picture, with y going down and z coming closer.
 */

/** An entry in the picture. They are kept oldest first. */
export interface Speck {
  id: string;
  /** Days since the first entry. */
  day: number;
  words: number;
}

/** A place where an entry, or a part of it, comes to rest as a small moon of grains. */
export interface Spot {
  /** The position of the entry in the list. */
  entry: number;
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface SkyLabel {
  text: string;
  x: number;
  y: number;
  z?: number;
  /** `word`: the user's own. `note`: small print. */
  kind: 'word' | 'note';
  align: 'left' | 'center' | 'right';
  size?: number;
  /** The day from which it is shown. */
  day: number;
  /** For a word: its position in the list of themes. */
  theme?: number;
}

export interface SkyLine {
  /** `thread`: through the entries. `ring`: around a word. `rule`: a line of a scale. `lead`: from a word to its place. */
  kind: 'thread' | 'ring' | 'rule' | 'average' | 'lead' | 'tonight';
  /** x, y, z of every point. */
  points: number[];
  /** The day each point is reached, for a line that grows. */
  days?: number[];
}

export interface Arrangement {
  spots: Spot[];
  labels: SkyLabel[];
  lines: SkyLine[];
}

export interface Size {
  width: number;
  height: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const MOST_GRAINS = 6000;

export const countWords = (text: string): number => text.match(/[\p{L}\p{N}’']+/gu)?.length ?? 0;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export function smoothstep(from: number, to: number, n: number): number {
  const x = clamp((n - from) / (to - from), 0, 1);
  return x * x * (3 - 2 * x);
}
/** A number from 0 to 1 that looks random and is the same every time. */
export function chance(n: number): number {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

/** From -1 to 1, mostly near 0. */
const bell = (n: number) => (chance(n + 0.1) + chance(n + 0.37) + chance(n + 0.71)) / 1.5 - 1;
/** How far moons of this size may stray from their line. */
const band = (r: number) => Math.max(0, 15 - r * 2.5);

/** How many grains each entry gets. More words, more grains. */
export function shareGrains(specks: Speck[], most = MOST_GRAINS): number[] {
  const total = Math.min(most, specks.length * 900);
  const weights = specks.map(({ words }) => Math.max(1, words) ** 0.8);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((weight) => Math.max(4, Math.round((total * weight) / sum)));
}

/** How full the moon of each entry is, from 0.2 to 1, measured against the longer entries. */
export function fullness(specks: Speck[]): number[] {
  const sorted = specks.map(({ words }) => words).sort((a, b) => a - b);
  const long = Math.max(1, sorted[Math.floor((sorted.length - 1) * 0.9)] ?? 1);
  return specks.map(({ words }) => clamp((words / long) ** 1.3, 0.2, 1));
}

/** The size of each moon, so that all of them together cover the same part of the picture. */
export function radii(specks: Speck[], { width, height }: Size, cover = 0.115): number[] {
  const weights = specks.map(({ words }) => Math.max(1, words) ** 0.8);
  const mean = weights.reduce((a, b) => a + b, 0) / Math.max(1, weights.length);
  const usual = Math.sqrt((width * height * cover) / (Math.PI * Math.max(1, specks.length)));
  return weights.map((weight) => Math.min(usual * clamp(weight / mean, 0.4, 2) ** 0.5, 64));
}

/** From the first entry in the middle, out along a spiral to tonight. */
export function alongTime(specks: Speck[], today: number, size: Size, dates: { day: number; text: string }[] = []): Arrangement {
  if (specks.length === 0) return { spots: [], labels: [], lines: [] };
  const n = specks.length;
  const r = radii(specks, size);
  if (n === 1) return { spots: [{ entry: 0, x: 0, y: 0, z: 0, r: r[0]! }], labels: [], lines: [] };

  const biggest = Math.max(...r);
  const wide = size.width / 2 - biggest - 6;
  const high = Math.min(size.height / 2 - biggest - 6, wide * 1.3);
  const turns = clamp(0.36 * Math.sqrt(n), 0.8, 2.6);
  const at = (s: number): [number, number, number] => {
    // Equal steps along the spiral, not equal turns.
    const out = Math.sqrt(0.02 + 0.98 * s);
    const angle = (out - 1) * turns * 2 * Math.PI - 0.8;
    return [Math.cos(angle) * wide * out, Math.sin(angle) * high * out, -150 + 190 * out];
  };
  // Half by date, so that quiet weeks show, and half by order, so that busy days have room.
  const wrote = specks[n - 1]!.day >= today;
  const reach = wrote ? 1 : 1 - Math.min(0.12, 1.1 / n);
  const places = specks.map(({ day }, i) => ((i / (n - 1) + day / Math.max(1, today)) / 2) * reach);
  const dayAt = (s: number) => {
    const next = places.findIndex((place) => place >= s);
    const [s0, d0] = next <= 0 ? (next === 0 ? [0, 0] : [places[n - 1]!, specks[n - 1]!.day]) : [places[next - 1]!, specks[next - 1]!.day];
    const [s1, d1] = next < 0 ? [1, today] : [places[next]!, specks[next]!.day];
    return s1 === s0 ? d1 : d0 + ((d1 - d0) * (s - s0)) / (s1 - s0);
  };
  const placeOf = (day: number) => {
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (dayAt(middle) < day) low = middle;
      else high = middle;
    }
    return high;
  };

  const spots = specks.map((_, entry): Spot => {
    const [x, y, z] = at(places[entry]!);
    // Hundreds of small moons would be a thin line. They become a band.
    const aside = 1 + (bell(entry) * band(r[entry]!)) / (Math.hypot(x, y) + 20);
    return { entry, x: x * aside, y: y * aside, z: z + bell(entry + 0.5) * band(r[entry]!) * 2, r: r[entry]! };
  });
  if (n <= 12) {
    // Large moons keep clear of each other.
    const alone = spots.map((spot) => Math.min(...spots.filter((other) => other !== spot).map((other) => Math.hypot(other.x - spot.x, other.y - spot.y))));
    spots.forEach((spot, i) => (spot.r = Math.max(3, Math.min(spot.r, alone[i]! * 0.47))));
  }
  const end = wrote ? places[n - 1]! : 1;
  const steps = 60 + Math.round(turns * 90);
  const thread: SkyLine = { kind: 'thread', points: [], days: [] };
  for (let i = 0; i <= steps; i++) {
    const s = places[0]! + ((end - places[0]!) * i) / steps;
    thread.points.push(...at(s));
    thread.days!.push(dayAt(s));
  }
  const lines = [thread];
  const widest = Math.max(...spots.map((spot) => spot.r)) + band(biggest) * 0.5;
  const usual = clamp(biggest * 0.8, 6, 14);
  if (!wrote) {
    const [x, y, z] = at(1);
    lines.push({ kind: 'tonight', points: circle(x, y, usual, z), days: [today] });
  }
  /** Names go just inside the spiral, where the space between two turns is. */
  const beside = (s: number, away: number) => {
    const [x, y, z] = at(s);
    const far = Math.hypot(x, y) || 1;
    return { x: x - (x / far) * away * 1.2, y: y - (y / far) * away, z };
  };
  const labels = dates.map(({ day, text }): SkyLabel => {
    return { text, ...beside(placeOf(day), widest + 11), kind: 'note', align: 'center', day };
  });
  if (!wrote) {
    labels.push({ text: 'tonight', ...beside(1, usual + 13), kind: 'note', align: 'center', day: today });
  }
  return { spots, labels, lines };
}

function circle(x: number, y: number, r: number, z = 0): number[] {
  return Array.from({ length: 73 }, (_, i) => {
    const angle = (i / 72) * 2 * Math.PI;
    return [x + Math.sin(angle) * r, y - Math.cos(angle) * r, z];
  }).flat();
}

/** What the picture needs to know about a theme. */
export interface Gathering {
  label: string;
  /** Positions in the list of entries, oldest first. */
  entries: number[];
}

/** Room below the picture for what has no theme, or no rating. */
const REST = 46;

/**
 * Every theme is a ring around its word. The ring is a dial too: it goes once around from the first entry,
 * at the top, to now. An entry with several themes is split over them.
 */
export function aroundThemes(specks: Speck[], themes: Gathering[], today: number, size: Size): Arrangement {
  const r = radii(specks, size);
  const used = new Set(themes.flatMap(({ entries }) => entries));
  const others = specks.map((_, i) => i).filter((i) => !used.has(i));
  if (themes.length === 0) return { spots: loose(others, r, size), labels: [], lines: [] };

  const room = { width: size.width, height: size.height - (others.length > 0 ? REST : 0) };
  const up = (room.height - size.height) / 2;
  const often = new Map<number, number>();
  for (const { entries } of themes) for (const i of entries) often.set(i, (often.get(i) ?? 0) + 1);
  const rings = pack(themes.map(({ entries, label }) => ({ weight: entries.length, least: label.length * 3.1 + 17 })), room);
  const spots: Spot[] = [];
  const labels: SkyLabel[] = [];
  const lines: SkyLine[] = [];
  themes.forEach(({ label, entries }, k) => {
    const ring = rings[k]!;
    const depth = (chance(k + 3) - 0.5) * 90;
    const sizes = entries.map((i) => Math.min(r[i]! / Math.sqrt(often.get(i)!), ring.r * 0.25));
    const across = ring.r - Math.max(...sizes) - 1;
    const turn = 2 * Math.PI;
    const angles = spread(
      entries.map((i) => (specks[i]!.day / Math.max(1, today)) * turn * 0.94 + 0.1),
      sizes.map((one) => (one * 1.7) / across),
      turn,
    );
    entries.forEach((entry, i) => {
      const out = across - (Math.abs(bell(entry + k)) * band(sizes[i]!) * ring.r) / 110;
      spots.push({ entry, x: ring.x + Math.sin(angles[i]!) * out, y: ring.y + up - Math.cos(angles[i]!) * out, z: depth, r: sizes[i]! });
    });
    const day = specks[entries[0]!]!.day;
    const inside = 2 * (across - Math.max(...sizes) - 3);
    labels.push({ text: label, theme: k, x: ring.x, y: ring.y + up, z: depth, kind: 'word', align: 'center', size: clamp(inside / (label.length * 0.52), 12, 23), day });
    lines.push({ kind: 'ring', points: circle(ring.x, ring.y + up, across, depth), days: [day] });
  });
  if (others.length > 0) {
    const row = rowOf(others, r, size.width - 24, size.height / 2 - 14);
    spots.push(...row);
    labels.push({ text: 'everything else', x: 0, y: size.height / 2 - 36, kind: 'note', align: 'center', day: specks[others[0]!]!.day });
  }
  return { spots, labels, lines };
}

/** Moves angles apart until each has its room. They keep their order. */
function spread(wanted: number[], room: number[], turn: number): number[] {
  const needed = room.reduce((a, b) => a + b, 0);
  const tight = Math.min(1, (turn * 0.97) / needed);
  const gap = (i: number) => ((room[i]! + room[i - 1]!) / 2) * tight;
  const angles = [...wanted];
  for (let i = 1; i < angles.length; i++) angles[i] = Math.max(angles[i]!, angles[i - 1]! + gap(i));
  const last = angles.length - 1;
  angles[last] = Math.min(angles[last]!, turn * 0.98);
  for (let i = last - 1; i >= 0; i--) angles[i] = Math.min(angles[i]!, angles[i + 1]! - gap(i + 1));
  return angles;
}

/** Circles that do not touch, larger for more entries, as large as the room allows. */
export function pack(wanted: { weight: number; least: number }[], { width, height }: Size): { x: number; y: number; r: number }[] {
  const most = Math.max(...wanted.map(({ weight }) => weight));
  const shape = wanted.map(({ weight }) => 0.34 + 0.66 * Math.sqrt(weight / most));
  const fit = (scale: number) => {
    const all = wanted.map(({ least }, i) => ({
      r: Math.min(Math.max(least, shape[i]! * scale), width / 2, height / 2),
      x: Math.cos(i * GOLDEN + 2.2) * Math.sqrt((i + 0.35) / wanted.length) * width * 0.42,
      y: Math.sin(i * GOLDEN + 2.2) * Math.sqrt((i + 0.35) / wanted.length) * height * 0.42,
    }));
    let worst = 0;
    for (let turn = 0; turn < 400; turn++) {
      worst = 0;
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const away = Math.hypot(b.x - a.x, b.y - a.y) || 0.01;
          const over = a.r + b.r + 5 - away;
          if (over <= 0) continue;
          worst = Math.max(worst, over);
          const [dx, dy] = [((b.x - a.x) / away) * over * 0.5, ((b.y - a.y) / away) * over * 0.5];
          a.x -= dx;
          a.y -= dy;
          b.x += dx;
          b.y += dy;
        }
      }
      for (const one of all) {
        one.x = clamp(one.x, one.r - width / 2, width / 2 - one.r);
        one.y = clamp(one.y, one.r - height / 2, height / 2 - one.r);
      }
      if (worst < 0.5) break;
    }
    return { all, worst };
  };
  let scale = Math.min(width, height) * 0.48;
  let best = fit(scale);
  while (best.worst >= 0.5 && scale > 12) best = fit((scale *= 0.94));
  return best.all;
}

/** A loose cloud in the middle. */
function loose(entries: number[], r: number[], { width, height }: Size): Spot[] {
  return entries.map((entry, i) => {
    const out = entries.length === 1 ? 0 : Math.sqrt((i + 0.5) / entries.length);
    const angle = i * GOLDEN;
    return {
      entry,
      x: Math.cos(angle) * out * (width / 2 - 34),
      y: Math.sin(angle) * out * (height / 2 - 34),
      z: (chance(entry) - 0.5) * 160,
      r: r[entry]!,
    };
  });
}

/** Side by side, or closer when there are many. */
function rowOf(entries: number[], r: number[], width: number, y: number, x = 0, largest = clamp(60 / entries.length, 7, 12)): Spot[] {
  const sizes = entries.map((i) => Math.min(r[i]! * 0.6, largest));
  const needed = sizes.reduce((sum, one) => sum + one * 2 + 4, 0);
  const tight = Math.min(1, width / Math.max(1, needed));
  let left = x - (needed * tight) / 2;
  return entries.map((entry, i) => {
    const step = (sizes[i]! * 2 + 4) * tight;
    left += step;
    return { entry, x: left - step / 2, y: y + bell(entry) * band(sizes[i]!) * 0.5, z: 0, r: sizes[i]! };
  });
}

/** A theme needs this many rated days before its place on a scale is shown. */
export const FEWEST_DAYS = 5;
/** With fewer rated days than this, an average says more than is known. */
export const FEWEST_RATED = 7;

export interface Scale {
  low: string;
  high: string;
  /** What was rated on the day of each entry. */
  values: (number | null)[];
  /** The average of all rated days, also those without an entry. */
  average: number | null;
}

/** Entries from 0 at the bottom to 10 at the top, by the rating of their day. The words sit at their averages. */
export function alongScale(specks: Speck[], { low, high, values, average }: Scale, themes: Gathering[], size: Size, today: number): Arrangement {
  const r = radii(specks, size, 0.13);
  const without = specks.map((_, i) => i).filter((i) => values[i] == null);
  const words = themes
    .map(({ label, entries }, theme) => {
      const days = new Map(entries.filter((i) => values[i] != null).map((i) => [specks[i]!.day, values[i]!]));
      return { label, theme, days: days.size, mean: [...days.values()].reduce((a, b) => a + b, 0) / days.size };
    })
    .filter(({ days }) => days >= FEWEST_DAYS);

  const top = -size.height / 2 + 26;
  const bottom = size.height / 2 - 24 - (without.length > 0 ? REST - 6 : 0);
  const heightOf = (value: number) => bottom + ((top - bottom) * value) / 10;
  const step = (bottom - top) / 10;
  const left = -size.width / 2 + 24;
  const right = size.width / 2 - (words.length > 0 ? 96 : 8);
  const middle = (left + right) / 2;

  const spots: Spot[] = [];
  for (let value = 0; value <= 10; value++) {
    const here = specks.map((_, i) => i).filter((i) => values[i] === value);
    for (const spot of rowOf(here, r.map((one) => one / 0.6), right - left - 20, heightOf(value), middle, step * 0.62)) {
      const swing = here.length > 1 ? step * 0.34 : 0;
      spots.push({ ...spot, y: spot.y + (chance(spot.entry + 9) - 0.5) * swing, z: (chance(spot.entry) - 0.5) * 110 });
    }
  }

  const note = (text: string, x: number, y: number, align: SkyLabel['align'], day = 0): SkyLabel => ({ text, x, y, kind: 'note', align, day });
  const labels = [
    note('10', left - 24, top, 'left'),
    note('5', left - 24, heightOf(5), 'left'),
    note('0', left - 24, bottom, 'left'),
    note(high, left, top - 15, 'left'),
    note(low, left, bottom + 15, 'left'),
  ];
  const rule = (y: number, kind: SkyLine['kind'] = 'rule'): SkyLine => ({ kind, points: [left, y, 0, right, y, 0] });
  const lines = [rule(top), rule(heightOf(5)), rule(bottom)];
  if (average !== null) {
    lines.push(rule(heightOf(average), 'average'));
  }

  // The words keep their order, and make room for each other.
  words.sort((a, b) => b.mean - a.mean);
  const gap = Math.min(21, (bottom - top + 20) / Math.max(1, words.length));
  const places = words.map(({ mean }) => heightOf(mean));
  if (words.length > 0) {
    // What the words at the side stand for. The first one makes room.
    labels.push(note('average on', right + 21, top - 17, 'left', today), note('days with', right + 21, top - 4, 'left', today));
    places[0] = Math.max(places[0]!, top + 13);
  }
  for (let i = 1; i < places.length; i++) places[i] = Math.max(places[i]!, places[i - 1]! + gap);
  const last = places.length - 1;
  if (last >= 0) places[last] = Math.min(places[last]!, bottom + 8);
  for (let i = last - 1; i >= 0; i--) places[i] = Math.min(places[i]!, places[i + 1]! - gap);
  words.forEach(({ label, theme, mean }, i) => {
    labels.push({ text: label, theme, x: right + 21, y: places[i]!, kind: 'word', align: 'left', size: clamp(76 / (label.length * 0.52), 11, 17), day: today });
    lines.push({ kind: 'lead', points: [right - 4, heightOf(mean), 0, right + 4, heightOf(mean), 0, right + 16, places[i]!, 0], days: [today] });
  });
  if (without.length > 0) {
    const y = size.height / 2 - 12;
    labels.push(note('not rated', left, y, 'left', specks[without[0]!]!.day));
    spots.push(...rowOf(without, r, right - left - 84, y, middle + 42));
  }
  return { spots, labels, lines };
}

/** Every grain of a moon: evenly over its face, like the seeds of a sunflower, with a little loose dust around it. */
export function moonGrain(i: number, of: number, seed: number): { x: number; y: number; z: number; dust: boolean } {
  const dust = of > 12 && chance(seed + i * 1.31) < 0.09;
  const angle = i * GOLDEN + seed;
  const out = dust ? 1.05 + chance(seed + i) * 0.75 : Math.sqrt((i + 0.5) / of) * (0.97 + 0.06 * chance(i + seed * 3));
  return {
    x: Math.cos(angle) * out,
    y: Math.sin(angle) * out,
    z: dust ? (chance(i + 5) - 0.5) * 1.6 : Math.sqrt(Math.max(0, 1 - out * out)),
    dust,
  };
}

/** How lit a point of a moon is, from 0 to 1. `full` 1 is a full moon, close to 0 a thin crescent on the right. */
export function moonlight({ x, y, z }: { x: number; y: number; z: number }, full: number): number {
  const angle = Math.acos(2 * full - 1);
  return smoothstep(-0.12, 0.22, x * Math.sin(angle) - y * 0.12 + z * Math.cos(angle));
}

/** How long the drift from one arrangement to the next takes for a grain, in seconds. */
export const DRIFT = 2.1;

/** All grains. Three numbers per grain for `at`, `speed` and `goal`, and four (with how visible it is) for the colors. */
export interface Grains {
  count: number;
  at: Float32Array;
  speed: Float32Array;
  goal: Float32Array;
  color: Float32Array;
  colorGoal: Float32Array;
  /** When each one lets go, in seconds. */
  leaves: Float32Array;
}

export const makeGrains = (count: number): Grains => ({
  count,
  at: new Float32Array(count * 3),
  speed: new Float32Array(count * 3),
  goal: new Float32Array(count * 3),
  color: new Float32Array(count * 4),
  colorGoal: new Float32Array(count * 4),
  leaves: new Float32Array(count).fill(-10),
});

/** Everything at rest, at once. */
export function settle({ at, speed, goal, color, colorGoal, leaves }: Grains): void {
  at.set(goal);
  color.set(colorGoal);
  speed.fill(0);
  leaves.fill(-10);
}

/**
 * Moves everything by `dt` seconds, and says whether anything still moves.
 * A grain lets go, is carried by a swirling current without sources or sinks, as ink in water,
 * and is then caught by its new place. The hold comes slowly, so that it arrives softly.
 */
export function drift({ count, at, speed, goal, color, colorGoal, leaves }: Grains, now: number, dt: number, strength = 1): boolean {
  let moving = false;
  const fade = 1 - Math.exp(-dt * 4);
  for (let i = 0; i < count; i++) {
    const c = i * 4;
    for (let k = c; k < c + 4; k++) {
      const off = colorGoal[k]! - color[k]!;
      if (Math.abs(off) < 0.004) color[k] = colorGoal[k]!;
      else {
        color[k] = color[k]! + off * fade;
        moving = true;
      }
    }
    const age = (now - leaves[i]!) / DRIFT;
    if (age < 0) {
      moving = true;
      continue;
    }
    const a = i * 3;
    const b = a + 1;
    const d = a + 2;
    const x = at[a]!;
    const y = at[b]!;
    const z = at[d]!;
    let [vx, vy, vz] = [speed[a]!, speed[b]!, speed[d]!];
    const [ox, oy, oz] = [goal[a]! - x, goal[b]! - y, goal[d]! - z];
    if (age >= 1 && Math.abs(ox) + Math.abs(oy) + Math.abs(oz) < 0.3 && Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 3) {
      at[a] = goal[a]!;
      at[b] = goal[b]!;
      at[d] = goal[d]!;
      speed[a] = speed[b] = speed[d] = 0;
      continue;
    }
    moving = true;
    let hold = 1;
    if (age < 1) {
      hold = smoothstep(0.12, 1, age);
      const free = 1 - hold;
      const push = 185 * strength * Math.min(1, age * 7);
      const pull = Math.min(1, dt * 5.5) * free;
      // Two sizes of swirl. Each is a flow that never piles up.
      const t = now * 0.35;
      const [p, q, s] = [x * 0.016 + t, y * 0.016 - t, z * 0.016 + t * 0.6];
      const [p2, q2, s2] = [y * 0.041 + 1.7, z * 0.041 + t, x * 0.041 - t];
      vx += ((Math.sin(s) + Math.cos(q) + 0.55 * (Math.sin(q2) + Math.cos(p2))) * push - vx) * pull;
      vy += ((Math.sin(p) + Math.cos(s) + 0.55 * (Math.sin(s2) + Math.cos(q2))) * push - vy) * pull;
      vz += ((Math.sin(q) + Math.cos(p) + 0.55 * (Math.sin(p2) + Math.cos(s2))) * push * 0.7 - vz) * pull;
    }
    const spring = 46 * hold * hold * hold;
    const slow = 1 / (1 + 2 * Math.sqrt(spring) * dt);
    vx = (vx + ox * spring * dt) * slow;
    vy = (vy + oy * spring * dt) * slow;
    vz = (vz + oz * spring * dt) * slow;
    speed[a] = vx;
    speed[b] = vy;
    speed[d] = vz;
    at[a] = x + vx * dt;
    at[b] = y + vy * dt;
    at[d] = z + vz * dt;
  }
  return moving;
}

/** A finger moves through the dust. */
export function stir({ count, at, speed }: Grains, x: number, y: number, dx: number, dy: number, reach = 62): void {
  for (let a = 0; a < count * 3; a += 3) {
    const near = 1 - ((at[a]! - x) ** 2 + (at[a + 1]! - y) ** 2) / (reach * reach);
    if (near <= 0) continue;
    const force = near * near * (0.6 + 0.8 * chance(a));
    speed[a] = speed[a]! + dx * force;
    speed[a + 1] = speed[a + 1]! + dy * force;
    speed[a + 2] = speed[a + 2]! + (Math.abs(dx) + Math.abs(dy)) * force * 0.5;
  }
}

/** Where the viewer stands. */
export interface Camera {
  yaw: number;
  pitch: number;
  /** Moves the picture up, to keep the chosen entry above its slip. */
  lift: number;
}
export const DISTANCE = 760;

/** The same as in the shader of ui/skyPainter.ts. */
export function project(x: number, y: number, z: number, { yaw, pitch, lift }: Camera): { x: number; y: number; scale: number } {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const x1 = x * cy + z * sy;
  const z1 = z * cy - x * sy;
  const y1 = y * cp - z1 * sp;
  const z2 = z1 * cp + y * sp;
  const scale = DISTANCE / (DISTANCE - z2);
  return { x: x1 * scale, y: y1 * scale - lift, scale };
}

/** The entry under a finger, or null. */
export function entryAt(spots: Spot[], camera: Camera, x: number, y: number, shown: (entry: number) => boolean, reach = 26): number | null {
  let best: number | null = null;
  let least = reach;
  for (const spot of spots) {
    if (!shown(spot.entry)) continue;
    const at = project(spot.x, spot.y, spot.z, camera);
    const away = Math.max(0, Math.hypot(at.x - x, at.y - y) - spot.r * at.scale);
    if (away < least) [best, least] = [spot.entry, away];
  }
  return best;
}
