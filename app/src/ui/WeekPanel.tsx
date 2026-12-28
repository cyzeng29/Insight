import type { CSSProperties, RefObject } from 'react';
import type { DayHours } from '../core/balance.ts';
import { formatDate } from '../core/dates.ts';
import type { Totals } from '../core/schedule.ts';
import { shortSpan } from '../core/words.ts';

/** A day filled to the top has this many minutes. */
const FULL = 9 * 60;

interface Props {
  days: (DayHours & { count: number; felt: number | null })[];
  totals: Totals;
  goal: number;
  selected: string;
  today: string;
  /** The day that a carried event would go to. */
  aim: string | null;
  carrying: boolean;
  row: RefObject<HTMLDivElement | null>;
  onDate: (date: string) => void;
}

/** The seven days and the balance of the week. It stays in sight while the day scrolls, and events can be dropped on it. */
export function WeekPanel({ days, totals, goal, selected, today, aim, carrying, row, onDate }: Props) {
  const lens = days.findIndex(({ date }) => date === (aim ?? selected));
  return (
    <div className={`week-panel${carrying ? ' is-carrying' : ''}${aim ? ' is-aimed' : ''}`}>
      <div ref={row} className="week-days">
        <i className="week-lens" style={{ '--at': lens } as CSSProperties} />
        {days.map(({ date, work, life, count, felt }) => (
          <button
            key={date}
            aria-pressed={date === selected}
            aria-label={`${formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}, ${count === 1 ? '1 event' : `${count} events`}`}
            aria-describedby={`day-${date}`}
            onClick={() => onDate(date)}
          >
            <span className={date === today ? 'week-name is-today' : 'week-name'}>
              {formatDate(date, { weekday: 'narrow' })} <b>{Number(date.slice(8))}</b>
            </span>
            <span className="week-tubes">
              <Tube kind="work" minutes={work} />
              <Tube kind="life" minutes={life} />
            </span>
            <Felt value={felt} />
            <span id={`day-${date}`} hidden>
              {`${shortSpan(work)} work, ${shortSpan(life)} life${felt === null ? '' : `, felt ${Math.round(felt)} of 10`}`}
            </span>
          </button>
        ))}
      </div>
      <BalanceBar totals={totals} goal={goal} />
    </div>
  );
}

const Tube = ({ kind, minutes }: { kind: 'work' | 'life'; minutes: number }) => (
  <i className={kind}>
    <i style={{ transform: `translateY(${100 - Math.min(1, minutes / FULL) * 100}%)` }} />
  </i>
);

/** How a past day felt: a straight line, or a smile. It never frowns at a hard day. */
export const Felt = ({ value }: { value: number | null }) => (
  <svg className="felt" viewBox="0 0 16 7" aria-hidden="true">
    {value !== null && <path d={`M2 1.75Q8 ${(1.75 + (Math.max(0, value - 3) / 7) * 8).toFixed(1)} 14 1.75`} />}
  </svg>
);

/** Work grows from the left and life from the right. The mark is where they would meet at the goal. */
export function BalanceBar({ totals: { work, life }, goal }: { totals: Totals; goal: number }) {
  const all = work + life;
  const part = (minutes: number) => (all > 0 ? minutes / all : 0);
  return (
    <section className="balance-line" aria-label="Work and life">
      <p>
        <span className="work">{shortSpan(work)} work</span>
        {goal > 0 && <span className="muted">Goal {goal}% life</span>}
        <span className="life">{shortSpan(life)} life</span>
      </p>
      <div className="balance-bar" aria-hidden="true">
        <i className="work" style={{ transform: `scaleX(${part(work)})` }} />
        <i className="life" style={{ transform: `scaleX(${part(life)})` }} />
        {goal > 0 && <b style={{ left: `${100 - goal}%` }} />}
      </div>
    </section>
  );
}
