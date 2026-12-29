import { DAY, type Occurrence } from './schedule.ts';
import { clockTime } from './words.ts';

/**
 * The geometry and the motion of the wheel on Today.
 * Time is in minutes after today's midnight. It goes below 0 for yesterday, and past 1440 for tomorrow.
 * Lengths are in the units of the dial: one unit is one pixel on a 393 px wide iPhone, and 0, 0 is its middle.
 */

/** Zoom goes from 0, the whole day, to 1, about three hours. In between, a period such as the morning fills the screen. */
export const PERIOD_ZOOM = 0.6;
const RADIUS = { day: 118, hours: 480 };
const WIDTH = { day: 26, hours: 62 };
/** Where the top of the ring is. */
const TOP = { day: -131, hours: -30 };

export const MINUTES_PER_RADIAN = DAY / (2 * Math.PI);

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const mix = (from: number, to: number, part: number) => from + (to - from) * part;
/** Goes gently from 0 to 1 while the value goes from `low` to `high`. */
export function smooth(value: number, low = 0, high = 1): number {
  const part = clamp((value - low) / (high - low), 0, 1);
  return part * part * (3 - 2 * part);
}
const mod = (value: number, by: number) => ((value % by) + by) % by;

/** The date a time is on: 0 is today, 1 is tomorrow. */
export const dayOf = (time: number) => Math.floor(time / DAY);
/** The minutes after its own midnight. */
export const inDay = (time: number) => mod(time, DAY);
export const clockOf = (time: number) => clockTime(inDay(Math.round(time)));

export interface View {
  /** The time under the pointer. */
  time: number;
  zoom: number;
  /** The time the pointer stood at when the day was untouched. On the whole day the pointer stays there. */
  home: number;
}

export interface Ring {
  radius: number;
  width: number;
  inner: number;
  outer: number;
  /** How far below the middle of the dial its own middle is. */
  y: number;
}

/** The ring grows and its middle slides down, until only a wide arc of it is left. */
export function ringAt(zoom: number): Ring {
  // Below 0 the day itself stays, and record.ts draws the rings around it.
  const close = Math.max(0, zoom);
  const radius = RADIUS.day * (RADIUS.hours / RADIUS.day) ** close;
  const width = mix(WIDTH.day, WIDTH.hours, close);
  const y = mix(TOP.day, TOP.hours, smooth(zoom, 0, PERIOD_ZOOM)) + width / 2 + radius;
  return { radius, width, inner: radius - width / 2, outer: radius + width / 2, y };
}

/** Half of the ring that can be seen between two edges, as an angle. All of it, until its hole is as wide as they are. */
export const sightOf = ({ inner }: Ring, edge: number): number => (inner > edge ? Math.asin(edge / inner) : Infinity);

/** Turns an angle into the same one between half a turn left and half a turn right. */
export const wrap = (angle: number) => mod(angle + Math.PI, 2 * Math.PI) - Math.PI;

/** Where the pointer stands, clockwise from the top. It moves to the top as the wheel zooms in. */
export const pointerAngle = ({ zoom, home }: View) => wrap(home / MINUTES_PER_RADIAN) * (1 - smooth(zoom, 0, PERIOD_ZOOM));

/** Where a time is, clockwise from the top. */
export const angleAt = (view: View, time: number) => (time - view.time) / MINUTES_PER_RADIAN + pointerAngle(view);

export function pointAt(ring: Ring, angle: number, radius: number): { x: number; y: number } {
  return { x: radius * Math.sin(angle), y: ring.y - radius * Math.cos(angle) };
}

/** The angle and distance of a finger from the middle of the ring. */
export function polar(ring: Ring, x: number, y: number): { angle: number; distance: number } {
  return { angle: Math.atan2(x, ring.y - y), distance: Math.hypot(x, ring.y - y) };
}

/** A ring is thin, so a finger may also land a little beside it. */
export function onRing(zoom: number, x: number, y: number): boolean {
  const ring = ringAt(zoom);
  const { distance } = polar(ring, x, y);
  return distance > ring.inner - mix(12, 40, zoom) && distance < ring.outer + 12;
}

/**
 * The ring has room for one day. This is the time it starts with. Untouched, that is midnight. Turning on,
 * the place where the ring is joined moves ahead of the pointer, so that tomorrow comes in there.
 */
export function windowStart({ time, zoom }: View, now: number): number {
  const closeUp = smooth(zoom, 0, 0.3);
  const room = (rest: number) => mix(Math.min(DAY / 4, rest + Math.abs(time - now)), DAY / 2, closeUp);
  const ahead = time + room(DAY - now) - DAY;
  const behind = time - room(now);
  return clamp(0, ahead, behind);
}

/** The time at an angle, on the day that the ring shows there. */
export function timeAt(view: View, now: number, angle: number): number {
  const time = view.time + wrap(angle - pointerAngle(view)) * MINUTES_PER_RADIAN;
  const start = windowStart(view, now);
  return time < start ? time + DAY : time >= start + DAY ? time - DAY : time;
}

