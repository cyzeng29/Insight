import { grown, opened } from '../core/record.ts';
import { DAY, type Span } from '../core/schedule.ts';
import { clockTime, shortSpan } from '../core/words.ts';
import {
  angleAt, clamp, clockOf, dayOf, inDay, mix, placeNames, pointAt, pointerAngle, ringAt, smooth, windowStart,
  type Block, type PlacedName, type View,
} from '../core/wheel.ts';
import { EDGE, fit, FREE_INSET, LINE, NIGHT, shorten, VIEW, widthOf } from './DayDial.tsx';
import { barkAt, needleAngle, paintShape, paintSeason, paintWeek, seasonTurn, type Season, type Soft } from './wheelRecord.ts';

/**
 * Draws the turning wheel on a canvas. One full drawing takes well under a millisecond, so the wheel
 * can follow a finger without React. At rest and on the whole day it is the same picture as DayDial.
 */

const COLOR_NAMES = {
  ring: 'var(--card)',
  night: 'color-mix(in srgb, var(--work) 9%, var(--card))',
  free: 'color-mix(in srgb, var(--life) 16%, var(--bg))',
  bg: 'var(--bg)',
  text: 'var(--text)',
  muted: 'var(--muted)',
  work: 'var(--work)',
  life: 'var(--life)',
  phone: 'var(--muted)',
  onWork: 'var(--on-work)',
  onLife: 'var(--on-life)',
  card: 'var(--card)',
  /** The ring of the day in sight, among those of its week. */
  lit: 'color-mix(in srgb, var(--text) 17%, var(--card))',
  page: 'var(--page)',
  /* What the ring is made of: see `.wheel` in lab/wheel.css. */
  floor: 'var(--dial-floor)',
  lip: 'var(--dial-lip)',
  bright: 'var(--dial-bright)',
  shadow: 'var(--dial-shadow)',
  nightFloor: 'var(--dial-night)',
  pocket: 'var(--dial-pocket)',
  chosen: 'var(--dial-chosen)',
  phonePiece: 'var(--dial-phone)',
  phoneClose: 'var(--dial-phone-close)',
  bead: 'var(--dial-bead)',
  m1: 'var(--m1)',
  m2: 'var(--m2)',
  m3: 'var(--m3)',
  m4: 'var(--m4)',
  m5: 'var(--m5)',
  m6: 'var(--m6)',
};
export type Colors = Record<keyof typeof COLOR_NAMES, string>;

/** The colors of the theme, as a canvas understands them. */
export function readColors(place: HTMLElement): Colors {
  const probe = place.appendChild(document.createElement('i'));
  const colors = Object.entries(COLOR_NAMES).map(([name, value]) => {
    probe.style.color = value;
    return [name, getComputedStyle(probe).color];
  });
  probe.remove();
  return Object.fromEntries(colors);
}

export interface Scene {
  view: View;
  now: number;
  /** From 0, the untouched dial, to 1. */
  live: number;
  blocks: Block[];
  free: Span[];
  /** The color of the pointer: that of what is under it. */
  accent: 'text' | 'muted' | 'work' | 'life';
  dayName: (day: number) => string;
  /** The time and the line below it, to keep the hours of the scale out of their way. */
  words: { clock: string; line: string };
  /** 0 when today is a Monday. */
  weekday: number;
  /** What was written, on the wheel's own time. */
  pages: { key: string; time: number }[];
  /** The same for all pages. One where the hour is not known stands at noon. */
  written: number[];
  /** How the day in sight was rated, in the order of the measures. */
  rated: { id: string; value?: number }[];
  /** What lines up on most days of the week. */
  spoke?: { title: string; at: number; kind: 'work' | 'life' | 'phone' };
  season?: Season;
  /** The free time that is being filled, and from 0 to 1 how much it glows. */
  slots: Span[];
  /** Free time takes something, and shows a plus. */
  fills: boolean;
  /** From 0 to 1, how much it glows, and how much the named free time does under a mouse. */
  glow: number;
  hover: number;
  /** Where the next thing would start. */
  peg?: number;
  /** The piece that was tapped. */
  chosen?: string;
  /** A piece in the hand, or a hint of one. */
  held?: Span & { key: string; lift: number; alpha: number };
  /** Pieces that are just coming down, and how high they still are, from 0 to 1. */
  landing: Map<string, number>;
  /** The solid ring lies below this drawing. Otherwise this draws a flat one. */
  solid: boolean;
  /** Only the ring, for the untouched dial. */
  bare: boolean;
}

