import { useMemo, useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav } from '../app.ts';
import { addDays } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { forPictures, links } from '../core/patterns.ts';
import { MOST_MEASURES, type Measure, type Rating } from '../core/ratings.ts';
import { Choice } from '../ui/EventFields.tsx';
import { GoesWith } from '../ui/GoesWith.tsx';
import { BackIcon, CloseIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { RatingTable } from '../ui/RatingTable.tsx';
import { Season } from '../ui/Season.tsx';
import { average, byMeasure, datesBetween, oneDecimal, startOf, type Range } from '../ui/series.ts';
import { around, Corner, Glass, Shape, Stage, Web } from '../ui/Shape.tsx';
import { longDay, Strands } from '../ui/Strands.tsx';
import { showsSupport } from './CheckInCard.tsx';

/** Ratings over time, and what they go with in the journal. */
export function PatternsPage() {
  const app = useApp();
  const { journal, ratings } = app;
  const nav = useNav();
  const today = useDate();
  const [data, reload] = useLoad(async () => {
    const every = await ratings.measures({ hidden: true });
    const measures = every.filter((one) => !one.hidden);
    const all = await journal.list();
    const shown = new Set(measures.map(({ id }) => id));
    // Heavy pages stay out of every picture.
    const entries = await forPictures(all);
    const rated = await ratings.between();
    const known = new Set(rated.map(({ measureId }) => measureId));
    return {
      measures,
      /** No longer rated, but with a history. */
      away: every.filter((one) => one.hidden && known.has(one.id)),
      ratings: rated.filter(({ measureId }) => shown.has(measureId)),
      entries,
      written: new Set(all.map(({ date }) => date)),
      unsaid: new Set(all.filter((one) => !entries.includes(one)).map(({ date }) => date)),
      support: await showsSupport(app, today),
    };
  }, [nav.changes, today]);

  return (
    <main className="screen plain patterns">
      <PageBar />
      <h1>Patterns</h1>
      {data && data.ratings.length === 0 && <Nothing measures={data.measures} away={data.away} onBack={reload} />}
      {data && data.ratings.length > 0 && <Patterns {...data} />}
    </main>
  );
}

function Nothing({ measures, away, onBack }: { measures: Measure[]; away: Measure[]; onBack: () => Promise<void> }) {
  const { ratings } = useApp();
  const nav = useNav();
  const { run, problem } = useAction();
  const room = MOST_MEASURES - measures.length;

  if (away.length > 0) {
    const bringBack = async () => {
      for (const { id } of away.slice(0, room)) await ratings.bringBack(id);
      await onBack();
    };
    return (
      <>
        <div className="nothing">
          <Shape measures={away.slice(0, MOST_MEASURES)} values={new Map()} />
        </div>
        <p className="center muted">
          You stopped rating {away.map(({ name }) => name).join(', ')}. Bring {away.length === 1 ? 'it' : 'them'} back to see your days again.
        </p>
        {room > 0 && (
          <button className="button" onClick={() => run(bringBack)}>
            {away.length === 1 ? 'Bring it back' : 'Bring them back'}
          </button>
        )}
        {problem && <p role="alert">{problem}</p>}
        <button className="soft-link" onClick={() => nav.open({ name: 'measures' })}>
          Choose what you rate
        </button>
      </>
    );
  }
  return (
    <>
      <div className="nothing">
        <Shape measures={measures} values={new Map()} />
      </div>
      <p className="center muted">Rate a few days to see them here. Skipped days are fine.</p>
      <button className="button" onClick={() => nav.open({ name: 'check-in' })}>
        Rate today
      </button>
    </>
  );
}

interface PatternsProps {
  measures: Measure[];
  ratings: Rating[];
  entries: Entry[];
  /** Every day with an entry, also one that is kept out of the pictures. */
  written: Set<string>;
  /** The days of those that are kept out. */
  unsaid: Set<string>;
  /** The support card is on Today. */
  support: boolean;
}

function Patterns({ measures, ratings, entries, written, unsaid, support }: PatternsProps) {
  const nav = useNav();
  const today = useDate();
  const [range, setRange] = useState<Range>('month');
  const [table, setTable] = useState(false);
  const [day, setDay] = useState<string | null>(null);

  const from = startOf(range, ratings[0]?.date, today);
  const dates = useMemo(() => datesBetween(from, today), [from, today]);
  const numbers = useMemo(() => byMeasure(ratings), [ratings]);
  const together = useMemo(() => links(entries, measures, ratings), [entries, measures, ratings]);
  const rated = new Set(ratings.map(({ date }) => date)).size;
  const chosen = day && day >= from && day <= today ? day : null;

  return (
    <>
      <section className="glass box lines" aria-labelledby="over-time">
        <h2 id="over-time">Over time</h2>
        <Choice
          label="Time"
          options={[
            ['fortnight', '2 weeks'],
            ['month', '1 month'],
            ['quarter', '3 months'],
            ['all', 'All'],
          ]}
          value={range}
          onChange={setRange}
        />
        {table ? <RatingTable measures={measures} dates={dates} numbers={numbers} /> : <Strands measures={measures} dates={dates} numbers={numbers} day={chosen} onDay={setDay} />}
        {!table && chosen && (
          <DaySlip
            day={chosen}
            entries={entries.filter(({ date }) => date === chosen)}
            empty={!written.has(chosen)}
            rated={ratings.some(({ date }) => date === chosen)}
            first={dates[0]!}
            today={today}
            onDay={setDay}
          />
        )}
        <div className="lines-end">
          {!table && !chosen && <p className="muted small">{rated < 3 ? 'A line needs a few more days.' : 'Slide across to read a day.'}</p>}
          {(table || !chosen) && (
            <button className="soft-link" onClick={() => setTable(!table)}>
              {table ? 'Show lines' : 'Show numbers'}
            </button>
          )}
        </div>
      </section>
      <Season measures={measures} ratings={ratings} today={today} onOpen={(date) => nav.open({ name: 'day', date })} unsaid={unsaid} quiet={support} />
      <TwoWeeks measures={measures} ratings={ratings} today={today} />
      <GoesWith links={together} entries={entries} />
    </>
  );
}

/** The averages of each measure from one date to another. */
function averages(ratings: Rating[], from: string, to: string): Map<string, number> {
  const numbers = byMeasure(ratings.filter(({ date }) => date >= from && date <= to));
  return new Map([...numbers].map(([id, byDate]) => [id, average([...byDate.values()])!]));
}

/** The last seven days as one shape, with the seven before as an outline. They count back from today, so that a Monday is not empty. */
function TwoWeeks({ measures, ratings, today }: { measures: Measure[]; ratings: Rating[]; today: string }) {
  const now = averages(ratings, addDays(today, -6), today);
  const before = averages(ratings, addDays(today, -13), addDays(today, -7));
  if (now.size === 0) return null;
  const told = (one: Map<string, number>, id: string) => (one.has(id) ? oneDecimal(one.get(id)!) : '–');
  const outline = around(measures.map(({ id }) => before.get(id)));
  const said = measures.map(({ id, name }) => `${name} ${told(now, id)}${before.has(id) ? `, before ${told(before, id)}` : ''}`).join('. ');
  return (
    <section className="glass box" aria-labelledby="two-weeks">
      <h2 id="two-weeks">Last 7 days</h2>
      {measures.length > 2 ? (
        <>
        <Stage
          label={`Averages. ${said}`}
          corners={measures.map(({ id, name }, i) => (
            <Corner key={id} i={i} count={measures.length} name={name}>
              {told(now, id)} {before.has(id) && <small>{told(before, id)}</small>}
            </Corner>
          ))}
        >
          <Web count={measures.length} />
          <Glass d={around(measures.map(({ id }) => now.get(id)))} />
          {outline && <path d={outline} className="shape-usual" />}
        </Stage>
        <p className="muted small shape-key">
          <span>
            <i className="is-now" /> Last 7 days
          </span>
          {before.size > 0 && (
            <span>
              <i /> 7 days before
            </span>
          )}
        </p>
        </>
      ) : (
        <ul className="two-weeks-list">
          {measures.map(({ id, name }) => (
            <li key={id}>
              {name} <b>{told(now, id)}</b> {before.has(id) && <small>before {told(before, id)}</small>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface DaySlipProps {
  day: string;
  entries: Entry[];
  empty: boolean;
  rated: boolean;
  first: string;
  today: string;
  onDay: (day: string | null) => void;
}

/** What was written on the day under the finger. */
function DaySlip({ day, entries, empty, rated, first, today, onDay }: DaySlipProps) {
  const nav = useNav();
  return (
    <section className="day-slip" aria-label={longDay(day)}>
      <div className="day-slip-top">
        <h3>{longDay(day)}</h3>
        <button className="icon-button" aria-label="Day before" disabled={day <= first} onClick={() => onDay(addDays(day, -1))}>
          <BackIcon />
        </button>
        <button className="icon-button flip" aria-label="Day after" disabled={day >= today} onClick={() => onDay(addDays(day, 1))}>
          <BackIcon />
        </button>
        <button className="icon-button" aria-label="Close this day" onClick={() => onDay(null)}>
          <CloseIcon />
        </button>
      </div>
      {entries.map((entry) => (
        <button key={entry.id} className="day-slip-entry" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
          {entry.text}
        </button>
      ))}
      {empty && <p className="muted small">Nothing written on this day.</p>}
      <button className="soft-link" onClick={() => nav.open({ name: 'check-in', date: day })}>
        {rated ? 'Change the numbers' : 'Rate this day'}
      </button>
    </section>
  );
}
