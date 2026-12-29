import { grooveAt, opened, placeInWeek } from '../core/record.ts';
import { DAY, type Span } from '../core/schedule.ts';
import { angleAt, dayOf, mix, pointAt, ringAt, smooth, windowStart, type Ring } from '../core/wheel.ts';
import { EDGE, FREE_INSET, NIGHT } from './DayDial.tsx';
import type { Body, Rgb, Solid } from './ringGl.ts';
import type { Colors, Scene } from './wheelPaint.ts';

/** What the ring is made of in this theme. */
export interface Material {
  floor: Rgb;
  lip: Rgb;
  bright: Rgb;
  shadow: Rgb;
  night: Rgb;
  pocket: Rgb;
  chosen: Rgb;
  work: Rgb;
  life: Rgb;
  phone: Rgb;
  close: Rgb;
  bead: Rgb;
  shade: number;
  shine: number;
}

const NAMES = {
  floor: 'floor', lip: 'lip', bright: 'bright', shadow: 'shadow', night: 'nightFloor', pocket: 'pocket', chosen: 'chosen',
  work: 'work', life: 'life', phone: 'phonePiece', close: 'phoneClose', bead: 'bead',
} as const satisfies Record<string, keyof Colors>;

/** Whatever way CSS writes a color, one drawn pixel says what it is. */
export function materialOf(colors: Colors, place: HTMLElement): Material {
  const face = document.createElement('canvas');
  face.width = face.height = 1;
  const pen = face.getContext('2d', { willReadFrequently: true })!;
  const css = getComputedStyle(place);
  const number = (name: string) => Number(css.getPropertyValue(name)) || 0;
  const read = (color: string): Rgb => {
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
    return [r! / 255, g! / 255, b! / 255];
  };
  const parts = Object.fromEntries(Object.entries(NAMES).map(([part, name]) => [part, read(colors[name])]));
  return { ...parts, shade: number('--dial-shade'), shine: number('--dial-shine') } as Material;
}

const blend = (a: Rgb, b: Rgb, part: number) => a.map((n, i) => mix(n, b[i]!, part)) as Rgb;
/** Between a piece and the walls of the track, or the next piece. */
const ROOM = 0.9;

/** Everything solid in the picture, and where it lies. */
export function bodyOf(scene: Scene, material: Material, tilt: Body['tilt']): Body {
  const { view, now, blocks, free, slots, weekday, held } = scene;
  const zoom = Math.max(0, view.zoom);
  const open = opened(view.zoom);
  const groove = grooveAt(placeInWeek(dayOf(view.time), weekday), open, true);
  const ring: Ring = open === 0 ? ringAt(zoom) : { radius: groove.radius, width: groove.width, inner: groove.radius - groove.width / 2, outer: groove.radius + groove.width / 2, y: 0 };
  const start = windowStart(view, now);
  const end = start + DAY;
  const half = ring.radius > EDGE + 20 ? Math.asin((EDGE + 20) / ring.inner) : Infinity;
  const apart = smooth(zoom, 0.1, 0.5);
  const angle = (time: number) => angleAt(view, time);
  const solids: Solid[] = [];
  function add(form: Solid['form'], span: Span, color: Rgb, { inset = 0, inner = ring.inner + ROOM, outer = ring.outer - ROOM, alpha = 1, lift = 0 } = {}) {
    const [first, last] = [Math.max(span.start, start), Math.min(span.end, end)];
    if (first >= last) return;
    let [from, to] = [angle(first) + inset / ring.radius, angle(last) - inset / ring.radius];
    // Even ten minutes are a piece that can be seen.
    const least = 3 / ring.radius;
    if (to - from < least) [from, to] = [(from + to - least) / 2, (from + to + least) / 2];
    // The night goes on over the place where the ring is joined.
    if (form === 'night') [from, to] = [from - 0.5 / ring.radius, to + 0.5 / ring.radius];
    if (to < -half || from > half) return;
    solids.push({ form, from: Math.max(from, -half - 0.1), to: Math.min(to, half + 0.1), inner, outer, color, alpha, lift });
  }

  for (let day = dayOf(start) - 1; day <= dayOf(end); day++) add('night', { start: day * DAY + NIGHT.start, end: day * DAY + NIGHT.end }, material.night, { inner: ring.inner, outer: ring.outer });
  const inset = FREE_INSET * (1 - zoom);
  const lights = blend(material.pocket, material.chosen, scene.glow);
  if (slots.length === 0) for (const span of free) add('pocket', { start: span.start + inset, end: span.end - inset }, blend(material.pocket, material.chosen, 0.45 * scene.hover));
  for (const span of slots) add('pocket', span, lights, { inset: ROOM });
  if (scene.peg !== undefined) add('piece', { start: scene.peg, end: scene.peg + 3 }, material.life, { alpha: scene.glow, inner: ring.inner + ring.width * 0.2, outer: ring.outer - ring.width * 0.2 });
  for (const { key, start: from, end: to, lane, lanes, event } of blocks) {
    const high = scene.landing.get(key) ?? 0;
    // Its ticket is still on the way.
    if (held?.key === key || high > 1) continue;
    // Events at the same time lie on top of each other on the whole day, and side by side close up.
    const thick = ring.width / lanes;
    const outer = ring.outer - ROOM - thick * lane * apart;
    const inner = mix(ring.inner + ROOM, ring.outer - thick * (lane + 1) + (lane + 1 < lanes ? 0 : ROOM), apart);
    const color = event.kind === 'phone' ? blend(material.phone, material.close, apart) : material[event.kind];
    add(event.kind === 'phone' ? 'ribbed' : 'piece', { start: from, end: to }, color, { inset: ROOM * 0.6, inner, outer, lift: Math.max(high * high, scene.chosen === key ? 0.35 : 0) });
  }
  if (held) add('piece', held, material.life, { inset: ROOM * 0.6, lift: held.lift, alpha: held.alpha });

  const line = smooth(zoom, 0.3, 0.6);
  const spot = pointAt(ring, angle(now), mix(ring.radius, ring.inner - 4, line));
  return {
    ...material,
    ring, solids, tilt,
    bead: now >= start && now <= end ? { ...spot, size: mix(6.6, 4.6, line), color: material.bead } : undefined,
    close: zoom,
    fade: smooth(zoom, 0, 0.12),
    alpha: 1 - smooth(open, 0.04, 0.3),
  };
}