/** Fingers twice as far apart zoom about halfway in. One pinch goes no farther than its ends. */
export const pinchZoom = (zoom: number, spread: number, lowest = 0, highest = 1) =>
  clamp(zoom + (1.25 * Math.log(spread)) / Math.log(RADIUS.hours / RADIUS.day), lowest, highest);

/** Where a zoom comes to rest: on a whole step below 0, the whole day, or close enough for the time to stand above the arc. */
export const restingZoom = (zoom: number) =>
  zoom < 0 ? Math.round(zoom) + 0 : zoom < 0.3 ? 0 : zoom > 0.9 ? 1 : Math.max(PERIOD_ZOOM, zoom);

/* Motion */

/** Near a whole hour the wheel holds back a little, and between two hours it catches up: a notch that can be felt. */
export const detent = (time: number, zoom: number) => time - mix(4.2, 2.4, clamp(zoom, 0, 1)) * Math.sin((time * 2 * Math.PI) / 60);

/** A turned wheel comes to rest on a quarter of an hour, or on five minutes close up. */
export const stepAt = (zoom: number) => (zoom < 0.5 ? 15 : 5);
/** How long the wheel keeps turning, in milliseconds. After this time about a third of the speed is left. */
const COAST = 430;
const SETTLE = 90;
const FARTHEST = 1.5 * DAY;
/** It would slow down forever, so it is stopped here, as a multiple of its friction. By then it moves less than half a pixel a frame. */
const LONGEST = 4.6;

export interface Glide {
  from: number;
  to: number;
  /** The time constant of the friction. */
  tau: number;
}

/** What happens after the finger lets go. `speed` is in minutes per millisecond. `stops` are times worth stopping at. */
export function letGo(time: number, speed: number, zoom: number, now: number, stops: number[] = []): Glide {
  const step = stepAt(zoom);
  const coasts = Math.abs(speed) * COAST > step / 2;
  const end = time + (coasts ? clamp(speed * COAST, -FARTHEST, FARTHEST) : 0);
  // The present is a place to stop too.
  const to = [now, ...stops].find((stop) => Math.abs(end - stop) <= step / 2) ?? Math.round(end / step) * step;
  return { from: time, to, tau: coasts ? COAST : SETTLE };
}

/** The same for whole days, on the rings of a season. It keeps the time of the day, and stays between two times. */
export function letGoDays(time: number, speed: number, now: number, first: number): Glide {
  const coasts = Math.abs(speed) * COAST > DAY / 2;
  const end = clamp(time + (coasts ? speed * COAST : 0), first, now);
  return { from: time, to: now + Math.round((end - now) / DAY) * DAY, tau: coasts ? COAST : SETTLE * 1.5 };
}

/** Where a glide is after so many milliseconds. It slows down all the way, and ends exactly on its step, in at most two seconds. */
export function glideAt({ from, to, tau }: Glide, elapsed: number): { time: number; done: boolean } {
  const lasts = clamp(Math.log(Math.abs(to - from) / 0.4), 1, LONGEST);
  if (elapsed >= lasts * tau) return { time: to, done: true };
  // The little that would be left at the end is spread over the whole way.
  const end = Math.exp(-lasts);
  return { time: to + ((from - to) * (Math.exp(-elapsed / tau) - end)) / (1 - end), done: false };
}

/**
 * The speed of a finger, from its last moments only: one that stopped before letting go does not throw the wheel.
 * A busy phone may tell of only one place in that time. Then the one before it counts too, or the throw would be lost.
 */
export function speedOf(samples: { at: number; time: number }[], now: number): number {
  const last = samples.at(-1);
  if (!last || now - last.at >= 90) return 0;
  const first = samples.find(({ at }, i) => now - at < 90 && i < samples.length - 1) ?? samples.at(-2);
  return first && last.at - first.at > 8 ? (last.time - first.time) / (last.at - first.at) : 0;
}

/** Longer turns take longer, but never long. */
export const turnTime = (minutes: number, zoom: number) => clamp(320 + Math.abs(minutes) * 0.45 + Math.abs(zoom) * 420, 320, 1050);
export const ease = (part: number) => (part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2);

/**
 * A long way is not turned day by day: whole days, or whole weeks on a season, are left out. The wheel looks the
 * same without them. They go all at once, at `leapAt`, from 0 to 1 along the way.
 */
export function leapOf(from: number, to: number, round: number, most: number): number {
  const far = to - from;
  const whole = far - (far % round);
  const kept = Math.min(Math.abs(whole), Math.max(0, Math.floor((most - Math.abs(far % round)) / round)) * round);
  // The shorter way round, where only the rest is turned.
  const leap = whole - Math.sign(far) * kept || 0;
  return most === 0 && Math.abs(far - leap) > round / 2 ? leap + Math.sign(far) * round : leap;
}
export const turnAt = (from: number, to: number, leap: number, eased: number, leapAt: number) =>
  from + (to - from - leap) * eased + (eased >= leapAt ? leap : 0);

/* What is on the wheel */