/** From 0 to 1, how free a place beside the words in the middle of the ring is. */
function besideWords({ words: { clock, line }, rated }: Scene, x: number, y: number): number {
  // The colon is about half as wide as a digit. AM or PM stands behind the last one, a little lower.
  const digits = (clock.length - 1) * 13 + 6;
  const boxes = [
    { left: -53, right: 53, y: -52, half: 6 },
    { left: -digits, right: digits, y: -19, half: 18 },
    { left: digits, right: digits + 25, y: -10, half: 8 },
    { left: -widthOf(line) * 0.55, right: widthOf(line) * 0.55, y: 17, half: 8 },
    ...(rated.some(({ value }) => value) ? [{ left: -12, right: 12, y: -71, half: 12 }] : []),
  ];
  const gaps = boxes.map((box) => Math.max(box.left - (x + 9), x - 9 - box.right, Math.abs(y - box.y) - box.half - 6));
  return smooth(Math.min(...gaps), -2, 3);
}

/** How visible each name is. Names come and go softly while the wheel turns. */
export type Fades = Map<string, { alpha: number; draw: (alpha: number) => void }>;

export function outsideNames({ view, now, live, blocks, free, pages }: Scene): PlacedName[] {
  const start = windowStart(view, now);
  const shown = (span: Span) => ({ start: Math.max(span.start, start), end: Math.min(span.end, start + DAY) });
  const at = (span: Span) => angleAt(view, (shown(span).start + shown(span).end) / 2);
  // A last sliver at the end of the ring has no name.
  const inWindow = (span: Span) => shown(span).end - shown(span).start >= Math.min(30, (span.end - span.start) / 2);
  const names = [
    ...blocks.filter(inWindow).map((block) => ({ key: block.key, text: block.event.title, color: block.event.kind, angle: at(block) })),
    ...free.filter(inWindow).map((span) => ({
      key: `free ${dayOf(span.start)}`,
      text: `free · ${shortSpan(span.end - span.start)}`,
      color: 'life',
      angle: at(span),
      keep: true,
    })),
    ...pages
      .filter(({ time }) => live > 0.5 && dayOf(time) === dayOf(view.time) && time > start + 10 && time < start + DAY - 10)
      .map(({ key, time }) => ({ key, text: 'Journal', color: 'page', angle: angleAt(view, time) })),
  ];
  return placeNames(names, ringAt(view.zoom), EDGE, live, pointerAngle(view), widthOf, fit);
}

/** Where the pointer stands around the week. */
const OUTER_RING = 142;

