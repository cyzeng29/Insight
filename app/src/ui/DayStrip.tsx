import { useLayoutEffect, useRef } from 'react';
import type { Weekday } from '../../../shared/contracts.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { weekdayOf, type Occurrence } from '../core/schedule.ts';
import { dayName } from '../core/words.ts';

/** How many days lie on the strip. */
export const DAYS = 28;

interface Props {
  value: string | null;
  /** The first day on it. */
  from: string;
  today: string;
  /** Shown as a small mark below each day. */
  planned: Occurrence[];
  /** The other days of a repeat are marked too. */
  repeatDays: Weekday[];
  until: string | null;
  onChange: (date: string) => void;
}

/** The coming days in a row, to tap. */
export function DayStrip({ value, from, today, planned, repeatDays, until, onChange }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const row = strip.current!;
    const day = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!day) return;
    const [left, right] = [day.offsetLeft - row.scrollLeft, day.offsetLeft + day.offsetWidth - row.scrollLeft];
    if (left < 0 || right > row.clientWidth + 1)
      row.scrollTo({ left: day.offsetLeft - (row.clientWidth - day.offsetWidth) / 2, behavior: first.current ? 'instant' : 'smooth' });
    first.current = false;
  }, [value, from]);
  return (
    <div className="day-strip" ref={strip} role="group" aria-label="Days">
      {Array.from({ length: DAYS }, (_, i) => addDays(from, i)).map((date) => {
        const kinds = new Set(planned.filter((one) => one.date === date).map((one) => one.kind));
        const again = !!value && date > value && (!until || date <= until) && repeatDays.includes(weekdayOf(date));
        return (
          <button
            key={date}
            type="button"
            aria-pressed={date === value}
            data-again={again || undefined}
            aria-label={formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
            onClick={() => onChange(date)}
          >
            <span>{date === today ? 'Today' : dayName(weekdayOf(date))}</span>
            <b>{Number(date.slice(8))}</b>
            <span className="day-marks">
              {(['work', 'life', 'phone'] as const).map((kind) => kinds.has(kind) && <i key={kind} className={kind} />)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