/** An event on the wheel's own time. `lane` of `lanes` is its place across the ring, beside events at the same time. */
export interface Block {
  key: string;
  start: number;
  end: number;
  lane: number;
  lanes: number;
  event: Occurrence;
}

/** `day` says how many days after today a date is. */
export function blocksOf(all: Occurrence[], day: (date: string) => number): Block[] {
  const blocks = all
    .filter((event) => !event.allDay)
    .map((event) => {
      const shift = day(event.date) * DAY;
      return { key: `${event.eventId} ${event.date} ${event.start}`, start: shift + event.start, end: shift + event.end, lane: 0, lanes: 1, event };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
  let group: Block[] = [];
  let ends: number[] = [];
  for (const block of blocks) {
    if (ends.every((end) => end <= block.start)) [group, ends] = [[], []];
    const free = ends.findIndex((end) => end <= block.start);
    block.lane = free < 0 ? ends.length : free;
    ends[block.lane] = block.end;
    group.push(block);
    for (const one of group) one.lanes = ends.length;
  }
  return blocks;
}

export interface Moment {
  text: string;
  block?: Block;
  /** Nothing is planned, and it has not passed. */
  open: boolean;
}

/** What is planned at a time, in words. */
export function momentAt(blocks: Block[], time: number, now: number): Moment {
  const at = Math.round(time);
  const block = blocks.findLast(({ start, end }) => start <= at && at < end);
  if (block) return { text: block.event.openEnded ? block.event.title : `${block.event.title} until ${clockOf(block.end)}`, block, open: false };
  if (at < now) return { text: 'Nothing planned', open: false };
  const midnight = (dayOf(at) + 1) * DAY;
  const next = blocks.find(({ start }) => start > at);
  if (next && next.start < midnight) return { text: `Free until ${clockOf(next.start)}`, open: true };
  const busy = blocks.some(({ start, end }) => end > midnight - DAY && start < midnight);
  return { text: busy ? 'Free the rest of the day' : 'Nothing planned', open: true };
}

export interface Period {
  name: string;
  /** The time in the middle of it. */
  at: number;
  from: number;
  to: number;
}

export const PERIODS: Period[] = [
  { name: 'Morning', at: 9 * 60, from: 5 * 60, to: 12 * 60 },
  { name: 'Afternoon', at: 14.5 * 60, from: 12 * 60, to: 17 * 60 },
  { name: 'Evening', at: 19.5 * 60, from: 17 * 60, to: 22 * 60 },
  { name: 'Night', at: 24 * 60, from: 22 * 60, to: 29 * 60 },
];

export const periodAt = (time: number): string =>
  PERIODS.find(({ from, to }) => (inDay(time) >= from && inDay(time) < to) || inDay(time) + DAY < to)!.name;

/* Names around the ring */

export interface Name {
  key: string;
  text: string;
  color: string;
  angle: number;
  /** The free time is always named, even where the edge of the screen is close. */
  keep?: boolean;
}

export interface PlacedName extends Name {
  /** The left end of the text. */
  left: number;
  width: number;
  y: number;
}

/**
 * Names stand upright beside the ring, as on the untouched dial. One that would not fit, or would touch
 * another or the pointer, is left out. `live` goes from 0 to 1 once the wheel is touched. From then on
 * a name slides past the top and the bottom, instead of changing sides at once.
 */
export function placeNames(
  names: Name[],
  ring: Ring,
  edge: number,
  live: number,
  pointer: number,
  widthOf: (text: string) => number,
  shorten: (text: string, room: number) => string,
): PlacedName[] {
  const placed: PlacedName[] = [];
  const radius = ring.outer + 14;
  const mark = pointAt(ring, pointer, ring.outer + 8);
  for (const name of names) {
    const { x: far, y: beside } = pointAt(ring, name.angle, radius);
    const side = Math.sin(name.angle);
    const still = side > 0.25 ? 0 : side < -0.25 ? 1 : 0.5;
    const before = mix(still, 1 - smooth(side, -0.25, 0.25), live);
    const room = Math.min((edge - far) / (1 - before), (edge + far) / before, still === 0.5 ? 110 : Infinity);
    const near = shorten(name.text, room);
    const text = name.keep && near.includes('…') ? name.text : near;
    const width = widthOf(text);
    const x = name.keep ? clamp(far, width - edge, edge - width) : far;
    const left = x - width * before;
    // A name on two lines is taller, and needs a little more distance above and below the ring.
    const taller = (one: string) => (one.includes('\n') ? 7 : 0);
    const y = beside - taller(text) * Math.cos(name.angle) * Math.abs(Math.cos(name.angle));
    const touches = (other: { left: number; width: number; y: number }, space: number) =>
      Math.abs(other.y - y) < space + taller(text) && left < other.left + other.width + 6 && other.left < left + width + 6;
    if (live > 0.5 && text.length < Math.min(4, name.text.length)) continue;
    if (placed.some((other) => touches(other, 15 + taller(other.text)))) continue;
    if (live > 0.5 && touches({ left: mark.x - 7, width: 14, y: mark.y }, 15)) continue;
    placed.push({ ...name, text, left, width, y });
  }
  return placed;
}
