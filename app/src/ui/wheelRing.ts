import { joined } from '../core/rail.ts';
import { DAY, type Span } from '../core/schedule.ts';
import { angleAt, dayOf, mix, ringAt, sightOf, smooth, windowStart } from '../core/wheel.ts';
import { EDGE, FREE_INSET } from './DayDial.tsx';
import type { Colors, Scene } from './wheelPaint.ts';

/**
 * The ring of the day: a shallow groove in the page, lighter by day and darker at night, with what is planned laid
 * into it as even pieces. It has no lines around it. All depth comes from one soft light from above.
 */

/** Between two pieces. */
const GAP = 0.7;

/** Cuts a slim opening through whatever is drawn, down to the page. */
export function cut(pen: CanvasRenderingContext2D, draw: () => void): void {
  pen.globalCompositeOperation = 'destination-out';
  draw();
  pen.globalCompositeOperation = 'source-over';
}

export function paintRing(pen: CanvasRenderingContext2D, scene: Scene, colors: Colors): void {
  const { view, now, blocks, free, slots, held, glow, hover, landing, chosen, peg } = scene;
  const zoom = Math.max(0, view.zoom);
  const ring = ringAt(zoom);
  const start = windowStart(view, now);
  const end = start + DAY;
  /** Half of the ring that can be seen, as an angle. */
  const half = sightOf(ring, EDGE + 20);
  const apart = smooth(zoom, 0.1, 0.5);
  const size = mix(1, 1.9, zoom);
  const up = (angle: number) => angle - Math.PI / 2;
  const at = (angle: number, radius: number) => [radius * Math.sin(angle), ring.y - radius * Math.cos(angle)] as const;

  function groove() {
    pen.beginPath();
    pen.arc(0, ring.y, ring.outer, 0, 2 * Math.PI);
    pen.arc(0, ring.y, ring.inner, 2 * Math.PI, 0, true);
  }
  /** A part of the ring with soft corners. */
  function part(from: number, to: number, inner: number, outer: number, round: number) {
    const soft = Math.min(round, (outer - inner) / 2, ((to - from) * inner) / 2);
    pen.beginPath();
    pen.arc(0, ring.y, outer, up(from + soft / outer), up(to - soft / outer));
    pen.quadraticCurveTo(...at(to, outer), ...at(to, outer - soft));
    pen.lineTo(...at(to, inner + soft));
    pen.quadraticCurveTo(...at(to, inner), ...at(to - soft / inner, inner));
    pen.arc(0, ring.y, inner, up(to - soft / inner), up(from + soft / inner), true);
    pen.quadraticCurveTo(...at(from, inner), ...at(from, inner + soft));
    pen.lineTo(...at(from, outer - soft));
    pen.quadraticCurveTo(...at(from, outer), ...at(from + soft / outer, outer));
    pen.closePath();
  }
  /** Where something lies on the ring, or nothing if it is out of sight. */
  function reach(span: Span, inset = 0): [from: number, to: number] | undefined {
    const [first, last] = [Math.max(span.start, start), Math.min(span.end, end)];
    if (first >= last) return;
    const [from, to] = [angleAt(view, first) + inset / ring.radius, angleAt(view, last) - inset / ring.radius];
    if (to < -half || from > half) return;
    // Even ten minutes are a piece that can be seen.
    const more = Math.max(0, 4 / ring.radius - (to - from)) / 2;
    return [Math.max(from - more, -half - 0.1), Math.min(to + more, half + 0.1)];
  }

  // The floor, with the light of the day on it.
  const light = pen.createConicGradient(up(angleAt(view, 0)), 0, ring.y);
  for (const [hour, color] of [[0, colors.night], [5, colors.night], [8.5, colors.day], [18, colors.day], [22.5, colors.night], [24, colors.night]] as const) light.addColorStop(hour / 24, color);
  groove();
  pen.fillStyle = light;
  pen.fill();

  // Free time is a part of the floor.
  const inset = FREE_INSET * (1 - zoom);
  const open = slots.length > 0 ? slots : free.map(({ start, end }) => ({ start: start + inset, end: end - inset }));
  // Below a piece that is still coming down it stays, so that no hole opens there.
  const coming = blocks.filter(({ key }) => landing.has(key));
  for (const span of coming.length > 0 ? [...open, ...coming].sort((a, b) => a.start - b.start).reduce<Span[]>(joined, []) : open) {
    const place = reach(span, slots.length > 0 ? GAP : 0);
    if (!place) continue;
    part(...place, ring.inner, ring.outer, 0);
    for (const [color, strong] of [[colors.pocket, 1], [colors.chosen, Math.max(glow, 0.5 * hover)]] as const) {
      pen.globalAlpha = strong;
      pen.fillStyle = color;
      if (strong > 0) pen.fill();
    }
    pen.globalAlpha = 1;
  }

  // The walls of the groove throw a soft shadow on it: the outer one from above, and the inner one below the middle.
  const [deep, drop] = [11 * size, 2.5 * size];
  for (const [from, to] of [[ring.outer - deep, ring.outer + drop], [ring.inner + deep, ring.inner - drop]] as const) {
    const [near, far] = [Math.min(from, to), Math.max(from, to)];
    const shade = pen.createRadialGradient(0, ring.y + drop, near, 0, ring.y + drop, far);
    const stops = [colors.clear, colors.haze, colors.shade];
    stops.forEach((color, i) => shade.addColorStop(from < to ? [0, 0.55, 1][i]! : 1 - [0, 0.55, 1][i]!, color));
    groove();
    pen.fillStyle = shade;
    pen.fill();
  }

  // The pieces fill the groove from edge to edge. Only what is held above it throws a shadow on the page.
  const scale = pen.getTransform().a;
  function piece(span: Span, color: string, { inner = ring.inner, outer = ring.outer, alpha = 1, lift = 0 } = {}) {
    const place = reach(span, GAP * 0.8);
    if (!place) return;
    const [grow, turn] = [2.5 * lift * size, (2.5 * lift * size) / ring.radius];
    pen.save();
    if (lift === 0) {
      groove();
      pen.clip();
    }
    part(place[0] - turn, place[1] + turn, inner - grow, outer + grow, 2.4 * size);
    pen.globalAlpha = alpha;
    pen.shadowColor = colors.drop;
    pen.shadowBlur = mix(6, 16, lift) * size * scale;
    pen.shadowOffsetY = mix(1.5, 7, lift) * size * scale;
    pen.fillStyle = color;
    pen.fill();
    pen.restore();
  }
  for (const { key, start: from, end: to, lane, lanes, event } of blocks) {
    const high = landing.get(key) ?? 0;
    // Its ticket is still on the way.
    if (held?.key === key || high > 1) continue;
    // Events at the same time lie on top of each other on the whole day, and side by side close up.
    const thick = ring.width / lanes;
    const outer = ring.outer - thick * lane * apart;
    const inner = mix(ring.inner, ring.outer - thick * (lane + 1) + (lane + 1 < lanes ? 2 * GAP : 0), apart);
    piece({ start: from, end: to }, colors[event.kind === 'phone' ? 'phonePiece' : event.kind], { inner, outer, lift: Math.max(high * high, chosen === key ? 0.35 : 0) });
  }
  if (held) piece(held, colors.life, { lift: held.lift, alpha: held.alpha });

  // Where the next ticket goes, if that is not at the pointer.
  if (peg !== undefined) paintMark(pen, scene, peg, colors.life, glow);
  if (now >= start && now <= end && dayOf(now) === 0) paintMark(pen, scene, now, colors.text);
}

/** The mark for a time: a fine needle across the ring. Close up it stands on the scale, so that a name fits beside it. */
function paintMark(pen: CanvasRenderingContext2D, { view }: Scene, time: number, color: string, alpha = 1): void {
  const zoom = Math.max(0, view.zoom);
  const ring = ringAt(zoom);
  const close = smooth(zoom, 0.25, 0.6);
  const width = 3.4;
  const [inner, outer] = [ring.inner - mix(6, 9, close), mix(ring.outer + 3, ring.inner + 11, close)];
  pen.save();
  pen.translate(0, ring.y);
  pen.rotate(angleAt(view, time));
  pen.globalAlpha = alpha;
  const needle = (more: number) => {
    pen.beginPath();
    pen.roundRect(-width / 2 - more, -outer - more, width + 2 * more, outer - inner + 2 * more, width / 2 + more);
    pen.fill();
  };
  cut(pen, () => needle(2.25));
  pen.fillStyle = color;
  needle(0);
  pen.restore();
}
