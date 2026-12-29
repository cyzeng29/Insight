import { DAY } from '../core/schedule.ts';
import { clockTime } from '../core/words.ts';
import {
  aroundRing, gapAt, grooveAt, grown, halfLine, mondayOf, opened, placeInWeek, RECORD, seasonAngle, weekOf, type SeasonWeek,
} from '../core/record.ts';
import { angleAt, clamp, dayOf, mix, placeNames, pointerAngle, smooth, windowStart, wrap, type Ring, type View } from '../core/wheel.ts';
import { EDGE, fit, LINE, NIGHT, widthOf } from './DayDial.tsx';
import type { Colors, Scene } from './wheelPaint.ts';

/** Draws the week as seven rings, and the season as the rings of a tree. See core/record.ts. */

/** Things that change softly while the wheel is looked at. */
export interface Soft {
  /** How bright the ring of each weekday is. */
  glow: number[];
  /** The weeks in sight, by number: one comes while the other goes. */
  weeks: Map<number, number>;
  /** How far out each corner of the shape above the time is, by measure. */
  shape: Map<string, number>;
  trunk?: Trunk;
}
export const freshSoft = (): Soft => ({ glow: [], weeks: new Map(), shape: new Map() });

/** The rings of the season as they are now, on their way to `goal`. */
interface Trunk {
  /** Edges, then values, then whether there is a value. */
  cells: Float64Array;
  tint: number[];
  goal: { key: string; cells: Float64Array };
  /** The picture of them, once they stand still, and the look it was made for. */
  face?: HTMLCanvasElement;
  look?: string;
}
/** Half the side of that picture. */
const REACH = 150;

export interface Season {
  /** Changes with everything below. */
  key: string;
  slot: number;
  weeks: SeasonWeek[];
  edges: number[][];
}

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const HOURS = [['6a', 360], ['12p', 720], ['6p', 1080]] as const;
const up = (radians: number) => radians - Math.PI / 2;

/** Where the pointer stands. From the week to the season it moves from its hour to its day. */
export function needleAngle(view: View, weekday: number): number {
  const clock = pointerAngle(view);
  const day = wrap(seasonAngle(view.home, weekday));
  return clock + wrap(day - clock) * grown(view.zoom);
}
/** How far the season is turned. */
export const seasonTurn = (view: View, weekday: number) => seasonAngle(view.home, weekday) - seasonAngle(view.time, weekday);

