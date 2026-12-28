import { useId, type CSSProperties, type ReactNode } from 'react';
import { leavesOf, TOP, type Measure } from '../core/ratings.ts';

/** A day as a skill chart: one corner for each measure, further out for a higher number. One unit is one pixel on a 393 px wide iPhone. */

export const VIEW = { width: 353, height: 352 };
/** Where 0 is, and how far one point reaches. 0 is not the middle, or low corners would lie on top of each other. */
export const HUB = 16;
export const STEP = 10.4;
const RIM = HUB + TOP * STEP;

/** The direction of a corner, in degrees. The first one points up. */
export const angleOf = (i: number, count: number): number => (i * 360) / count;

export function place(angle: number, radius: number): [x: number, y: number] {
  const turn = (angle * Math.PI) / 180;
  return [radius * Math.sin(turn), -radius * Math.cos(turn)];
}

export const color = (measure: Pick<Measure, 'slot'>): string => `var(--m${measure.slot})`;

export const cornerOf = (i: number, count: number, value: number) => place(angleOf(i, count), HUB + value * STEP);

/** The line around these numbers. One that is missing is passed over. */
export function around(values: (number | undefined)[]): string {
  const points = values.flatMap((value, i) => (value === undefined ? [] : [cornerOf(i, values.length, value).map((n) => n.toFixed(2)).join(' ')]));
  return points.length > 1 ? `M ${points.join(' L ')} Z` : '';
}

/** The web behind a shape. */
export function Web({ count, rings = [2, 4, 6, 8, 10] }: { count: number; rings?: number[] }) {
  return (
    <g className="web">
      {rings.map((n) => (
        <path key={n} d={around(Array<number>(count).fill(n))} className={n === TOP ? 'web-edge' : undefined} />
      ))}
      {Array.from({ length: count }, (_, i) => {
        const [x, y] = place(angleOf(i, count), RIM);
        return <path key={i} d={`M 0 0 L ${x} ${y}`} />;
      })}
    </g>
  );
}

/** A piece of clear, colored glass: the color, the light that falls on its upper half, and a bright edge. */
export function Glass({ d }: { d?: string }) {
  const id = useId();
  return (
    <g className="shape-glass">
      <linearGradient id={`${id}c`} x1="0" y1="0" x2="0.5" y2="1">
        <stop offset="0" className="shape-from" />
        <stop offset="1" className="shape-to" />
      </linearGradient>
      <linearGradient id={`${id}l`} x1="0.2" y1="0" x2="0.55" y2="0.8">
        <stop offset="0" stopColor="white" stopOpacity="0.42" />
        <stop offset="0.5" stopColor="white" stopOpacity="0.08" />
        <stop offset="0.51" stopColor="white" stopOpacity="0" />
      </linearGradient>
      <path d={d} data-shape fill={`url(#${id}c)`} className="shape-edge" />
      <path d={d} data-shape fill={`url(#${id}l)`} />
    </g>
  );
}

const LEAF = 'M 0 0 C -6.5 -4 -8 -13 2.5 -21 C 7.5 -13 6 -5 0 0 Z';

/** Up to two leaves on a corner that points up. They grow when `count` goes up. */
export function Leaves({ count, size = 1 }: { count: number; size?: number }) {
  return [1, -1].map((side, i) => (
    <g key={side} transform={`rotate(${side * 58}) scale(${side * size} ${size})`}>
      <g className="shape-leaf" data-on={i < count || undefined}>
        <path d={LEAF} />
        <path d="M 0 -2 Q 0.5 -10 2 -17" className="shape-leaf-line" />
      </g>
    </g>
  ));
}

interface ShapeProps {
  measures: Measure[];
  values: Map<string, number>;
  /** What is usual before this day. Without it, nothing is compared. */
  usual?: Map<string, number>;
}

/** The shape on its own, for cards. The numbers are written beside it. */
export function Shape({ measures, values, usual }: ShapeProps) {
  const all = measures.map(({ id }) => values.get(id));
  const count = measures.length;
  if (count < 3) {
    return (
      <svg className="shape-small" viewBox="-136 -136 272 272" aria-hidden="true">
        {all.map((value, i) => (
          <g key={i} transform={`translate(0 ${(i - (count - 1) / 2) * 80})`} className="shape-bar">
            <path d="M -110 0 H 110" />
            {value !== undefined && <path d={`M -110 0 h ${22 * value + 0.1}`} className="shape-bar-on" />}
          </g>
        ))}
      </svg>
    );
  }
  const rated = all.filter((value) => value !== undefined).length;
  return (
    <svg className="shape-small" viewBox="-136 -136 272 272" aria-hidden="true">
      <Web count={count} rings={[5, 10]} />
      {rated > 1 && <Glass d={around(all)} />}
      {measures.map((measure, i) => {
        const value = all[i];
        const leaves = leavesOf(measure, value, usual?.get(measure.id));
        if (value === undefined || (rated > 2 && leaves === 0)) return null;
        return (
          <g key={measure.id} transform={`translate(${cornerOf(i, count, value).join(' ')}) rotate(${angleOf(i, count)})`}>
            <Leaves count={leaves} size={1.9} />
            {rated < 3 && <circle r="9" className="shape-dot" />}
          </g>
        );
      })}
    </svg>
  );
}

/** The large shape, with a name at each corner. What is drawn has its middle at 0. */
export function Stage({ children, corners, label }: { children: ReactNode; corners: ReactNode; label?: string }) {
  const { width, height } = VIEW;
  return (
    <div className="shape">
      <svg viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        {children}
      </svg>
      {corners}
    </div>
  );
}

/** Half as wide as the room for a name. */
const NAME = 42;

/** The name and the number at a corner, outside of the web. */
export function Corner({ i, count, name, active, children }: { i: number; count: number; name: string; active?: boolean; children?: ReactNode }) {
  const [x, y] = place(angleOf(i, count), RIM);
  const side = Math.abs(x) < 1 ? 0 : Math.sign(x);
  const above = y < 40;
  const left = Math.max(-VIEW.width / 2 + NAME, Math.min(VIEW.width / 2 - NAME, x + side * 24));
  // Room for a corner that is all the way out, with its leaves.
  const top = above ? y - 17 : y + (side === 0 ? 20 : 22);
  const style: CSSProperties = { left: `${50 + (left / VIEW.width) * 100}%`, top: `${50 + (top / VIEW.height) * 100}%` };
  return (
    <p className="corner" style={style} data-above={above || undefined} data-active={active || undefined} data-corner={i} aria-hidden="true">
      <span>{name}</span>
      <b>{children}</b>
    </p>
  );
}
