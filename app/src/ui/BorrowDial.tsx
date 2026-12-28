import type { Laid } from '../core/borrow.ts';
import { DAY, type DayPlan, type Occurrence } from '../core/schedule.ts';
import { formatTime } from '../core/words.ts';
import { COLORS, EDGE, shorten, VIEW } from './DayDial.tsx';

/** The middle of the ring, and half its width. */
const R = 118;
const HALF = 13;
/** The ring is drawn smaller than on Today, so that the names beside it have room. */
const SMALL = 0.8;
const HEIGHT = 256;
const point = (minutes: number, radius: number): [number, number] => {
  const angle = (minutes / DAY) * 2 * Math.PI;
  return [radius * Math.sin(angle), -radius * Math.cos(angle)];
};
/** The outline of a piece of the ring, `out` wider on both sides. */
function piece(start: number, end: number, out = 0): string {
  const stop = Math.min(end, start + DAY - 1);
  const large = stop - start > DAY / 2 ? 1 : 0;
  const [outer, inner] = [R + HALF + out, R - HALF - out];
  return `M ${point(start, outer)} A ${outer} ${outer} 0 ${large} 1 ${point(stop, outer)} L ${point(stop, inner)} A ${inner} ${inner} 0 ${large} 0 ${point(start, inner)} Z`;
}

interface Props {
  /** What is planned on the coming day. */
  plan: DayPlan;
  laid: Laid[];
  kept: Occurrence[];
  /** The coming day. */
  title: string;
  /** The good one. */
  from: string;
  onToggle: (one: Occurrence) => void;
}

/** The coming day, with the good one lying over it. The list below says and does the same. */
export function BorrowDial({ plan, laid, kept, title, from, onToggle }: Props) {
  const names = laid.map(({ one, taken }) => {
    const [far, y] = point((one.start + Math.min(one.end, DAY)) / 2, (R + HALF + 17) * SMALL);
    const anchor = far > 40 ? 'start' : far < -40 ? 'end' : 'middle';
    return { id: one.eventId, text: shorten(one.title, anchor === 'middle' ? 150 : EDGE - Math.abs(far)), x: far, y, anchor, taken } as const;
  });
  return (
    <div className="dial borrow-dial" role="img" aria-label={`${title} with ${from}. ${laid.map(({ one, taken }) => `${one.title}, ${formatTime(one.start)}, ${taken ?? 'fits'}`).join('. ')}`}>
      <svg viewBox={`${-VIEW.width / 2} ${-HEIGHT / 2} ${VIEW.width} ${HEIGHT}`}>
        <g transform={`scale(${SMALL})`}>
          <circle r={R} className="borrow-ring" />
          {plan.blocks.map((block) => (
            <path key={`${block.eventId} ${block.start}`} d={piece(block.start, block.end)} fill={COLORS[block.kind]} opacity="0.5" />
          ))}
          {['12a', '6a', '12p', '6p'].map((text, i) => (
            <text key={text} x={point(i * 360, 86)[0]} y={point(i * 360, 86)[1]} className="dial-hour">
              {text}
            </text>
          ))}
          <g className="borrow-over">
            {laid.map(({ one, taken }) => (
              <path
                key={one.eventId}
                d={piece(one.start + 4, Math.min(one.end, DAY) - 4, 3)}
                className={taken ? 'is-taken' : kept.includes(one) ? 'is-kept' : undefined}
                onClick={taken ? undefined : () => onToggle(one)}
              />
            ))}
          </g>
        </g>
        {names.map(({ id, text, x, y, anchor, taken }) => (
          <text key={id} x={x} y={y} textAnchor={anchor} fill={taken ? 'var(--muted)' : 'var(--life)'} className="dial-name">
            {text}
          </text>
        ))}
      </svg>
      <div className="dial-center">
        <p className="borrow-title">{title}</p>
        <p className="muted small">with {from}</p>
      </div>
    </div>
  );
}
