import { smoothstep } from './sky.ts';

/** Ratings as a landscape: days go to the right, every measure is a ridge, and a rating is a height. */

/** A stretch of a ridge without a gap. `bridged`: a missed day or two, so the line is only a guess. */
export interface Stretch {
  points: { day: number; value: number }[];
  bridged: boolean;
}

/** More days than this without a rating leave a gap. */
export const MOST_MISSED = 2;

/** A smooth line that passes through every rated day, and never above or below its neighbours. */
export function ridge(byDay: Map<number, number>, steps = 6): Stretch[] {
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const value = (i: number) => byDay.get(days[i]!)!;
  const joined = (i: number) => i >= 0 && i < days.length - 1 && days[i + 1]! - days[i]! <= MOST_MISSED + 1;
  const slope = (i: number) => (value(i + 1) - value(i)) / (days[i + 1]! - days[i]!);
  /** How steep the line is at a day. Flat at a top, a bottom or an end, so that it never overshoots. */
  const lean = (i: number) => {
    if (!joined(i - 1) || !joined(i)) return 0;
    const [before, after] = [slope(i - 1), slope(i)];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const stretches: Stretch[] = [];
  days.forEach((day, i) => {
    if (!joined(i)) {
      // A day on its own is a small peak.
      if (!joined(i - 1)) stretches.push({ bridged: false, points: [-0.3, 0, 0.3].map((off) => ({ day: day + off, value: value(i) })) });
      return;
    }
    const wide = days[i + 1]! - day;
    const bridged = wide > 1;
    const last = stretches.at(-1);
    const goesOn = joined(i - 1) && last?.bridged === bridged;
    const stretch = goesOn ? last! : { bridged, points: [{ day, value: value(i) }] };
    if (!goesOn) stretches.push(stretch);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const [t2, t3] = [t * t, t * t * t];
      stretch.points.push({
        day: day + wide * t,
        value: (2 * t3 - 3 * t2 + 1) * value(i) + (t3 - 2 * t2 + t) * wide * lean(i) + (3 * t2 - 2 * t3) * value(i + 1) + (t3 - t2) * wide * lean(i + 1),
      });
    }
  });
  return stretches;
}

/** How it is turned, in radians. Without any turn it is a plain graph, with the measures below each other. */
export interface View {
  yaw: number;
  pitch: number;
}
export const MOST_YAW = 1;
export const MOST_PITCH = 1.05;
export const VIEWS = {
  front: { yaw: 0, pitch: 0 },
  side: { yaw: -0.6, pitch: 0.56 },
  above: { yaw: -0.14, pitch: 1.02 },
} as const satisfies Record<string, View>;

export const limit = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** From 0, a plain graph, to 1, a landscape. */
export const depthOf = ({ yaw, pitch }: View): number => smoothstep(0.02, 0.4, Math.abs(yaw) + Math.abs(pitch));

/** Where a ridge lies, from 0 at the back. The strip in front of the last one, to 1, is the shore, for the entries. */
export const SHORE = 0.86;
export const depthOfRidge = (i: number, count: number): number => (count === 1 ? SHORE / 2 : (i / (count - 1)) * SHORE);

export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Gives the place on the screen for a part of the days (0 to 1), a height (0 to 10) and a part of the depth
 * (0 at the back to 1 at the front). It always just fits the frame.
 */
export function camera(view: View, frame: Frame, ridges: number): (along: number, height: number, depth: number) => { x: number; y: number; scale: number } {
  const deep = depthOf(view);
  const [cy, sy, cp, sp] = [Math.cos(view.yaw), Math.sin(view.yaw), Math.cos(view.pitch), Math.sin(view.pitch)];
  const plain = frame.height / frame.width;
  const lane = plain / Math.max(1, ridges);
  const size = { x: 1, y: lane * 0.8 + (0.36 - lane * 0.8) * deep, z: 0.95 * deep };
  /** In the plain graph, every ridge has a lane of its own. */
  const up = (depth: number) => (ridges < 2 ? 0 : (1 - Math.min(1, depth / SHORE)) * (plain - lane) * (1 - deep));
  const turn = (along: number, height: number, depth: number) => {
    const x = (along - 0.5) * size.x;
    const z = (depth - 0.5) * size.z;
    const y = (height / 10) * size.y + up(depth);
    const across = x * cy + z * sy;
    const near = z * cy - x * sy;
    const scale = 1 / (1 - (near * cp + y * sp) * 0.28 * deep);
    return { x: across * scale, y: (near * sp - y * cp) * scale, scale };
  };
  const corners = [0, 1].flatMap((a) => [0, 10].flatMap((h) => [0, 1].map((d) => turn(a, h, d))));
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = Math.min(frame.width / (x1 - x0), frame.height / (y1 - y0));
  const left = frame.left + (frame.width - (x1 - x0) * zoom) / 2 - x0 * zoom;
  const top = frame.top + (frame.height - (y1 - y0) * zoom) / 2 - y0 * zoom;
  return (along, height, depth) => {
    const at = turn(along, height, depth);
    return { x: left + at.x * zoom, y: top + at.y * zoom, scale: at.scale };
  };
}

/** Moves names apart, up and down, so that all can be read. They keep their order. */
export function makeRoom(wanted: number[], gap: number, low: number, high: number): number[] {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a]! - wanted[b]!);
  const placed = [...wanted];
  let last = low - gap;
  for (const i of order) last = placed[i] = Math.max(placed[i]!, last + gap);
  let next = high + gap;
  for (const i of order.reverse()) next = placed[i] = Math.min(placed[i]!, next - gap);
  return placed;
}
