import type { Measure } from '../core/ratings.ts';

/** The day as a flower: one petal for each measure, as long as its number. One unit is one pixel on a 393 px wide iPhone. */

export const VIEW = 353;
/** Where a petal begins, how far one point reaches, and the ring with the names. */
export const HUB = 46;
export const STEP = 9.6;
export const RIM = { middle: 160, width: 26 };

/** The direction of a petal, in degrees. The first one points up. */
export const angleOf = (i: number, count: number): number => (i * 360) / count;

export function place(angle: number, radius: number): [x: number, y: number] {
  const turn = (angle * Math.PI) / 180;
  return [radius * Math.sin(turn), -radius * Math.cos(turn)];
}

export const color = (measure: Pick<Measure, 'slot'>): string => `var(--m${measure.slot})`;

/** One unit long, pointing up. It is stretched to its size, so that it can open and close smoothly. */
export const PETAL = 'M 0 0 C -0.34 -0.18 -1.12 -0.52 -0.94 -0.78 C -0.8 -0.96 -0.3 -1 0 -1 C 0.3 -1 0.8 -0.96 0.94 -0.78 C 1.12 -0.52 0.34 -0.18 0 0 Z';
const VEINS = 'M 0 -0.06 L 0 -0.86 M 0 -0.3 Q -0.3 -0.45 -0.48 -0.68 M 0 -0.3 Q 0.3 -0.45 0.48 -0.68';

/** A short petal is narrow too, or a low number would look like a squashed stub. */
export const petalWidth = (length: number): number => Math.min(30, 6 + length * 0.26, length * 0.42);

interface PetalProps {
  angle: number;
  /** Undefined is a closed bud. */
  value?: number;
  measure: Pick<Measure, 'slot'>;
}

export function Petal({ angle, value, measure }: PetalProps) {
  const length = Math.max(value ?? 0, 0.001) * STEP;
  return (
    <g className="petal" style={{ transform: `rotate(${angle}deg) translateY(${-HUB}px) scale(${petalWidth(length)}, ${length})` }} fill={color(measure)}>
      <path d={PETAL} />
      <path d={VEINS} className="veins" />
    </g>
  );
}

/** The flower on its own, for cards. The numbers are written beside it. */
export function Flower({ measures, values }: { measures: Measure[]; values: Map<string, number> }) {
  return (
    <svg className="flower" viewBox="-146 -146 292 292" aria-hidden="true">
      {[HUB, HUB + 5 * STEP, HUB + 10 * STEP].map((r) => (
        <circle key={r} r={r} className="flower-line" />
      ))}
      {measures.map((measure, i) => {
        const angle = angleOf(i, measures.length);
        const value = values.get(measure.id);
        const [x, y] = place(angle, HUB);
        return (
          <g key={measure.id}>
            <Petal angle={angle} value={value} measure={measure} />
            {value === undefined ? (
              <circle cx={x} cy={y} r="11" fill="none" stroke={color(measure)} strokeWidth="5" />
            ) : (
              // Small, or it would hide a short petal.
              <circle cx={x} cy={y} r={value === 0 ? 5 : 3} fill={color(measure)} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
