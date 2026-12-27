import { useState } from 'react';
import type { Measure } from '../core/ratings.ts';
import { chance } from '../core/sky.ts';
import { angleOf, color, HUB, Petal, place } from './Flower.tsx';

/** How a day was, as a flower pressed in its page: the same petals as in the check-in. Each day lies a little differently. */
export function PressedFlower({ measures, values, date }: { measures: Measure[]; values?: Map<string, number>; date: string }) {
  if (!values || !measures.some(({ id }) => values.has(id))) return null;
  const lean = (chance(Number(date.replaceAll('-', '')) % 9973) - 0.5) * 44;
  return (
    <svg className="pressed" viewBox="-146 -146 292 292" aria-hidden="true">
      <g transform={`rotate(${lean})`}>
        <path className="stem" d="M 0 10 C 6 60 -14 100 10 156" strokeWidth="5" />
        <path className="leaf" d="M -2 96 C 20 70 44 76 58 92 C 40 104 18 108 -2 96 Z" />
        {/* Closer to the middle than in the check-in, where the numbers need the room. */}
        {measures.map((measure, i) => {
          const angle = angleOf(i, measures.length);
          const value = values.get(measure.id);
          const [x, y] = place(angle, 24);
          return value === undefined ? (
            <circle key={measure.id} className="bud" cx={x} cy={y} r="8" strokeWidth="4" />
          ) : (
            <g key={measure.id} transform={`rotate(${angle}) translate(0 ${HUB - 14}) rotate(${-angle})`}>
              <Petal angle={angle} value={value} measure={measure} />
            </g>
          );
        })}
        <circle className="heart" r="13" />
      </g>
    </svg>
  );
}

/** The flower at the foot of an entry. A tap says what it stands for. */
export function PressedDay(day: { measures: Measure[]; values: Map<string, number>; date: string }) {
  const [open, setOpen] = useState(false);
  const rated = day.measures.filter(({ id }) => day.values.has(id));
  if (rated.length === 0) return null;
  return (
    <button className="pressed-day" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="pressed-words">
        <em>{open ? 'One petal for each thing you rated. The longer, the higher.' : 'This day, pressed'}</em>
        {open && (
          <span className="pressed-list">
            {rated.map((measure) => (
              <span key={measure.id}>
                <i className="spot" style={{ background: color(measure) }} /> {measure.name} <b>{day.values.get(measure.id)}</b>
              </span>
            ))}
          </span>
        )}
      </span>
      <PressedFlower {...day} />
    </button>
  );
}