/** The rings of the week. Says whether something is still changing. */
export function paintWeek(pen: CanvasRenderingContext2D, scene: Scene, colors: Colors, soft: Soft, names: Map<string, (alpha: number) => void>, elapsed: number): boolean {
  const { view, now, blocks, free, pages, weekday, spoke } = scene;
  const open = opened(view.zoom);
  const closing = grown(view.zoom);
  const active = dayOf(view.time);
  const place = placeInWeek(active, weekday);
  const week = weekOf(active, weekday);
  const angle = (time: number) => angleAt(view, time);

  let moving = false;
  const step = (from: number, to: number, ms: number) => {
    const next = elapsed === 0 ? to : clamp(from + Math.sign(to - from) * (elapsed / ms), Math.min(from, to), Math.max(from, to));
    if (next !== to) moving = true;
    return next;
  };
  if (soft.weeks.size === 0) soft.weeks.set(week, 1);
  if (!soft.weeks.has(week)) soft.weeks.set(week, 0);
  for (const [one, alpha] of soft.weeks) {
    const next = step(alpha, one === week ? 1 : 0, 220);
    if (one !== week && next === 0) soft.weeks.delete(one);
    else soft.weeks.set(one, next);
  }
  if (closing === 1) return moving;

  /** Near the season, all seven rings are pressed into the one of their week. */
  const band = seasonBand(scene, week);
  const ringOf = (at: number) => {
    const { radius, width } = grooveAt(at, open, at === place);
    if (closing === 0) return { radius, width };
    const thin = (band.outer - band.inner) / 7;
    return { radius: mix(radius, band.inner + thin * (at + 0.5), closing), width: mix(width, thin, closing) };
  };
  // The solid ring of the day gives way to flat ones.
  const veil = scene.solid ? smooth(open, 0.04, 0.3) : 1;
  const strength = (1 - closing) * veil;
  const stroke = (from: number, to: number, radius: number, width: number, color: string, alpha: number) => {
    if (to <= from || alpha < 0.01) return;
    pen.beginPath();
    pen.arc(0, 0, radius, up(from), up(to));
    pen.lineWidth = width;
    pen.strokeStyle = color;
    pen.globalAlpha = alpha;
    pen.stroke();
    pen.globalAlpha = 1;
  };

  for (const at of [0, 1, 2, 3, 4, 5, 6].sort((a, b) => Number(a === place) - Number(b === place))) {
    const { radius, width } = ringOf(at);
    const inSight = at === place;
    // The ring that opens is the day in sight. On the way there, it still shows the hours it showed before.
    soft.glow[at] = open < 0.05 ? Number(inSight) : step(soft.glow[at] ?? Number(inSight), Number(inSight), 260);
    const glow = soft.glow[at]!;
    const gap = gapAt(radius, open);
    for (const [one, alpha] of soft.weeks) {
      const day = mondayOf(one, weekday) + at;
      const current = one === week;
      const start = current && inSight ? mix(windowStart(view, now), day * DAY, open) : day * DAY;
      const [first, last] = [angle(start) + gap, angle(start + DAY) - gap];
      if (current) {
        stroke(first, last, radius, width, colors.ring, strength);
        stroke(first, last, radius, width, colors.lit, strength * glow * open);
        for (let night = dayOf(start) - 1; night <= dayOf(start + DAY); night++) {
          stroke(Math.max(first, angle(night * DAY + NIGHT.start)), Math.min(last, angle(night * DAY + NIGHT.end)), radius, width, colors.night, inSight ? veil * (1 - smooth(open, 0, 0.6)) : 0);
        }
      }
      if (current && inSight) {
        for (const span of free) {
          stroke(Math.max(first, angle(span.start + 10)), Math.min(last, angle(span.end - 10)), radius, width, colors.free, veil * (1 - smooth(open, 0, 0.4)));
        }
      }
      const visible = strength * alpha;
      for (const block of blocks) {
        if (block.end <= start || block.start >= start + DAY) continue;
        const [from, to] = [Math.max(first, angle(block.start)), Math.min(last, angle(block.end))];
        const phone = block.event.kind === 'phone';
        // A quarter of an hour can still be seen on the smallest ring.
        const least = 2.4 / radius;
        stroke(from, Math.max(to, Math.min(last, from + least)), radius, phone ? width * 0.4 : width, colors[block.event.kind], visible * mix(mix(0.58, 1, 1 - open), 1, glow));
      }
      for (const page of pages) {
        if (page.time < start || page.time >= start + DAY) continue;
        const half = mix(3.5, 2.5, open) / radius;
        const middle = clamp(angle(page.time), first + half, last - half);
        stroke(middle - half - 1.2 / radius, middle + half + 1.2 / radius, radius, width, colors.bg, visible);
        stroke(middle - half, middle + half, radius, width + mix(6, 0, open), colors.page, visible * mix(0.85, 1, glow));
      }
    }
  }

  // The present.
  const today = placeInWeek(0, weekday);
  const thisWeek = soft.weeks.get(0) ?? 0;
  if (thisWeek > 0 && (active !== 0 || view.time !== now || open > 0)) {
    const { radius } = ringOf(today);
    const [x, y] = [radius * Math.sin(angle(now)), -radius * Math.cos(angle(now))];
    const alone = today === place ? 1 : smooth(open, 0.4, 1);
    pen.fillStyle = colors.text;
    for (const [size, alpha] of [[mix(11, 7.5, open), 0.25], [mix(5.5, 3.6, open), 1]] as const) {
      pen.beginPath();
      pen.arc(x, y, size, 0, 2 * Math.PI);
      pen.globalAlpha = alpha * alone * strength * thisWeek;
      pen.fill();
    }
    pen.globalAlpha = 1;
  }

  // Words come once the rings are almost in place.
  const words = smooth(open, 0.65, 1) * strength;
  if (words === 0) return moving;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (let at = 0; at < 7; at++) {
    const { radius } = ringOf(at);
    const turn = angle(0);
    const glow = soft.glow[at]!;
    pen.font = "600 9px 'DM Sans', sans-serif";
    const letter = (color: string, alpha: number) => {
      pen.fillStyle = color;
      pen.globalAlpha = alpha * words;
      pen.fillText(LETTERS[at]!, radius * Math.sin(turn), -radius * Math.cos(turn) + 0.5);
    };
    letter(colors.muted, 1 - glow);
    letter(colors.text, glow);
  }
  if (spoke) {
    // What lines up, on a dashed line through all days.
    const turn = angle(spoke.at);
    pen.beginPath();
    pen.moveTo((RECORD.inner - 3) * Math.sin(turn), -(RECORD.inner - 3) * Math.cos(turn));
    pen.lineTo((RECORD.outer + 9) * Math.sin(turn), -(RECORD.outer + 9) * Math.cos(turn));
    pen.setLineDash([2, 3]);
    pen.lineWidth = 1;
    pen.strokeStyle = colors.text;
    pen.globalAlpha = 0.7 * words;
    pen.stroke();
    pen.setLineDash([]);
  }
  pen.globalAlpha = 1;
  const rim: Ring = { radius: RECORD.outer, width: 0, inner: RECORD.outer, outer: RECORD.outer - 4, y: 0 };
  const placed = placeNames(
    [
      ...(spoke ? [{ key: 'spoke', text: `${clockTime(spoke.at)} ${spoke.title}`, color: spoke.kind, angle: angle(spoke.at) }] : []),
      ...HOURS.map(([text, at]) => ({ key: text, text, color: 'muted', angle: angle(at) })),
    ],
    rim, EDGE, 1, needleAngle(view, weekday), widthOf, fit,
  );
  for (const { key, text, color, left, width, y } of placed) {
    names.set(`week ${key}`, (alpha) => {
      pen.font = `${key === 'spoke' ? 600 : 400} ${key === 'spoke' ? 11.5 : 10.5}px 'DM Sans', sans-serif`;
      pen.fillStyle = colors[color as 'muted'];
      pen.globalAlpha = alpha * words;
      const lines = text.split('\n');
      lines.forEach((line, i) => pen.fillText(line, left + width / 2, clamp(y, -154, 154) + (i - (lines.length - 1) / 2) * LINE));
      pen.globalAlpha = 1;
    });
  }
  return moving;
}