/** Draws the wheel, and says if names are still coming or going. The middle of the dial is at 0, 0. */
export function paint(pen: CanvasRenderingContext2D, scene: Scene, colors: Colors, fades: Fades, soft: Soft, sharp: number, elapsed: number): boolean {
  const { view, now, live, blocks, free, pages, slots, held, bare } = scene;
  // Below 0 the ring opens into the week. What stands around the one ring leaves first.
  const zoom = Math.max(0, view.zoom);
  const open = opened(view.zoom);
  const alone = 1 - smooth(-view.zoom, 0, 0.35);
  const ring = ringAt(zoom);
  const pointer = needleAngle(view, scene.weekday);
  const middle = ring.radius;
  const start = windowStart(view, now);
  const end = start + DAY;
  /** Half of the ring that can be seen, as an angle. All of it can on the whole day. */
  const half = ring.radius > EDGE + 20 ? Math.asin((EDGE + 20) / ring.inner) : Infinity;
  const angle = (time: number) => angleAt(view, time);
  const up = (radians: number) => radians - Math.PI / 2;
  const names = new Map<string, (alpha: number) => void>();
  let moving = false;

  const arc = (from: number, to: number, radius: number, back = false) =>
    pen.arc(0, ring.y, radius, up(angle(back ? to : from)), up(angle(back ? from : to)), back);
  function band(from: number, to: number, color: string, lane = 0, lanes = 1) {
    const [first, last] = [Math.max(from, start), Math.min(to, end)];
    if (first >= last || angle(last) < -half || angle(first) > half) return;
    // Events at the same time lie on top of each other on the whole day, and side by side close up.
    const width = mix(ring.width, ring.width / lanes - (lanes > 1 ? 2 : 0), smooth(zoom, 0.1, 0.5));
    const radius = mix(middle, ring.outer - (ring.width / lanes) * (lane + 0.5), smooth(zoom, 0.1, 0.5));
    pen.beginPath();
    arc(first, last, radius);
    pen.lineWidth = width;
    pen.strokeStyle = color;
    pen.stroke();
  }
  function across(time: number, from: number, to: number, color: string, width: number) {
    const [a, b] = [pointAt(ring, angle(time), from), pointAt(ring, angle(time), to)];
    pen.beginPath();
    pen.moveTo(a.x, a.y);
    pen.lineTo(b.x, b.y);
    pen.lineWidth = width;
    pen.strokeStyle = color;
    pen.stroke();
  }
  function outline(from: number, to: number, inner: number, outer: number, color: string, fill?: string) {
    pen.beginPath();
    arc(from, to, outer);
    arc(from, to, inner, true);
    pen.closePath();
    if (fill) {
      pen.fillStyle = fill;
      pen.fill();
    }
    pen.setLineDash([4, 3]);
    pen.lineWidth = 1;
    pen.strokeStyle = color;
    pen.stroke();
    pen.setLineDash([]);
  }
  /** Runs a drawing at a lower strength. */
  function at(strength: number, draw: () => void) {
    const alpha = strength * alone;
    if (alpha < 0.01) return;
    pen.globalAlpha = alpha;
    draw();
    pen.globalAlpha = 1;
  }

  pen.textBaseline = 'middle';
  pen.textAlign = 'center';

  const apart = smooth(zoom, 0.1, 0.5);
  /** Without WebGL: the ring and what is on it, in plain colors. */
  function flat() {
    // The ring, with its nights.
    // A whole circle is drawn as such: between two angles that are the same but for rounding, nothing would be.
    pen.beginPath();
    pen.arc(0, ring.y, middle, 0, 2 * Math.PI);
    pen.lineWidth = ring.width;
    pen.strokeStyle = colors.ring;
    pen.stroke();
    for (let day = dayOf(start) - 1; day <= dayOf(end); day++) band(day * DAY + NIGHT.start, day * DAY + NIGHT.end, colors.night);

    // Free time.
    for (const span of slots.length > 0 ? slots : free) {
      const [first, last] = [Math.max(span.start + FREE_INSET * (1 - zoom), start), Math.min(span.end - FREE_INSET * (1 - zoom), end)];
      if (last - first < 5 || angle(last) < -half || angle(first) > half) continue;
      outline(first, last, ring.inner, ring.outer, colors.life, colors.free);
    }

    // What is planned.
    for (const { start: from, end: to, lane, lanes, event } of blocks) {
      if (event.kind !== 'phone') {
        band(from, to, colors[event.kind], lane, lanes);
        continue;
      }
      pen.setLineDash([3, 3]);
      at(1 - apart, () => band(from, to, colors.phone));
      pen.setLineDash([]);
      const [first, last] = [Math.max(from, start), Math.min(to, end)];
      if (first < last && angle(last) > -half && angle(first) < half) {
        const outer = ring.outer - (ring.width / lanes) * lane;
        at(apart, () => outline(first, last, outer - ring.width / lanes + 1, outer - 1, colors.muted, colors.bg));
      }
    }
    // Thin gaps between neighbors, close up.
    at(apart, () => {
      for (const block of blocks) {
        const outer = ring.outer - (ring.width / block.lanes) * block.lane;
        for (const time of [block.start, block.end]) {
          if (time > start && time < end) across(time, outer - ring.width / block.lanes, outer + 1, colors.bg, 1.5);
        }
      }
    });
    if (held) band(held.start, held.end, colors.life);
    if (now < start || now > end) return;
    const { x, y } = pointAt(ring, angle(now), mix(middle, ring.inner - 4, smooth(zoom, 0.3, 0.6)));
    pen.fillStyle = colors.text;
    for (const [size, alpha] of [[mix(11, 8, zoom), 0.25], [mix(5.5, 4, zoom), 1]] as const) {
      pen.beginPath();
      pen.arc(x, y, size, 0, 2 * Math.PI);
      at(alpha, () => pen.fill());
    }
  }

  if (open > 0) {
    if (paintWeek(pen, scene, colors, soft, names, elapsed)) moving = true;
    if (paintSeason(pen, scene, colors, soft, sharp, elapsed)) moving = true;
  } else {
    soft.weeks.clear();
    if (!scene.solid) flat();
  }
  // Untouched, DayDial has the rest.
  if (bare) return false;

  // Where the ring is joined, and midnights.
  if (open === 0) at(live, () => across(start, ring.inner - 1, ring.outer + 1, colors.bg, 2.5));
  for (let day = dayOf(start) + 1; open === 0 && day * DAY < end; day++) at(live, () => across(day * DAY, ring.inner - 1, ring.outer + 1, colors.bg, 2.5));

  // What was written: a page, put into the ring at its hour.
  if (open === 0) {
    for (const { time } of pages) {
      if (time <= start || time >= end || Math.abs(angle(time)) > half + 0.1) continue;
      const [width, over] = [mix(7, 13, zoom), mix(3, 5, zoom)];
      const page = (grow: number, color: string) => {
        pen.save();
        pen.translate(0, ring.y);
        pen.rotate(angle(time));
        pen.beginPath();
        pen.roundRect(-width / 2 - grow, -ring.outer - over - grow, width + 2 * grow, ring.width + 2 * over + 2 * grow, 1.5 + grow);
        pen.fillStyle = color;
        pen.fill();
        pen.restore();
      };
      at(live, () => page(1.8, colors.bg));
      // A page of the day before or after is only hinted at.
      const away = Math.max(dayOf(time) * DAY - view.time, view.time - (dayOf(time) + 1) * DAY, 0);
      at(live * mix(1, 0.4, smooth(away, 0, 90)), () => page(0, colors.page));
    }
  }

  // The scale. A dot for each hour grows into a line, and finer lines appear between them.
  const reach = Math.min(DAY / 2, (half * DAY) / (2 * Math.PI)) + 30;
  const step = zoom > 0.65 ? 5 : zoom > 0.3 ? 15 : 60;
  const first = half < 3 ? Math.max(start, view.time - reach) : start;
  const last = half < 3 ? Math.min(end, view.time + reach) : end;
  const lines = smooth(zoom, 0.05, 0.5);
  pen.lineCap = 'round';
  for (let time = Math.ceil(first / step) * step; time < last; time += step) {
    const minute = inDay(time);
    const large = minute % 360 === 0;
    const hour = minute % 60 === 0;
    const quarter = minute % 15 === 0;
    const alpha = hour ? mix(large ? 0.8 : 0.45, 0.9, lines) : quarter ? 0.55 * smooth(zoom, 0.3, 0.55) : 0.35 * smooth(zoom, 0.65, 0.95);
    const length = hour ? 10 * lines : quarter ? (minute % 30 === 0 ? 7 : 5) : 3;
    const top = ring.inner - mix(10, 8, lines) + (hour ? 0 : 0.5);
    at(alpha, () => across(time, top - length - 0.01, top, colors.muted, hour ? mix(large ? 4 : 2, 1.6, lines) : 1.1));
  }
  pen.lineCap = 'butt';
  for (let time = Math.ceil(first / 30) * 30; time < last; time += 30) {
    const minute = inDay(time);
    const day = dayOf(time);
    const newDay = minute === 0 && day !== 0;
    const alpha =
      minute % 360 === 0 ? 1 : minute % 180 === 0 ? smooth(zoom, 0.12, 0.35) : minute % 60 === 0 ? smooth(zoom, 0.3, 0.5) : 0.9 * smooth(zoom, 0.8, 1);
    const { x, y } = pointAt(ring, angle(time), ring.inner - mix(26, 30, lines));
    const room = mix(1, besideWords(scene, x, y), live * (1 - smooth(zoom, 0.1, 0.3)));
    const label = minute % 60 === 0 ? `${Math.floor(minute / 60) % 12 || 12}${minute < DAY / 2 ? 'a' : 'p'}` : clockTime(minute);
    pen.font = `400 ${mix(10.5, 11.5, lines)}px 'DM Sans', sans-serif`;
    pen.fillStyle = colors.muted;
    at(alpha * room * (newDay ? smooth(zoom, 0.3, 0.6) : 1), () => pen.fillText(label, x, y));
    if (!newDay) continue;
    // A midnight says which day begins there.
    const below = pointAt(ring, angle(time), ring.inner - mix(26, 45, smooth(zoom, 0.3, 0.6)));
    pen.font = "600 11.5px 'DM Sans', sans-serif";
    pen.fillStyle = colors.text;
    at(live * room, () => pen.fillText(scene.dayName(day), below.x, below.y));
  }

  // The present. On the whole day it is only a bead. Close up it is also a mark at both edges of the ring, so that a name fits in between.
  if (open === 0 && now >= start && now <= end) {
    for (const [from, to] of [[ring.inner - 4, ring.inner + 9], [ring.outer - 9, ring.outer + 4]] as const) {
      at(smooth(zoom, 0.3, 0.6), () => across(now, from, to, scene.solid ? colors.floor : colors.bg, 4.5));
      at(smooth(zoom, 0.3, 0.6), () => across(now, from, to, colors.text, 1.75));
    }
  }

  // Free time that can be filled has a plus.
  if (open === 0 && scene.fills && slots.length === 0) {
    for (const span of free) {
      if (span.start < start || span.end > end) continue;
      const { x, y } = pointAt(ring, angle((span.start + span.end) / 2), middle);
      pen.beginPath();
      pen.moveTo(x - 4, y);
      pen.lineTo(x + 4, y);
      pen.moveTo(x, y - 4);
      pen.lineTo(x, y + 4);
      pen.lineWidth = 1.5;
      pen.strokeStyle = colors.life;
      pen.lineCap = 'round';
      at(1 - smooth(zoom, 0.05, 0.25), () => pen.stroke());
      pen.lineCap = 'butt';
    }
  }

  // Names beside the ring, on the whole day.
  const beside = 1 - smooth(zoom, 0.06, 0.3);
  if (beside > 0 && alone > 0) {
    for (const { key, text, color, left, width, y } of outsideNames(scene)) {
      names.set(`beside ${key}`, (alpha) => {
        pen.font = "600 11.5px 'DM Sans', sans-serif";
        pen.fillStyle = colors[color as 'work'];
        const lines = text.split('\n');
        const middle = left + width / 2;
        // Beside the ring, two lines both start or end at it.
        const side = lines.length > 1 && Math.abs(middle) > 90 ? Math.sign(middle) : 0;
        pen.textAlign = side > 0 ? 'left' : side < 0 ? 'right' : 'center';
        at(alpha * beside, () => lines.forEach((line, i) => pen.fillText(line, middle - (side * width) / 2, y + (i - (lines.length - 1) / 2) * LINE)));
        pen.textAlign = 'center';
      });
    }
  }
  // Close up, names and times stand inside their events.
  const inside = smooth(zoom, 0.35, 0.58);
  if (inside > 0) {
    let taken: { left: number; right: number }[] = [{ left: -13, right: 13 }];
    const write = (key: string, span: Span, title: string, times: string, color: string, own: string, lane = 0, lanes = 1) => {
      const [from, to] = [angle(Math.max(span.start, start)), angle(Math.min(span.end, end))];
      if (to < -half || from > half) return;
      const radius = ring.outer - (ring.width / lanes) * (lane + 0.5);
      const size = lanes > 2 ? 10.5 : 12.5;
      const scale = size / 11.5;
      const room = (to - from) * radius - 14;
      const two = lanes === 1;
      const needs = Math.max(Math.min(widthOf(title) * scale, 78), two ? widthOf(times) * 0.94 : 0);
      if (room >= needs) {
        const text = shorten(title, room / scale);
        const wide = Math.max(widthOf(text) * scale, two ? widthOf(times) * 0.94 : 0) / 2 + 7;
        const edge = Math.asin((EDGE - 4) / radius);
        // The name stays in sight for as long as its event does.
        const place = clamp((Math.max(from, -edge) + Math.min(to, edge)) / 2, from + wide / radius, to - wide / radius);
        names.set(`inside ${key}`, (alpha) => {
          const { x, y } = pointAt(ring, place, radius);
          pen.save();
          pen.translate(x, y);
          pen.rotate(place);
          pen.fillStyle = color;
          pen.font = `600 ${size}px 'DM Sans', sans-serif`;
          at(alpha * inside, () => pen.fillText(text, 0, two ? -7.5 : 0.5));
          pen.font = "500 10.5px 'DM Sans', sans-serif";
          if (two) at(alpha * inside, () => pen.fillText(times, 0, 8.5));
          pen.restore();
        });
        return;
      }
      // A short event has its name above it, unless the pointer is there and says it already.
      const spot = pointAt(ring, clamp((from + to) / 2, -half, half), ring.outer + 13);
      const text = shorten(title, 110);
      const wide = widthOf(text) / 2 + 5;
      const box = { left: spot.x - wide, right: spot.x + wide };
      if (taken.some((other) => box.left < other.right && other.left < box.right)) return;
      taken = [...taken, box];
      names.set(`above ${key}`, (alpha) => {
        pen.font = "600 11.5px 'DM Sans', sans-serif";
        pen.fillStyle = own;
        at(alpha * inside, () => pen.fillText(text, spot.x, spot.y));
      });
    };
    for (const { key, time } of pages) {
      const place = angle(time);
      if (Math.abs(place) > half || Math.abs(time - view.time) < 3) continue;
      const spot = pointAt(ring, place, ring.outer + 17);
      const wide = widthOf('Journal') / 2 + 5;
      if (taken.some((other) => spot.x - wide < other.right && other.left < spot.x + wide)) continue;
      taken = [...taken, { left: spot.x - wide, right: spot.x + wide }];
      names.set(`above ${key}`, (alpha) => {
        pen.font = "600 11.5px 'DM Sans', sans-serif";
        pen.fillStyle = colors.page;
        at(alpha * inside, () => pen.fillText('Journal', spot.x, spot.y));
      });
    }
    for (const { key, start: from, end: to, lane, lanes, event } of blocks) {
      const times = event.openEnded ? `from ${clockOf(from)}` : `${clockOf(from)} to ${clockOf(event.realEnd ? from - event.start + event.realEnd : to)}`;
      const color = event.kind === 'phone' ? colors.text : event.kind === 'work' ? colors.onWork : colors.onLife;
      write(key, { start: from, end: to }, event.title, times, color, colors[event.kind], lane, lanes);
    }
    for (const span of free) {
      write(`free ${dayOf(span.start)}`, span, `Free · ${shortSpan(span.end - span.start)}`, `${clockOf(span.start)} to ${clockOf(span.end)}`, scene.glow > 0.5 ? colors.text : colors.life, colors.life);
    }
  }

  // Names that are new come in, and names that are gone leave.
  for (const [key, draw] of names) fades.set(key, { alpha: fades.get(key)?.alpha ?? (elapsed === 0 ? 1 : 0), draw });
  for (const [key, fade] of fades) {
    const goal = names.has(key) ? 1 : 0;
    fade.alpha = clamp(fade.alpha + (goal ? 1 : -1) * (elapsed / 160), 0, 1);
    if (fade.alpha !== goal) moving = true;
    if (goal || fade.alpha > 0) fade.draw(fade.alpha);
    else fades.delete(key);
  }

  if (paintShape(pen, scene, colors, soft, live * alone * (1 - smooth(zoom, 0.05, 0.25)), elapsed)) moving = true;

  // What goes off the bottom fades away.
  if (zoom > 0) {
    const fade = pen.createLinearGradient(0, 92, 0, VIEW.height / 2);
    fade.addColorStop(0, 'rgb(0 0 0 / 0)');
    fade.addColorStop(1, 'rgb(0 0 0 / 1)');
    pen.globalCompositeOperation = 'destination-out';
    pen.fillStyle = fade;
    at(smooth(zoom, 0, 0.12), () => pen.fillRect(-1000, 92, 2000, 200));
    pen.globalCompositeOperation = 'source-over';
  }

  // The pointer.
  if (live > 0.01) {
    pen.globalAlpha = live;
    const color = colors[scene.accent];
    pen.save();
    pen.translate(0, ring.y);
    pen.rotate(pointer);
    const { season } = scene;
    const bark = season && view.zoom < -1 ? barkAt(season, pointer - seasonTurn(view, scene.weekday)) + 1 : OUTER_RING;
    pen.translate(0, -mix(mix(ring.outer, OUTER_RING, open), bark, grown(view.zoom)));
    pen.beginPath();
    const size = mix(5, 6, zoom);
    pen.moveTo(-size, -4 - size * 1.5);
    pen.lineTo(size, -4 - size * 1.5);
    pen.lineTo(0, -4);
    pen.closePath();
    pen.fillStyle = color;
    pen.strokeStyle = color;
    pen.lineJoin = 'round';
    pen.lineWidth = 1.5;
    pen.fill();
    pen.stroke();
    at(live, () => {
      pen.beginPath();
      pen.moveTo(0, ring.width + 4);
      pen.lineTo(0, ring.width + mix(12, 20, lines));
      pen.lineWidth = 2;
      pen.lineCap = 'round';
      pen.stroke();
    });
    pen.restore();
  }
  return moving;
}
