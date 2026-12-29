import { mix } from '../core/wheel.ts';
import type { Colors, Scene } from './wheelPaint.ts';

/** Things that change softly while the wheel is looked at. */
export interface Soft {
  /** How far out each corner of the shape above the time is, by measure. */
  shape: Map<string, number>;
}
export const freshSoft = (): Soft => ({ shape: new Map() });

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