/** Between which edges the ring of a week lies, on average. */
function seasonBand({ season }: Scene, week: number): { inner: number; outer: number } {
  const ring = season ? week - season.weeks[0]!.week : -1;
  if (!season || !season.edges[ring + 1] || ring < 0) return { inner: 128, outer: 140 };
  const average = (edge: number[]) => edge.reduce((sum, one) => sum + one, 0) / edge.length;
  return { inner: average(season.edges[ring]!), outer: average(season.edges[ring + 1]!) };
}

const numbers = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

/** How far the rings reach in a direction. */
export function barkAt({ edges }: Season, angle: number): number {
  const edge = edges.at(-1)!;
  const steps = edge.length - 1;
  const at = ((((angle / (2 * Math.PI)) * steps) % steps) + steps) % steps;
  return mix(edge[Math.floor(at)]!, edge[Math.ceil(at)]!, at % 1);
}

/** The rings of the season: fine lines, thick and bright where the number was high, with air between the weeks. */
export function paintSeason(pen: CanvasRenderingContext2D, scene: Scene, colors: Colors, soft: Soft, sharp: number, elapsed: number): boolean {
  const { view, season, weekday, written } = scene;
  const part = grown(view.zoom);
  if (!season || part === 0) return false;
  const moving = growTrunk(season, colors, soft, elapsed);
  const { edges, weeks } = season;
  const turn = seasonTurn(view, weekday);
  const steps = edges[0]!.length - 1;
  const bark = Math.max(...edges.at(-1)!);
  pen.save();
  // It grows from the inside, until it meets the week at its edge.
  pen.beginPath();
  pen.arc(0, 0, mix(0, bark + 6, part), 0, 2 * Math.PI);
  pen.clip();
  pen.rotate(turn);
  pen.globalAlpha = smooth(part, 0, 0.7);
  drawTrunk(pen, soft.trunk!, season, colors, sharp, moving || part < 1);

  // The day in sight, in full light, and a hair from the pointer down to it.
  const row = steps + 1;
  const { cells } = soft.trunk!;
  const [values, there] = [edges.length * row, (edges.length + weeks.length) * row];
  const first = weeks[0]!.week;
  const day = dayOf(view.time);
  const ring = weekOf(day, weekday) - first;
  if (ring >= 0 && ring < weeks.length) {
    const at = placeInWeek(day, weekday);
    const [from, to] = [Math.round((at / 7) * steps) + 2, Math.round(((at + 1) / 7) * steps) - 2];
    const piece = (more: number) => {
      pen.beginPath();
      for (const side of [1, -1]) {
        for (let n = from; n <= to; n++) {
          const i = side > 0 ? n : from + to - n;
          const cell = ring * row + i;
          const [inner, outer] = [cells[cell]!, cells[cell + row]!];
          const radius = (inner + outer) / 2 + side * (Math.max(0.8, halfLine(outer - inner, cells[values + cell]! * 10, cells[there + cell]!)) + more);
          const turned = (i / steps) * 2 * Math.PI;
          pen.lineTo(radius * Math.sin(turned), -radius * Math.cos(turned));
        }
      }
      pen.closePath();
    };
    pen.lineJoin = 'round';
    pen.lineWidth = 3;
    pen.strokeStyle = colors.bg;
    piece(0.4);
    pen.stroke();
    pen.fillStyle = colors.text;
    piece(0.4);
    pen.fill();
    const needle = needleAngle(view, weekday) - turn;
    const [top, deep] = [barkAt(season, needle) - 1, edges[ring + 1]![Math.floor((from + to) / 2)]! + 1];
    if (top > deep) {
      pen.beginPath();
      pen.moveTo(top * Math.sin(needle), -top * Math.cos(needle));
      pen.lineTo(deep * Math.sin(needle), -deep * Math.cos(needle));
      pen.lineWidth = 0.8;
      pen.strokeStyle = colors.text;
      pen.globalAlpha = 0.7 * smooth(part, 0.6, 1);
      pen.stroke();
      pen.globalAlpha = smooth(part, 0, 0.7);
    }
  }

  // A speck for each page, at its day and hour.
  for (const time of written) {
    const ring = weekOf(dayOf(time), weekday) - first;
    if (ring < 0 || ring >= weeks.length) continue;
    const around = seasonAngle(time, weekday) - ring * 2 * Math.PI - first * 2 * Math.PI;
    const step = Math.round((around / (2 * Math.PI)) * steps);
    const radius = (edges[ring]![step]! + edges[ring + 1]![step]!) / 2;
    for (const [size, color] of [[1.9, colors.bg], [1.05, colors.page]] as const) {
      pen.beginPath();
      pen.arc(radius * Math.sin(around), -radius * Math.cos(around), size, 0, 2 * Math.PI);
      pen.fillStyle = color;
      pen.fill();
    }
  }
  pen.restore();

  // The days, around the bark.
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.font = "600 10px 'DM Sans', sans-serif";
  for (let at = 0; at < 7; at++) {
    const angle = turn + ((at + 0.5) / 7) * 2 * Math.PI;
    const near = smooth(Math.abs(wrap(angle - needleAngle(view, weekday))), 0.05, 0.14);
    pen.fillStyle = at === placeInWeek(day, weekday) ? colors.text : colors.muted;
    pen.globalAlpha = smooth(part, 0.6, 1) * near;
    const radius = barkAt(season, angle - turn) + 11;
    pen.fillText(LETTERS[at]!, radius * Math.sin(angle), -radius * Math.cos(angle));
  }
  pen.globalAlpha = 1;
  return moving;
}

