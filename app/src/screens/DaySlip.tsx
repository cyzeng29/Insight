import { useEffect, useRef } from 'react';
import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { readAhead } from '../core/patterns.ts';
import type { Measure } from '../core/ratings.ts';
import { memoryOf } from '../core/record.ts';
import { dayPlan } from '../core/schedule.ts';
import { clockTime, formatTime } from '../core/words.ts';
import { color, Flower } from '../ui/Flower.tsx';
import type { Memory } from '../ui/Wheel.tsx';
import { BorrowButton } from './BorrowPage.tsx';

/** What was written and rated, for the wheel. Nothing while the support card is on Today: then the day stays as it is. */
export function useMemory(): Memory | undefined {
  const { journal, ratings, settings } = useApp();
  const nav = useNav();
  const date = useDate();
  const [memory, reload] = useLoad(async () => {
    const entries = await journal.list();
    const support =
      (await settings.get('supportDate')) === date || entries.some((entry) => entry.aiCheck === 'waiting' && needsSupport(entry.text));
    if (support) return undefined;
    await readAhead(entries);
    const rated = await ratings.between();
    return { days: memoryOf(entries, rated), ratings: rated, measures: await ratings.measures() };
  }, [date, nav.changes]);
  useOnReturn(reload);
  return memory;
}

/** The day that the wheel stands on: what was written and rated then, or what is planned. */
export function DaySlip({ date, memory }: { date: string; memory: Memory }) {
  const { agenda } = useApp();
  const nav = useNav();
  const today = useDate();
  const future = date > today;
  const [plan] = useLoad(async () => ({ date, ...dayPlan(await agenda.between(date, date), date) }), [date, nav.changes]);
  // A later day comes in from the right, an earlier one from the left.
  const before = useRef(date);
  const from = date === before.current ? undefined : date > before.current ? 'later' : 'earlier';
  useEffect(() => {
    before.current = date;
  }, [date]);

  const name = { [today]: 'Today', [addDays(today, -1)]: 'Yesterday', [addDays(today, 1)]: 'Tomorrow' }[date] ?? formatDate(date, { weekday: 'long' });
  const heading = (
    <h2 className="eyebrow">
      {name} · {formatDate(date, { month: 'short', day: 'numeric' })}
    </h2>
  );
  if (future) {
    const planned = plan?.date === date ? [...plan.allDay, ...plan.blocks.filter((one) => one.date === date)] : undefined;
    return (
      <section key={date} className="turned-day is-ahead" data-from={from} aria-label="The day on the wheel">
        {heading}
        {planned?.length === 0 && <p className="serif">Nothing planned yet.</p>}
        {planned && planned.length > 0 && (
          <ul>
            {planned.map((one) => {
              const content = (
                <>
                  <span>{one.allDay ? 'all day' : clockTime(one.start)}</span>
                  <span className={one.kind}>{one.title}</span>
                </>
              );
              return (
                <li key={`${one.eventId} ${one.start}`}>
                  {one.kind === 'phone' ? <p>{content}</p> : <button onClick={() => nav.open({ name: 'event', eventId: one.eventId, date })}>{content}</button>}
                </li>
              );
            })}
          </ul>
        )}
        <button className="soft-link" onClick={() => nav.open({ name: 'new-event', date })}>
          Plan something
        </button>
        <BorrowButton date={date} />
      </section>
    );
  }

  const { pages = [], kept, values = new Map<string, number>() } = memory.days.get(date) ?? {};
  const rated = memory.measures.filter(({ id }) => values.has(id));
  const rate = () => nav.open({ name: 'check-in', date });
  return (
    <section key={date} className="paper turned-day" data-from={from} data-pages={pages.length} aria-label="The day on the wheel">
      <div className="turned-day-pages">
        {heading}
        {pages.map(({ id, text, at }) => (
          <button key={id} className="question" onClick={() => nav.open({ name: 'entry', entryId: id })}>
            <span className="turned-day-text">{text}</span>
            {at !== undefined && <small>written at {formatTime(at)}</small>}
          </button>
        ))}
        {pages.length === 0 && <p className="question muted">{kept ? 'What you wrote is in your journal.' : date === today ? 'Nothing written yet.' : 'No page from this day.'}</p>}
      </div>
      {rated.length > 0 ? (
        <button className="turned-day-flower" onClick={rate} aria-label={`Ratings: ${rated.map((one) => `${one.name} ${values.get(one.id)}`).join(', ')}`}>
          <Flower measures={memory.measures} values={values} />
        </button>
      ) : (
        <button className="turned-day-rate" onClick={rate}>
          {date === today ? 'Rate today' : 'Rate this day'}
        </button>
      )}
      {rated.length > 0 && (
        <p className="turned-day-numbers" aria-hidden="true">
          {rated.map((one) => (
            <span key={one.id}>
              <i className="spot" style={{ background: color(one) }} /> {one.name} <b>{values.get(one.id)}</b>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/** Which rating the rings of the season show, and how to read them. */
export function SeasonKey({ measures, chosen, onChoose }: { measures: Measure[]; chosen?: Measure; onChoose: (id: string) => void }) {
  if (!chosen) return null;
  return (
    <section className="season-key" aria-label="Rating in the rings">
      <div className="season-names">
        {measures.map((one) => (
          <button key={one.id} aria-pressed={one.id === chosen.id} onClick={() => onChoose(one.id)}>
            <i className="spot" style={{ background: color(one) }} />
            {one.name}
          </button>
        ))}
      </div>
      <p className="muted small">
        Each ring is a week, the newest outside.
        <br />A thicker line: <em>{(chosen.high || 'a high number').toLowerCase()}</em>.
      </p>
    </section>
  );
}
