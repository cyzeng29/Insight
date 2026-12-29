import { memo, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { formatDate } from '../core/dates.ts';
import { TOP, type Measure } from '../core/ratings.ts';
import { color } from './Shape.tsx';
import { average, ENOUGH, lineParts, oneDecimal } from './series.ts';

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
const NONE = new Map<string, number>();

export const longDay = (date: string) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (date: string) => formatDate(date, { month: 'short', day: 'numeric' });

/** One line for each measure, on the same days and the same scale. A finger moves one day line across all of them. */
export function Strands({ measures, dates, numbers, day, onDay }: Props) {
  const [large, setLarge] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointer: number; x: number; y: number; before: string | null } | null>(null);
  const last = dates.length - 1;
  const at = day === null ? -1 : dates.indexOf(day);
  /** Until a day is chosen, all numbers are from the last one that was rated. Never from different days. */
  const newest = useMemo(() => dates.findLastIndex((date) => measures.some(({ id }) => numbers.get(id)?.has(date))), [dates, measures, numbers]);
  const from = at < 0 ? newest : at;
  const share = (i: number) => (PAD + (i / last) * (WIDTH - 2 * PAD)) / WIDTH;

  function dayAt(event: PointerEvent): string {
    const plot = box.current!.querySelector('.strand-plot')!.getBoundingClientRect();
    const x = ((event.clientX - plot.left) / plot.width) * WIDTH;
    return dates[Math.max(0, Math.min(last, Math.round(((x - PAD) / (WIDTH - 2 * PAD)) * last)))]!;
  }
  function end(event: PointerEvent, kept: boolean) {
    const now = gesture.current;
    // Another finger, such as a palm.
    if (now?.pointer !== event.pointerId) return;
    gesture.current = null;
    onDay(kept ? dayAt(event) : now.before);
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
        if (event.button !== 0 || gesture.current || (event.target as Element).closest('button')) return;
        gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, before: day };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const now = gesture.current;
        if (now?.pointer === event.pointerId && Math.hypot(event.clientX - now.x, event.clientY - now.y) >= SLOP) onDay(dayAt(event));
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
      {from >= 0 && (
        <p className="strand-when">{from === last ? 'Today' : formatDate(dates[from]!, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
      )}
      {measures.map((measure) => (
        <Strand
          key={measure.id}
          measure={measure}
          dates={dates}
          byDate={numbers.get(measure.id) ?? NONE}
          at={from}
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
        {[0, 0.5, 1].map((part) => (
          <span key={part} style={at >= 0 && Math.abs(share(at) - part) < 0.3 ? { visibility: 'hidden' } : undefined}>
            {part === 1 ? 'Today' : shortDay(dates[Math.round(last * part)]!)}
          </span>
        ))}
        {/* Says the day right under its line. The sheet with the page may be below the screen. */}
        {at >= 0 && (
          <b style={{ left: `${share(at) * 100}%`, transform: `translateX(${-share(at) * 100}%)` }}>
            {formatDate(dates[at]!, { weekday: 'short', month: 'short', day: 'numeric' })}
          </b>
        )}
      </div>
    </div>
  );
}

interface StrandProps {
  measure: Measure;
  dates: string[];
  byDate: Map<string, number>;
  /** The index of the day whose number is shown, or -1. */
  at: number;
  large: boolean;
  onSize: () => void;
}

function Strand({ measure, dates, byDate, at, large, onSize }: StrandProps) {
  const height = large ? LARGE : SMALL;
  const mean = useMemo(() => {
    const rated = dates.flatMap((date) => byDate.get(date) ?? []);
    return rated.length >= ENOUGH ? average(rated) : null;
  }, [dates, byDate]);
  const value = at < 0 ? undefined : byDate.get(dates[at]!);
  const ink = color(measure);

  return (
    <section className={large ? 'strand is-large' : 'strand'} style={{ '--color': ink } as CSSProperties} aria-label={measure.name}>
      <div className="strand-top">
        <button aria-expanded={large} aria-label={`${measure.name}, ${large ? 'smaller' : 'larger'}`} onClick={onSize}>
          <i className="spot" style={{ background: ink }} /> {measure.name}
        </button>
        {mean !== null && <span className="muted">average {oneDecimal(mean)}</span>}
      </div>
      <div className="strand-plot">
        <Picture name={measure.name} dates={dates} byDate={byDate} height={height} mean={mean} />
        {value !== undefined && (
          <svg className="strand-now" viewBox={`0 0 ${WIDTH} ${height}`} aria-hidden="true">
            <circle cx={xOf(at, dates.length)} cy={yOf(value, height)} r="4.5" className="strand-point" />
          </svg>
        )}
        {large && (
          <>
            <small className="strand-high">10 · {measure.high || 'high'}</small>
            <small className="strand-low">0 · {measure.low || 'low'}</small>
          </>
        )}
      </div>
      <p className="strand-number" aria-hidden="true">
        {value ?? '–'}
      </p>
    </section>
  );
}

const xOf = (i: number, count: number) => PAD + (i / (count - 1)) * (WIDTH - 2 * PAD);
const yOf = (value: number, height: number) => PAD + (1 - value / TOP) * (height - 2 * PAD);

interface PictureProps {
  name: string;
  dates: string[];
  byDate: Map<string, number>;
  height: number;
  mean: number | null;
}

/** Everything that stays the same while a finger slides across the days, so it is drawn once. */
const Picture = memo(function Picture({ name, dates, byDate, height, mean }: PictureProps) {
  const x = (i: number) => xOf(i, dates.length);
  const y = (value: number) => yOf(value, height);
  const dots = dates.flatMap((date, i) => (byDate.has(date) ? [{ i, value: byDate.get(date)! }] : []));
  const newest = dots.at(-1);
  const summary = newest
    ? `${name}: ${newest.value} on ${longDay(dates[newest.i]!)}. ${mean === null ? '' : `Average ${oneDecimal(mean)}. `}${dots.length} ${dots.length === 1 ? 'day' : 'days'} rated.`
    : `${name}: no ratings in this time.`;
  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={summary}>
      <path d={`M 0 ${y(TOP)} H ${WIDTH} M 0 ${y(0)} H ${WIDTH}`} className="strand-edge" />
      {mean !== null && <path d={`M 0 ${y(mean)} H ${WIDTH}`} className="strand-mean" />}
      {dots.map(({ i, value }) => (
        <circle key={i} cx={x(i)} cy={y(value)} r={dates.length > 40 ? 1.7 : 2.4} className="strand-dot" />
      ))}
      {lineParts(dates, byDate).map((part) => {
        const line = part.map(({ at: i, value }) => `${x(i)} ${y(value)}`).join(' L ');
        return (
          <g key={part[0]!.at}>
            <path d={`M ${x(part[0]!.at)} ${y(0)} L ${line} L ${x(part.at(-1)!.at)} ${y(0)} Z`} className="strand-wash" />
            <path d={`M ${line}`} className="strand-line" />
          </g>
        );
      })}
    </svg>
  );
});
