import type { Turn } from '../core/story.ts';
import { DAY } from '../core/schedule.ts';
import { smoothstep } from '../core/grains.ts';
import { ink, isLight, themeColors, type Color } from './colors.ts';

/** A week as a record: every day is a groove on the same 24-hour face, Monday inside. The wheel cuts them one by one. */

export const RECORD = { size: 353, inner: 58, step: 14.6, width: 10.6 };
const OUTER = RECORD.inner + 6 * RECORD.step + RECORD.width / 2;
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export interface RecordColors {
  at: (name: string) => Color;
  page: Color;
}
export function recordColors(): RecordColors {
  const at = themeColors();
  return { at, page: at(isLight() ? 'ink' : 'paper') };
}

/** A canvas of `size` units, sharp on this screen, with 0, 0 in the middle. */
export function penFor(canvas: HTMLCanvasElement, width: number, height = width): CanvasRenderingContext2D {
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(3, devicePixelRatio);
  const [wide, high] = [Math.round((canvas.clientWidth || box.width) * ratio), Math.round((canvas.clientHeight || box.height) * ratio)];
  if (canvas.width !== wide || canvas.height !== high) [canvas.width, canvas.height] = [wide, high];
  const pen = canvas.getContext('2d')!;
  pen.setTransform(wide / width, 0, 0, high / height, wide / 2, high / 2);
  pen.clearRect(-width / 2, -height / 2, width, height);
  return pen;
}

/** `at`: how many days have been cut, from 0 to 7. `plain` is for a small picture. */
export function paintRecord(pen: CanvasRenderingContext2D, turns: Turn[], at: number, { at: color, page }: RecordColors, plain = false): void {
  const now = at >= 7 ? 0 : at % 1;
  const day = Math.min(6, Math.floor(at));
  const rest = smoothstep(6.55, 7, at);
  const angle = (minutes: number) => (minutes / DAY - now) * 2 * Math.PI - Math.PI / 2;
  const radius = (ring: number) => RECORD.inner + ring * RECORD.step;
  const arc = (ring: number, from: number, to: number, style: string, width: number) => {
    if (to <= from) return;
    pen.beginPath();
    if (to - from >= DAY) pen.arc(0, 0, radius(ring), 0, 2 * Math.PI);
    else pen.arc(0, 0, radius(ring), angle(from), angle(to));
    pen.lineWidth = width;
    pen.strokeStyle = style;
    pen.stroke();
  };
  const spot = (minutes: number, r: number): [number, number] => [Math.cos(angle(minutes)) * r, Math.sin(angle(minutes)) * r];
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';

  turns.forEach(({ blocks, pages }, ring) => {
    const cut = Math.max(0, Math.min(1, at - ring)) * DAY;
    arc(ring, 0, DAY, ink(color('text'), 0.06), 1);
    arc(ring, 0, cut, ink(color('text'), 0.09), RECORD.width);
    for (const { start, end, kind } of blocks) {
      if (start >= cut) continue;
      const tint = color(kind === 'phone' ? 'muted' : kind);
      // What is under the needle glows, and calms down after it has passed.
      const glow = ring === day && at < 7 ? 1 - smoothstep(end, end + 200, cut) : 0;
      if (glow > 0) arc(ring, start, Math.min(end, cut), ink(tint, 0.28 * glow), RECORD.width + 9);
      if (kind === 'phone') pen.setLineDash([3, 2.5]);
      arc(ring, start, Math.min(end, cut), ink(tint, 1), RECORD.width);
      pen.setLineDash([]);
    }
    for (const minutes of pages) {
      const grown = smoothstep(0, 90, cut - minutes);
      if (grown === 0) continue;
      const [x, y] = spot(minutes, radius(ring));
      for (const [r, tint] of [[6.6, color('bg')], [4.6, page]] as const) {
        pen.beginPath();
        pen.arc(x, y, r * (grown + 0.5 * Math.sin(grown * Math.PI)), 0, 2 * Math.PI);
        pen.fillStyle = ink(tint, 1);
        pen.fill();
      }
    }
  });
  if (plain) return;

  // The hours go around with the wheel.
  pen.font = "400 10.5px 'DM Sans', sans-serif";
  ['12a', '6a', '12p', '6p'].forEach((text, i) => {
    const [x, y] = spot((i * DAY) / 4, OUTER + 15);
    // They leave room for the needle.
    pen.fillStyle = ink(color('muted'), at < 7 ? Math.min(1, smoothstep(12, 34, Math.hypot(x, y + OUTER + 15)) + rest) : 1);
    pen.fillText(text, x, y);
  });
  // The names of the days, once the wheel has come to rest at midnight.
  if (rest > 0) {
    pen.font = "600 8.5px 'DM Sans', sans-serif";
    LETTERS.forEach((letter, ring) => {
      pen.fillStyle = ink(color('bg'), rest);
      pen.beginPath();
      pen.arc(0, -radius(ring), 6.8, 0, 2 * Math.PI);
      pen.fill();
      pen.fillStyle = ink(color('muted'), rest);
      pen.fillText(letter, 0, -radius(ring) + 0.5);
    });
  }
  // The needle, on the groove of the day.
  const needle = 1 - rest;
  if (needle > 0 && at < 7) {
    const ring = day + smoothstep(0.9, 1, at - day) * (day < 6 ? 1 : 0);
    pen.strokeStyle = pen.fillStyle = ink(color('text'), needle);
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.moveTo(0, -OUTER - 7);
    pen.lineTo(0, -radius(ring));
    pen.stroke();
    pen.beginPath();
    pen.arc(0, -radius(ring), 3.4, 0, 2 * Math.PI);
    pen.fill();
    pen.beginPath();
    pen.moveTo(-5, -OUTER - 14);
    pen.lineTo(5, -OUTER - 14);
    pen.lineTo(0, -OUTER - 6);
    pen.fill();
  }
}
