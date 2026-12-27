import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { formatDate } from '../core/dates.ts';
import { smooth } from '../core/patterns.ts';
import { TOP, type Measure } from '../core/ratings.ts';
import { color } from './Flower.tsx';
import { average, oneDecimal, stretches } from './series.ts';

interface Props {
  measures: Measure[];
  dates: string[];
  /** The numbers of each measure by date, also from before the first date. */
  numbers: Map<string, Map<string, number>>;
  day: string | null;
  onDay: (day: string | null) => void;
}

const WIDTH = 300;
/** Room for a dot at the edge. */
const PAD = 5;
const SMALL = 58;
const LARGE = 150;
const SLOP = 6;

export const longDay = (date: string) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (date: string) => formatDate(date, { month: 'short', day: 'numeric' });

/** One line for each measure, on the same days and the same scale. A finger moves one day line across all of them. */
export function Strands({ measures, dates, numbers, day, onDay }: Props) {
  const [large, setLarge] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; before: string | null } | null>(null);
  const last = dates.length - 1;
  const at = day === null ? -1 : dates.indexOf(day);
  const share = (i: number) => (PAD + (i / last) * (WIDTH - 2 * PAD)) / WIDTH;

  function dayAt(event: PointerEvent): string {
    const plot = box.current!.querySelector('.strand-plot')!.getBoundingClientRect();
    const x = ((event.clientX - plot.left) / plot.width) * WIDTH;
    return dates[Math.max(0, Math.min(last, Math.round(((x - PAD) / (WIDTH - 2 * PAD)) * last)))]!;
  }
  function end(event: PointerEvent, kept: boolean) {
    const now = gesture.current;
    gesture.current = null;
    if (now) onDay(kept ? dayAt(event) : now.before);
  }

  const said = (date: string) => {
    const rated = measures.flatMap(({ id, name }) => (numbers.get(id)?.has(date) ? [`${name} ${numbers.get(id)!.get(date)}`] : []));
    return `${longDay(date)}. ${rated.join(', ') || 'Not rated'}`;
  };

  return (
    <div
      ref={box}
      className="strands"
      onPointerDown={(event) => {
        if (event.button !== 0 || (event.target as Element).closest('button')) return;
        gesture.current = { x: event.clientX, y: event.clientY, before: day };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const now = gesture.current;
        if (now && Math.hypot(event.clientX - now.x, event.clientY - now.y) >= SLOP) onDay(dayAt(event));
      }}
      onPointerUp={(event) => end(event, true)}
      onPointerCancel={(event) => end(event, false)}
    >
      {/* The day line for VoiceOver and the keyboard. */}
      <input
        type="range"
        className="hidden-input"
        aria-label="Day"
        min={0}
        max={last}
        value={at < 0 ? last : at}
        aria-valuetext={said(dates[at < 0 ? last : at]!)}
        onChange={(event) => onDay(dates[Number(event.target.value)]!)}
      />
      {measures.map((measure) => (
        <Strand
          key={measure.id}
          measure={measure}
          dates={dates}
          byDate={numbers.get(measure.id) ?? new Map()}
          at={at}
          large={large === measure.id}
          onSize={() => setLarge((now) => (now === measure.id ? undefined : measure.id))}
        />
      ))}
      {at >= 0 && (
        <div className="day-line" aria-hidden="true">
          <i style={{ left: `${share(at) * 100}%` }} />
        </div>
      )}
      <div className="strand-axis" aria-hidden="true">
        <span>{shortDay(dates[0]!)}</span>
        <span>{shortDay(dates[Math.round(last / 2)]!)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

interface StrandProps {
  measure: Measure;
  dates: string[];
  byDate: Map<string, number>;
  /** The index of the chosen day, or -1. */
  at: number;
  large: boolean;
  onSize: () => void;
}

function Strand({ measure, dates, byDate, at, large, onSize }: StrandProps) {
  const height = large ? LARGE : SMALL;
  const x = (i: number) => PAD + (i / (dates.length - 1)) * (WIDTH - 2 * PAD);
  const y = (value: number) => PAD + (1 - value / TOP) * (height - 2 * PAD);
  const dots = dates.flatMap((date, i) => (byDate.has(date) ? [{ i, value: byDate.get(date)! }] : []));
  // One day has no average.
  const mean = dots.length > 1 ? average(dots.map(({ value }) => value)) : null;
  const newest = dots.at(-1);
  const pointed = at < 0 ? newest : dots.find(({ i }) => i === at);
  const parts = stretches(smooth(dates, byDate));
  const ink = color(measure);
  const summary = newest
    ? `${measure.name}: ${newest.value} on ${longDay(dates[newest.i]!)}. ${mean === null ? '' : `Average ${oneDecimal(mean)}. `}${dots.length} ${dots.length === 1 ? 'day' : 'days'} rated.`
    : `${measure.name}: no ratings in this time.`;

  return (
    <section className={large ? 'strand is-large' : 'strand'} style={{ '--color': ink } as CSSProperties} aria-label={measure.name}>
      <div className="strand-top">
        <button aria-expanded={large} aria-label={`${measure.name}, ${large ? 'smaller' : 'larger'}`} onClick={onSize}>
          <i className="spot" style={{ background: ink }} /> {measure.name}
        </button>
        {mean !== null && <span className="muted">average {oneDecimal(mean)}</span>}
      </div>
      <div className="strand-plot">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={summary}>
          <path d={`M 0 ${y(TOP)} H ${WIDTH} M 0 ${y(0)} H ${WIDTH}`} className="strand-edge" />
          {mean !== null && <path d={`M 0 ${y(mean)} H ${WIDTH}`} className="strand-mean" />}
          {dots.map(({ i, value }) => (
            <circle key={i} cx={x(i)} cy={y(value)} r={dates.length > 40 ? 1.7 : 2.4} className="strand-dot" />
          ))}
          {parts.map((part) => {
            const line = part.map(({ at: i, value }) => `${x(i)} ${y(value)}`).join(' L ');
            return (
              <g key={part[0]!.at}>
                <path d={`M ${x(part[0]!.at)} ${y(0)} L ${line} L ${x(part.at(-1)!.at)} ${y(0)} Z`} className="strand-wash" />
                <path d={`M ${line}`} className="strand-line" />
              </g>
            );
          })}
          {pointed && <circle cx={x(pointed.i)} cy={y(pointed.value)} r="4.5" className="strand-point" />}
        </svg>
        {large && (
          <>
            <small className="strand-high">10 · {measure.high || 'high'}</small>
            <small className="strand-low">0 · {measure.low || 'low'}</small>
          </>
        )}
      </div>
      <p className="strand-number" aria-hidden="true">
        {pointed?.value ?? '–'}
      </p>
    </section>
  );
}
