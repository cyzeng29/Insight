import { aroundRing, grown, halfLine, placeInWeek, seasonAngle, weekOf, type SeasonWeek } from '../core/record.ts';
import { dayOf, mix, smooth, wrap, type View } from '../core/wheel.ts';
import type { Colors, Scene } from './wheelPaint.ts';

/** Draws the season as the rings of a tree. See core/record.ts. */

/** Things that change softly while the wheel is looked at. */
export interface Soft {
  /** How far out each corner of the shape above the time is, by measure. */
  shape: Map<string, number>;
  trunk?: Trunk;
}
export const freshSoft = (): Soft => ({ shape: new Map() });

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

/** Where the pointer stands around the season: at the day that is today. */
export const needleAngle = ({ home }: View, weekday: number) => wrap(seasonAngle(home, weekday));
/** How far the season is turned. */
export const seasonTurn = (view: View, weekday: number) => seasonAngle(view.home, weekday) - seasonAngle(view.time, weekday);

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