function goalCells({ edges, weeks }: Season): Float64Array {
  const steps = edges[0]!.length - 1;
  const around = weeks.flatMap(({ values }) => Array.from({ length: steps + 1 }, (_, i) => aroundRing(values, (i % steps) / steps)));
  return Float64Array.from([...edges.flat(), ...around.map(({ value }) => value / 10), ...around.map(({ there }) => there)]);
}

/** Brings the rings closer to those of the chosen measure, and says if they are still on their way. */
function growTrunk(season: Season, colors: Colors, soft: Soft, elapsed: number): boolean {
  const { key, slot } = season;
  const before = soft.trunk;
  // The color of the measure, calmed down with that of the text.
  const calm = numbers(colors.text);
  const goalTint = numbers(colors[`m${slot}` as 'm1']).map((one, i) => mix(calm[i]!, one, 0.55));
  const goal = before?.goal.key === key ? before.goal : { key, cells: goalCells(season) };
  if (!before || before.cells.length !== goal.cells.length || elapsed === 0) {
    soft.trunk = { cells: goal.cells, tint: goalTint, goal };
    return false;
  }
  if (before.cells === goal.cells && String(before.tint) === String(goalTint)) return false;
  const part = 1 - Math.exp(-elapsed / 110);
  const cells = before.cells.map((one, i) => mix(one, goal.cells[i]!, part));
  const tint = before.tint.map((one, i) => mix(one, goalTint[i]!, part));
  const done = cells.every((one, i) => Math.abs(one - goal.cells[i]!) < 0.02) && tint.every((one, i) => Math.abs(one - goalTint[i]!) < 1);
  soft.trunk = done ? { cells: goal.cells, tint: goalTint, goal } : { cells, tint, goal };
  return !done;
}

