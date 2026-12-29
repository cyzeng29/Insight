import { chance as roll } from './grains.ts';

/** The liquid in the glass of a resolution: springs, bubbles and drops. No drawing here. Lengths are in CSS pixels. */

/** How a liquid behaves. */
export interface Nature {
  /** How fast it comes to its level, and how soon it stops going past it. */
  spring: number;
  damping: number;
  /** How long it goes on swaying, from 0 to 1. */
  sway: number;
  /** How many bubbles rise for each one that is added, and how large they are. */
  bubbles: number;
  size: number;
}

/** One for each of the six colors: water, honey, soda, oil, syrup and tea. */
export const NATURES: Nature[] = [
  { spring: 120, damping: 9, sway: 1, bubbles: 6, size: 3.4 },
  { spring: 55, damping: 11, sway: 0.35, bubbles: 3, size: 5.2 },
  { spring: 130, damping: 10, sway: 0.85, bubbles: 14, size: 1.9 },
  { spring: 80, damping: 9.5, sway: 0.6, bubbles: 4, size: 4.4 },
  { spring: 70, damping: 10, sway: 0.5, bubbles: 8, size: 2.6 },
  { spring: 110, damping: 9, sway: 0.9, bubbles: 5, size: 3.6 },
];

/** A part of the glass with its own liquid. */
export interface Chamber {
  /** How full it is and is to be, from 0 to 1. */
  at: number;
  goal: number;
  speed: number;
  /** How steep the surface is: up to the right is more than 0. */
  lean: number;
  leaning: number;
  /** Ripples on the surface, from 1 to 0. */
  stir: number;
}
/** A bubble in the liquid, or a drop above it. `x` is 0 in the middle, and `up` is from the bottom of its chamber. */
export interface Ball {
  chamber: number;
  x: number;
  up: number;
  r: number;
  vx: number;
  rise: number;
  /** Seconds that are left. */
  life: number;
  age: number;
}
export interface Liquid {
  nature: Nature;
  chambers: Chamber[];
  bubbles: Ball[];
  drops: Ball[];
  time: number;
  /** Where the row of made-up chances is. It is the same every time. */
  count: number;
}
/** The inside of one chamber: how high it is, and half its width. */
export interface Inside {
  height: number;
  radius: number;
}

const chance = (n: number) => roll(n * 1.37 + 3);
export const MOST_BUBBLES = 14;
export const MOST_DROPS = 5;
/** How long one picture may count, in seconds. */
const LONGEST = 1 / 30;
const STEP = 1 / 120;
const STEEPEST = 0.6;
const WEIGHT = 620;

/** How full each chamber is with `value` of `count`. */
export const fills = (value: number, count: number, parts: number): number[] =>
  Array.from({ length: parts }, (_, i) => Math.max(0, Math.min(1, parts === 1 ? value / count : value - i)));

export const makeLiquid = (levels: number[], nature: Nature): Liquid => ({
  nature,
  chambers: levels.map((at) => ({ at, goal: at, speed: 0, lean: 0, leaning: 0, stir: 0 })),
  bubbles: [],
  drops: [],
  time: 0,
  count: 0,
});

/** New levels. `held` is a hand that moves the surface itself, which is followed closely. */
export function pour(liquid: Liquid, levels: number[], inside: Inside, held = false): void {
  levels.forEach((goal, i) => {
    const one = liquid.chambers[i]!;
    const change = goal - one.goal;
    if (change === 0) return;
    one.goal = goal;
    one.stir = Math.min(1, one.stir + (held ? 0.1 : 0.9));
    if (held) return;
    if (change > 0) {
      fizz(liquid, i, inside, liquid.nature.bubbles);
      fall(liquid, i, inside);
    } else leap(liquid, i, inside, 3);
  });
}

/** Something touched the glass: the surface tips by `push` and ripples. */
export function nudge(liquid: Liquid, push: number, stir: number): void {
  for (const one of liquid.chambers) {
    one.leaning += push * (0.5 + liquid.nature.sway * 0.5);
    one.stir = Math.min(1, one.stir + stir);
  }
}

/** Lets bubbles go from the bottom. */
export function fizz(liquid: Liquid, chamber: number, inside: Inside, many: number): void {
  const surface = liquid.chambers[chamber]!.goal * inside.height;
  for (let i = 0; i < many && liquid.bubbles.length < MOST_BUBBLES && surface > 10; i++) {
    const seed = (liquid.count += 7);
    const r = Math.min(liquid.nature.size * (0.55 + chance(seed + 1) * 0.8), inside.height / 5);
    liquid.bubbles.push({
      chamber,
      x: (chance(seed + 2) - 0.5) * inside.radius * 1.25,
      up: r + 3 + chance(seed + 3) * Math.min(24, surface * 0.4),
      r,
      vx: 0,
      rise: 6,
      life: 4,
      age: -chance(seed + 5) * 0.55,
    });
  }
}

/** One drop falls in from above. */
function fall(liquid: Liquid, chamber: number, inside: Inside): void {
  const room = (1 - liquid.chambers[chamber]!.at) * inside.height;
  if (room < 18 || liquid.drops.length >= MOST_DROPS) return;
  const r = Math.min(5.5, inside.radius * 0.16);
  liquid.drops.push({ chamber, x: (chance((liquid.count += 7)) - 0.5) * inside.radius * 0.5, up: inside.height - r - 2, r, vx: 0, rise: -90, life: 2, age: 0 });
}

