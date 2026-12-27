/** A thread that hangs between two pins. Positions are remembered twice, and the difference is the speed (Verlet). */

export interface Point {
  x: number;
  y: number;
}

export interface Rope {
  x: Float64Array;
  y: Float64Array;
  /** One step ago. */
  px: Float64Array;
  py: Float64Array;
  length: number;
  /** Which way it bends, and how much: usually from -1 to 1. A thread that was wound up never hangs quite straight. */
  bend: number;
}

const JOINTS = 14;
/** One step, in seconds. Always the same, so that it moves alike on every screen. */
export const STEP = 1 / 120;
const GRAVITY = 900;
const BEND = 560;
/** What is left of the speed after a step. */
const KEEP = 0.972;
const ROUNDS = 12;

/** Straight at first, so that it falls into place. */
export function makeRope(a: Point, b: Point, length: number, bend: number): Rope {
  const line = (from: number, to: number) => Float64Array.from({ length: JOINTS }, (_, i) => from + ((to - from) * i) / (JOINTS - 1));
  const [x, y] = [line(a.x, b.x), line(a.y, b.y)];
  return { x, y, px: x.slice(), py: y.slice(), length, bend };
}

/** Moves it by one step, with its ends held at a and b. */
export function stepRope(rope: Rope, a: Point, b: Point): void {
  const { x, y, px, py } = rope;
  const last = JOINTS - 1;
  for (let i = 1; i < last; i++) {
    const vx = (x[i]! - px[i]!) * KEEP;
    const vy = (y[i]! - py[i]!) * KEEP;
    px[i] = x[i]!;
    py[i] = y[i]!;
    x[i]! += vx + rope.bend * BEND * STEP * STEP;
    y[i]! += vy + GRAVITY * STEP * STEP;
  }
  const part = rope.length / last;
  for (let round = 0; round < ROUNDS; round++) {
    x[0] = a.x;
    y[0] = a.y;
    x[last] = b.x;
    y[last] = b.y;
    for (let i = 0; i < last; i++) {
      const dx = x[i + 1]! - x[i]!;
      const dy = y[i + 1]! - y[i]!;
      const far = Math.hypot(dx, dy) || 1e-6;
      const [mine, next] = [i === 0 ? 0 : 1, i + 1 === last ? 0 : 1];
      const pull = (far - part) / far / (mine + next);
      x[i]! += dx * pull * mine;
      y[i]! += dy * pull * mine;
      x[i + 1]! -= dx * pull * next;
      y[i + 1]! -= dy * pull * next;
    }
  }
  x[0] = px[0] = a.x;
  y[0] = py[0] = a.y;
  x[last] = px[last] = b.x;
  y[last] = py[last] = b.y;
}

/** Lets it hang until it is still. */
export function settleRope(rope: Rope, a: Point, b: Point): void {
  for (let i = 0; i < 420; i++) stepRope(rope, a, b);
}

/** Pushes it, as a page does that moves under it. */
export function pushRope(rope: Rope, dx: number, dy: number): void {
  for (let i = 1; i < JOINTS - 1; i++) {
    // The middle is the loosest.
    const loose = Math.sin((Math.PI * i) / (JOINTS - 1));
    rope.px[i]! -= dx * loose;
    rope.py[i]! -= dy * loose;
  }
}

/** The furthest any part moved in the last step. */
export function speedOf({ x, y, px, py }: Rope): number {
  let most = 0;
  for (let i = 1; i < JOINTS - 1; i++) most = Math.max(most, Math.abs(x[i]! - px[i]!), Math.abs(y[i]! - py[i]!));
  return most;
}

/** A soft line through all of it, for the `d` of a path. */
export function pathOf({ x, y }: Rope): string {
  const at = (n: number) => n.toFixed(1);
  let d = `M${at(x[0]!)} ${at(y[0]!)}`;
  for (let i = 1; i < JOINTS - 1; i++) {
    const end = i === JOINTS - 2;
    const [toX, toY] = end ? [x[i + 1]!, y[i + 1]!] : [(x[i]! + x[i + 1]!) / 2, (y[i]! + y[i + 1]!) / 2];
    d += `Q${at(x[i]!)} ${at(y[i]!)} ${at(toX)} ${at(toY)}`;
  }
  return d;
}

/** Something on a spring that wants to be at `rest`. */
export interface Spring {
  at: number;
  speed: number;
}

export function stepSpring(spring: Spring, rest: number, stiff: number, damp: number): void {
  spring.speed += ((rest - spring.at) * stiff - spring.speed * damp) * STEP;
  spring.at += spring.speed * STEP;
}
