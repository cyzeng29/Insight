import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { addDays, formatDate } from '../core/dates.ts';
import { TOP, type Measure, type Rating } from '../core/ratings.ts';
import { seasonFact, seasonOf } from '../core/season.ts';
import { oneDecimal } from './series.ts';
import { color } from './Shape.tsx';
import { longDay } from './Strands.tsx';

interface Props {
  measures: Measure[];
  ratings: Rating[];
  today: string;
  onOpen: (date: string) => void;
  /** Dates of pages that are kept out of the pictures. */
  unsaid: ReadonlySet<string>;
  /** On a hard day, nothing is said about the weeks. */
  quiet: boolean;
}

/** The last weeks as a calendar: a row for each week, and a stronger color for a higher number. A tap opens the day. */
export function Season({ measures, ratings, today, onOpen, unsaid, quiet }: Props) {
  const name = useId();
  const table = useRef<HTMLTableElement>(null);
  const [chosen, setChosen] = useState<string>();
  /** The day that the keyboard stands on. */
  const [at, setAt] = useState(today);
  const all = measures.map((measure) => ({ measure, weeks: seasonOf(ratings, measure.id, today) }));
  const rated = all.filter(({ weeks }) => weeks.some(({ days }) => days.some(({ value }) => value !== undefined)));
  const shown = rated.find(({ measure }) => measure.id === chosen) ?? rated[0];
  // One week is below already, as the last seven days.
  if (!shown || shown.weeks.length < 2) return null;
  const { measure, weeks } = shown;
  const first = weeks[0]!.monday;
  const facts = quiet ? [] : rated.map((one) => ({ id: one.measure.id, text: seasonFact(one.weeks, one.measure, today, unsaid) }));
  const stop = at < first || at > today ? today : at;

  function onKeyDown(event: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!by) return;
    event.preventDefault();
    const next = addDays(stop, by);
    if (next < first || next > today) return;
    setAt(next);
    table.current!.querySelector<HTMLElement>(`[data-date='${next}']`)!.focus();
  }

  return (
    <section className="glass box season" aria-labelledby="season" style={{ '--color': color(measure) } as CSSProperties}>
      <h2 id="season">Week by week</h2>
      {rated.length > 1 && (
        <fieldset className="season-names">
          <legend className="hidden">Rating</legend>
          {rated.map(({ measure: one }) => (
            <label key={one.id}>
              <input type="radio" name={name} checked={one === measure} onChange={() => setChosen(one.id)} />
              <span>
                <i className="spot" style={{ background: color(one) }} />
                {one.name}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {facts.some(({ text }) => text) && (
        // As tall as the longest one, so that another rating moves nothing.
        <p className="strips-fact serif">
          {facts.map(({ id, text }) => text && <span key={id} aria-hidden={id !== measure.id || undefined}>{text}</span>)}
        </p>
      )}
      <table ref={table} role="grid" aria-label={`${measure.name}, day by day`} onKeyDown={onKeyDown}>
        <thead>
          <tr>
            <td />
            {weeks[0]!.days.map(({ date }) => (
              <th key={date} scope="col" abbr={formatDate(date, { weekday: 'long' })}>
                {formatDate(date, { weekday: 'narrow' })}
              </th>
            ))}
            <th scope="col" abbr="Average">
              avg
            </th>
          </tr>
        </thead>
        {/* Another rating comes in softly. */}
        <tbody key={measure.id}>
          {weeks.map(({ monday, days, mean }, i) => {
            const month = formatDate(monday, { month: 'short' });
            return (
              <tr key={monday} data-now={i === weeks.length - 1 || undefined}>
                <th scope="row" aria-label={`Week of ${formatDate(monday, { month: 'long', day: 'numeric' })}`}>
                  <span>
                    {/* The name of a month stands at its first week. */}
                    <b>{i === 0 || month !== formatDate(weeks[i - 1]!.monday, { month: 'short' }) ? month : ''}</b> {Number(monday.slice(-2))}
                  </span>
                </th>
                {days.map(({ date, value }) => (
                  <td key={date}>
                    {date <= today && (
                      <button
                        data-date={date}
                        aria-label={`${longDay(date)}. ${measure.name} ${value === undefined ? 'not rated' : `${value} of ${TOP}`}`}
                        aria-current={date === today ? 'date' : undefined}
                        tabIndex={date === stop ? 0 : -1}
                        onFocus={() => setAt(date)}
                        onClick={() => onOpen(date)}
                      >
                        <span data-none={value === undefined || undefined} style={{ '--part': (value ?? 0) / TOP } as CSSProperties}>
                          {value}
                        </span>
                      </button>
                    )}
                  </td>
                ))}
                <td>{mean !== undefined && oneDecimal(mean)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="season-scale muted small">
        <span>0 {measure.low}</span>
        <i aria-hidden="true" />
        <span>
          {TOP} {measure.high}
        </span>
      </p>
    </section>
  );
}
