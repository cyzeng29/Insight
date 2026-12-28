import { useRef, useState, type PointerEvent } from 'react';
import type { Answer } from '../core/lived.ts';
import { DAY, type DayPlan, type Occurrence } from '../core/schedule.ts';
import { formatBlock } from '../core/words.ts';
import { COLORS, labels, VIEW } from './DayDial.tsx';

/** One unit is one pixel on a 393 px wide iPhone. */
const PLANNED = { radius: 132, width: 5 };
const LIVED = { radius: 107, width: 28 };

function point(minutes: number, radius: number): [number, number] {
  const angle = (minutes / DAY) * 2 * Math.PI;
  return [radius * Math.sin(angle), -radius * Math.cos(angle)];
}
function arc(start: number, end: number, radius: number): string {
  const stop = Math.min(end, start + DAY - 1);
  return `M${point(start, radius)}A${radius} ${radius} 0 ${stop - start > DAY / 2 ? 1 : 0} 1 ${point(stop, radius)}`;
}

/** A dashed line around what stayed a plan. */
function outline(start: number, end: number): string {
  const [out, inn] = [PLANNED.radius + 7, PLANNED.radius - 7];
  const large = end - start > DAY / 2 ? 1 : 0;
  return `${arc(start, end, out)}L${point(end, inn)}A${inn} ${inn} 0 ${large} 0 ${point(start, inn)}Z`;
}

interface Props {
  plan: DayPlan;
  /** What can be asked about, and the answers so far. */
  asked: Occurrence[];
  answers: Map<string, Answer>;
  /** When something was written, in minutes after midnight. */
  pages: number[];
  closed: boolean;
  onMove: (one: Occurrence, start: number) => void;
}

/** Two rings: the thin one is the plan, and the thick one is the day. A piece of the day can be dragged to where it was. */
export function ClosingRing({ plan, asked, answers, pages, closed, onMove }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: number; key: string; from: number; by: number } | null>(null);

  const minutesAt = ({ clientX, clientY }: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    return (Math.atan2(clientX - box.left - box.width / 2, box.top + box.height / 2 - clientY) / (2 * Math.PI)) * DAY;
  };
  const startOf = (one: Occurrence) => answers.get(one.eventId)?.start ?? one.start;
  /** How far it was dragged, but not out of the day. */
  const shifted = (one: Occurrence) => Math.max(0, Math.min(DAY - 15, startOf(one) + (drag?.key === one.eventId ? drag.by : 0)));

  const onDown = (event: PointerEvent, one: Occurrence) => {
    if (drag) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id: event.pointerId, key: one.eventId, from: minutesAt(event), by: 0 });
  };
  const onDrag = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    // The shorter way round, also across midnight.
    const by = ((minutesAt(event) - drag.from + DAY * 1.5) % DAY) - DAY / 2;
    setDrag({ ...drag, by });
  };
  const onUp = (event: PointerEvent, one: Occurrence) => {
    if (drag?.id !== event.pointerId) return;
    if (event.type === 'pointerup' && Math.abs(drag.by) > 7) onMove(one, shifted(one));
    setDrag(null);
  };

  const gone = (one: Occurrence) => answers.get(one.eventId)?.state === 'slipped';
  const names = labels(plan.blocks.map((one) => ({ text: one.title, color: gone(one) ? 'var(--muted)' : COLORS[one.kind], at: (one.start + one.end) / 2 })));
  const said = (one: Occurrence) => `${one.title}, ${formatBlock(one)}, ${answers.get(one.eventId)?.state ?? 'not said yet'}`;
  return (
    <svg
      ref={svg}
      className={`ring${closed ? ' is-closed' : ''}`}
      viewBox={`${-VIEW.width / 2} ${-VIEW.height / 2} ${VIEW.width} ${VIEW.height}`}
      role="img"
      aria-label={`The thin ring is the plan, the thick ring is the day. ${asked.map(said).join('. ')}.`}
    >
      <circle className="ring-track" r={PLANNED.radius} />
      <circle className="ring-close" r={PLANNED.radius} pathLength="1" transform="rotate(-90)" />
      <circle className="ring-day" r={LIVED.radius} strokeWidth={LIVED.width} />
      {plan.blocks.map((one) => (
        <g key={`${one.eventId}-${one.start}`}>
          <path d={arc(one.start, one.end, PLANNED.radius)} stroke={COLORS[one.kind]} strokeWidth={PLANNED.width} opacity={gone(one) ? 0.6 : undefined} />
          {gone(one) && <path className="ring-slipped" d={outline(one.start - 9, one.end + 9)} />}
        </g>
      ))}
      {asked.map((one) => {
        const answer = answers.get(one.eventId);
        const d = arc(one.start, one.end, LIVED.radius);
        if (!answer) return <path key={one.eventId} className="ring-open" d={d} strokeWidth={LIVED.width} stroke={COLORS[one.kind]} />;
        if (answer.state === 'slipped') return null;
        const held = drag?.key === one.eventId;
        return (
          <g key={one.eventId} className={held ? 'ring-piece is-held' : 'ring-piece'} style={{ transform: `rotate(${((shifted(one) - one.start) / DAY) * 360}deg)` }}>
            <path d={d} pathLength="1" stroke={COLORS[one.kind]} strokeWidth={LIVED.width} />
            {/* Wider than it looks, for a finger. */}
            <path
              className="ring-grip"
              d={d}
              onPointerDown={(event) => onDown(event, one)}
              onPointerMove={onDrag}
              onPointerUp={(event) => onUp(event, one)}
              onPointerCancel={(event) => onUp(event, one)}
            />
          </g>
        );
      })}
      {pages.map((at) => (
        <path key={at} className="ring-written" d={arc(at - 7, at + 7, LIVED.radius)} strokeWidth={LIVED.width} />
      ))}
      {names.map(({ text, color, x, y, anchor }) => (
        <text key={`${text}${x}`} x={x} y={y} textAnchor={anchor} fill={color} className="dial-name">
          {text}
        </text>
      ))}
    </svg>
  );
}
