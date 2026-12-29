/** Grains of dust that keep a shape, make way for a finger, and flow back. Lengths are pixels, with y going down and z coming closer. */

export function smoothstep(from: number, to: number, n: number): number {
  const x = Math.max(0, Math.min(1, (n - from) / (to - from)));
  return x * x * (3 - 2 * x);
}
/** A number from 0 to 1 that looks random and is the same every time. */
export function chance(n: number): number {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A place on a disc of size 1. All of them together cover it evenly, like the seeds of a sunflower. */
export function onDisc(i: number, of: number, seed = 0): { x: number; y: number } {
  const angle = i * Math.PI * (3 - Math.sqrt(5)) + seed;
  const out = Math.sqrt((i + 0.5) / of);
  return { x: Math.cos(angle) * out, y: Math.sin(angle) * out };
}

/** Three numbers per grain for its place, and four, with how visible it is, for its color. */
export interface Grains {
  count: number;
  at: Float32Array;
  color: Float32Array;
}
export const makeGrains = (count: number): Grains => ({ count, at: new Float32Array(count * 3), color: new Float32Array(count * 4) });

/** From where the picture is seen. */
export interface Camera {
  yaw: number;
  pitch: number;
}
export const DISTANCE = 760;

/** The same as in the shader of ui/grainPainter.ts. */
export function project(x: number, y: number, z: number, { yaw, pitch }: Camera): { x: number; y: number; scale: number } {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const x1 = x * cy + z * sy;
  const z1 = z * cy - x * sy;
  const y1 = y * cp - z1 * sp;
  const z2 = z1 * cp + y * sp;
  const scale = DISTANCE / (DISTANCE - z2);
  return { x: x1 * scale, y: y1 * scale, scale };
}

/** How far each grain is from its own place, and how fast it goes. */
export interface Loose {
  off: Float32Array;
  speed: Float32Array;
}
export const makeLoose = (count: number): Loose => ({ off: new Float32Array(count * 3), speed: new Float32Array(count * 3) });

/** A finger or a mouse above the grains. */
export interface Finger {
  x: number;
  y: number;
  /** How fast it moves, in pixels a second. */
  vx: number;
  vy: number;
  /** From 0 to 1, so that it neither comes nor goes with a jerk. */
  force: number;
}
export const REACH = 62;

/**
 * Moves everything by `dt` seconds, and says whether anything is still on its way. The grains near the finger are pushed
 * aside, carried along and turned a little, and a soft spring brings each one home in its own time.
 */
export function scatter({ at, count }: Grains, { off, speed }: Loose, finger: Finger, camera: Camera, dt: number): boolean {
  let moving = false;
  const [cy, sy, cp, sp] = [Math.cos(camera.yaw), Math.sin(camera.yaw), Math.cos(camera.pitch), Math.sin(camera.pitch)];
  const on = finger.force > 0.01;
  for (let i = 0, a = 0; i < count; i++, a += 3) {
    const [b, c] = [a + 1, a + 2];
    let near = 0;
    let [dx, dy] = [0, 0];
    if (on) {
      const [x, y, z] = [at[a]!, at[b]!, at[c]!];
      const z1 = z * cy - x * sy;
      const scale = DISTANCE / (DISTANCE - z1 * cp - y * sp);
      dx = (x * cy + z * sy) * scale - finger.x;
      dy = (y * cp - z1 * sp) * scale - finger.y;
      const away = dx * dx + dy * dy;
      if (away < REACH * REACH) {
        const far = Math.sqrt(away) || 1;
        near = (1 - far / REACH) * finger.force;
        dx /= far;
        dy /= far;
      }
    }
    if (near === 0 && off[a] === 0 && off[b] === 0 && off[c] === 0) continue;
    const own = chance(i + 0.21);
    let [vx, vy, vz] = [speed[a]!, speed[b]!, speed[c]!];
    if (near > 0) {
      const push = near * (own < 0.22 ? 260 : 700 + 1500 * own) * dt;
      const swirl = push * 0.45;
      const along = near * (1.2 + 2.4 * own) * dt;
      vx += dx * push - dy * swirl + finger.vx * along;
      vy += dy * push + dx * swirl + finger.vy * along;
      vz += (own - 0.35) * push * 1.3;
    }
    const spring = 9 + 17 * chance(i + 0.83);
    const slow = 1 / (1 + 1.55 * Math.sqrt(spring) * dt);
    vx = (vx - off[a]! * spring * dt) * slow;
    vy = (vy - off[b]! * spring * dt) * slow;
    vz = (vz - off[c]! * spring * dt) * slow;
    off[a] = off[a]! + vx * dt;
    off[b] = off[b]! + vy * dt;
    off[c] = off[c]! + vz * dt;
    speed[a] = vx;
    speed[b] = vy;
    speed[c] = vz;
    if (near === 0 && Math.abs(off[a]!) + Math.abs(off[b]!) + Math.abs(off[c]!) < 0.25 && Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 1.5) {
      off[a] = off[b] = off[c] = speed[a] = speed[b] = speed[c] = 0;
    } else moving = true;
  }
  return moving;
}