/** Drops jump off the surface and are gone. */
function leap(liquid: Liquid, chamber: number, inside: Inside, many: number): void {
  const surface = liquid.chambers[chamber]!.at * inside.height;
  // In a low chamber they jump less high.
  const room = Math.min(70, inside.height - surface + 26);
  for (let i = 0; i < many && liquid.drops.length < MOST_DROPS; i++) {
    const seed = (liquid.count += 7);
    liquid.drops.push({
      chamber,
      x: (i - (many - 1) / 2) * inside.radius * 0.34,
      up: surface,
      r: inside.radius * (0.07 + chance(seed + 2) * 0.07),
      vx: (i - (many - 1) / 2) * 26 + (chance(seed + 3) - 0.5) * 24,
      rise: Math.sqrt(2 * WEIGHT * room) * (0.72 + chance(seed + 4) * 0.28),
      life: 0.5 + chance(seed + 5) * 0.12,
      age: 0,
    });
  }
}

/**
 * Moves it all by `seconds`. `slope` is that of the level surface seen in the glass, which is not 0 while the glass is
 * tipped. False once it stands still.
 */
export function flow(liquid: Liquid, seconds: number, inside: Inside, slope = 0, held = false): boolean {
  let left = Math.min(LONGEST, seconds);
  while (left > 0) {
    move(liquid, Math.min(STEP, left), inside, slope, held);
    left -= STEP;
  }
  const calm = liquid.chambers.every(
    (one) => Math.abs(one.goal - one.at) * inside.height < 0.1 && Math.abs(one.speed) * inside.height < 1 && Math.abs(one.lean - slope) < 0.004 && Math.abs(one.leaning) < 0.02 && one.stir < 0.02,
  );
  if (!calm || liquid.bubbles.length > 0 || liquid.drops.length > 0) return true;
  settle(liquid, slope);
  return false;
}

/** Straight to where it ends. */
export function settle(liquid: Liquid, slope = 0): void {
  for (const one of liquid.chambers) Object.assign(one, { at: one.goal, speed: 0, lean: slope, leaning: 0, stir: 0 });
  liquid.bubbles = [];
  liquid.drops = [];
}

function move(liquid: Liquid, dt: number, inside: Inside, slope: number, held: boolean): void {
  const { nature } = liquid;
  liquid.time += dt;
  for (const one of liquid.chambers) {
    const [spring, damping] = held ? [900, 52] : [nature.spring, nature.damping];
    one.speed += ((one.goal - one.at) * spring - one.speed * damping) * dt;
    one.at += one.speed * dt;
    const past = Math.max(0, Math.min(1, one.at));
    if (past !== one.at) [one.at, one.speed] = [past, one.speed * -0.2];
    one.leaning += ((slope - one.lean) * 170 - one.leaning * (8.5 - nature.sway * 6)) * dt;
    one.lean += one.leaning * dt;
    if (Math.abs(one.lean) > STEEPEST) [one.lean, one.leaning] = [Math.sign(one.lean) * STEEPEST, one.leaning * -0.3];
    one.stir *= Math.exp(-1.8 * dt);
  }
  for (const ball of liquid.bubbles) {
    ball.age += dt;
    if (ball.age < 0) continue;
    const one = liquid.chambers[ball.chamber]!;
    // Large ones are faster, and all of them wobble on the way.
    ball.rise += ((26 + ball.r * 13) * (0.6 + nature.sway * 0.7) - ball.rise) * 5 * dt;
    ball.up += ball.rise * dt;
    ball.vx += (one.leaning * 9 - ball.vx * 3) * dt;
    ball.x += (ball.vx + Math.sin(ball.age * 7 + ball.r * 9) * 7) * dt;
    const wall = inside.radius - ball.r - 2;
    ball.x = Math.max(-wall, Math.min(wall, ball.x));
    // It opens at the surface.
    if (ball.up > one.at * inside.height + one.lean * ball.x - ball.r * 0.6) {
      ball.up = one.at * inside.height + one.lean * ball.x - ball.r * 0.6;
      if (ball.life > 0.16) [ball.life, one.stir] = [0.16, Math.min(1, one.stir + 0.05)];
    }
    ball.life -= dt;
  }
  for (const ball of liquid.drops) {
    const one = liquid.chambers[ball.chamber]!;
    ball.age += dt;
    ball.rise -= WEIGHT * dt;
    ball.x += ball.vx * dt;
    ball.up = Math.min(inside.height - ball.r, ball.up + ball.rise * dt);
    ball.life -= dt;
    if (ball.rise < 0 && ball.up < one.at * inside.height - ball.r) {
      ball.life = 0;
      one.stir = 1;
      one.leaning += ball.x > 0 ? -0.5 : 0.5;
    }
  }
  liquid.bubbles = liquid.bubbles.filter((ball) => ball.life > 0);
  liquid.drops = liquid.drops.filter((ball) => ball.life > 0);
}
