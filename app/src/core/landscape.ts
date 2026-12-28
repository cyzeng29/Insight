import { smoothstep } from './grains.ts';

/** Ratings as a landscape: days go to the right, every measure is a ridge, and its height is the average around each day. */

/** A part of a ridge without a gap. */
export interface Ridge {
  points: { day: number; value: number }[];
}

/** How many days the average reaches to each side. A longer time is seen from farther away, so it gets softer. */
export const softness = (days: number): number => limit(days / 16, 1.2, 6);

/** Soft hills through the ratings: near days count more. Single days jump too much from one to the next to read as land. */
export function land(byDay: Map<number, number>, days: number): Ridge[] {
  const soft = softness(days);
  const step = Math.max(0.25, days / 140);
  const runs: number[][] = [];
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    // A longer time without ratings leaves a gap.
    if (last && day - last.at(-1)! <= Math.max(3, soft)) last.push(day);
    else runs.push([day]);
  }
  return runs.map((run) => {
    const [first, last] = [run[0]!, run.at(-1)!];
    // A day on its own is a narrow post.
    if (first === last) return { points: [-0.4, 0.4].map((off) => ({ day: first + off, value: byDay.get(first)! })) };
    const count = Math.ceil((last - first) / step);
    return {
      points: Array.from({ length: count + 1 }, (_, i) => {
        const day = first + ((last - first) * i) / count;
        let sum = 0;
        let weights = 0;
        for (const one of run) {
          const weight = Math.exp(-(((one - day) / soft) ** 2) / 2);
          sum += weight * byDay.get(one)!;
          weights += weight;
        }
        return { day, value: sum / weights };
      }),
    };
  });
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
  side: { yaw: -0.2, pitch: 0.52 },
  above: { yaw: -0.1, pitch: 1 },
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
  const size = { x: 1, y: lane * 0.8 + (0.6 - lane * 0.8) * deep, z: 1.6 * plain * deep };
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