/** While the rings change they are drawn anew. After that they are a picture, which is only turned. */
function drawTrunk(pen: CanvasRenderingContext2D, trunk: Trunk, season: Season, colors: Colors, sharp: number, changing: boolean): void {
  if (changing) return drawRings(pen, trunk, season, colors);
  const look = `${colors.card} ${colors.bg} ${sharp}`;
  if (trunk.look !== look || !trunk.face) {
    trunk.look = look;
    trunk.face = document.createElement('canvas');
    trunk.face.width = trunk.face.height = Math.ceil(2 * REACH * sharp);
    const own = trunk.face.getContext('2d')!;
    own.setTransform(sharp, 0, 0, sharp, REACH * sharp, REACH * sharp);
    drawRings(own, trunk, season, colors);
  }
  pen.drawImage(trunk.face, -REACH, -REACH, 2 * REACH, 2 * REACH);
}

function drawRings(pen: CanvasRenderingContext2D, { cells, tint }: Trunk, { edges, weeks }: Season, colors: Colors): void {
  const row = edges[0]!.length;
  const steps = row - 1;
  const base = numbers(colors.bg);
  const [values, there] = [edges.length * row, (edges.length + weeks.length) * row];
  for (let ring = 0; ring < weeks.length; ring++) {
    // Along the outside of the line, and back along its inside.
    pen.beginPath();
    for (const side of [1, -1]) {
      for (let n = 0; n <= steps; n++) {
        const i = side > 0 ? n : steps - n;
        const cell = ring * row + i;
        const [inner, outer] = [cells[cell]!, cells[cell + row]!];
        const radius = (inner + outer) / 2 + side * halfLine(outer - inner, cells[values + cell]! * 10, cells[there + cell]!);
        const angle = (i / steps) * 2 * Math.PI;
        pen[n === 0 ? 'moveTo' : 'lineTo'](radius * Math.sin(angle), -radius * Math.cos(angle));
      }
      pen.closePath();
    }
    const paint = pen.createConicGradient(-Math.PI / 2, 0, 0);
    for (let i = 0; i <= steps; i += steps / 21) {
      const cell = ring * row + i;
      const strong = 0.3 + cells[there + cell]! * mix(0.15, 0.7, cells[values + cell]!);
      paint.addColorStop(i / steps, `rgb(${base.map((one, n) => Math.round(mix(one, tint[n]!, strong))).join(' ')})`);
    }
    pen.fillStyle = paint;
    pen.fill();
  }
}

/** The ratings of a day as a small shape above the time, which changes from day to day. */
export function paintShape(pen: CanvasRenderingContext2D, { rated }: Scene, colors: Colors, soft: Soft, alpha: number, elapsed: number): boolean {
  let moving = false;
  const at = rated.map(({ id, value = 0 }) => {
    const was = soft.shape.get(id) ?? 0;
    let now = elapsed === 0 ? value : mix(was, value, 1 - Math.exp(-elapsed / 80));
    if (Math.abs(now - value) < 0.03) now = value;
    else moving = true;
    soft.shape.set(id, now);
    return now;
  });
  const most = Math.max(0, ...at);
  if (rated.length < 3 || most === 0 || alpha < 0.01) return moving;
  const line = (numbers: number[]) => {
    pen.beginPath();
    numbers.forEach((value, i) => {
      const turn = (i * 2 * Math.PI) / numbers.length;
      const radius = 1.5 + value * 1.05;
      pen.lineTo(radius * Math.sin(turn), -71 - radius * Math.cos(turn));
    });
    pen.closePath();
  };
  const seen = alpha * Math.min(1, most);
  pen.lineJoin = 'round';
  pen.lineWidth = 1;
  line(at.map(() => 10));
  pen.strokeStyle = colors.text;
  pen.globalAlpha = seen * 0.25;
  pen.stroke();
  line(at);
  pen.fillStyle = colors.work;
  pen.strokeStyle = colors.work;
  pen.globalAlpha = seen * 0.4;
  pen.fill();
  pen.globalAlpha = seen;
  pen.stroke();
  pen.globalAlpha = 1;
  return moving;
}
