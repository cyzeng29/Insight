import { useMemo, useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav } from '../app.ts';
import { addDays } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { links, readAhead } from '../core/patterns.ts';
import { MOST_MEASURES, type Measure, type Rating } from '../core/ratings.ts';
import { Choice } from '../ui/EventFields.tsx';
import { Flower } from '../ui/Flower.tsx';
import { GoesWith } from '../ui/GoesWith.tsx';
import { BackIcon, CloseIcon } from '../ui/icons.tsx';
import { Landscape } from '../ui/Landscape.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { RatingTable } from '../ui/RatingTable.tsx';
import { byMeasure, datesBetween, startOf, type Range } from '../ui/series.ts';
import { longDay, Strands } from '../ui/Strands.tsx';

type View = 'lines' | 'landscape' | 'table';

/** Ratings over time, and what they go with in the journal. */
export function PatternsPage() {
  const { journal, ratings } = useApp();
  const nav = useNav();
  const [data, reload] = useLoad(async () => {
    const every = await ratings.measures({ hidden: true });
    const measures = every.filter((one) => !one.hidden);
    const all = await journal.list();
    const shown = new Set(measures.map(({ id }) => id));
    // Heavy pages stay out of every picture.
    const entries = all.filter(({ aiCheck }) => aiCheck !== 'flagged');
    await readAhead(entries);
    const rated = await ratings.between();
    const known = new Set(rated.map(({ measureId }) => measureId));
    return {
      measures,
      /** No longer rated, but with a history. */
      away: every.filter((one) => one.hidden && known.has(one.id)),
      ratings: rated.filter(({ measureId }) => shown.has(measureId)),
      entries,
      written: new Set(all.map(({ date }) => date)),
    };
  }, [nav.changes]);

  return (
    <main className="screen plain patterns">
      <PageBar label="Patterns" />
      {data && data.ratings.length === 0 ? <Nothing measures={data.measures} away={data.away} onBack={reload} /> : <Headline lead="Your days," accent="side by side." tone="work" />}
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
        <Headline lead="Your days" accent="are still here." tone="work" />
        <div className="nothing">
          <Flower measures={away.slice(0, MOST_MEASURES)} values={new Map()} />
        </div>
        <p className="center muted">
          You stopped rating {away.map(({ name }) => name).join(', ')}. Bring {away.length === 1 ? 'it' : 'them'} back to see the lines again.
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
      <Headline lead="Nothing to compare" accent="just yet." tone="work" />
      <div className="nothing">
        <Flower measures={measures} values={new Map()} />
      </div>
      <p className="center muted">Rate a few days, and lines will start to grow here. Skipped days are fine.</p>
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
}

function Patterns({ measures, ratings, entries, written }: PatternsProps) {
  const nav = useNav();
  const today = useDate();
  const [range, setRange] = useState<Range>('month');
  const [view, setView] = useState<View>('lines');
  const [day, setDay] = useState<string | null>(null);

  const from = startOf(range, ratings[0]?.date, today);
  const dates = useMemo(() => datesBetween(from, today), [from, today]);
  const numbers = useMemo(() => byMeasure(ratings), [ratings]);
  const inRange = useMemo(() => ratings.filter(({ date }) => date >= from && date <= today), [ratings, from, today]);
  const together = useMemo(() => links(entries, measures, ratings), [entries, measures, ratings]);
  const rated = new Set(ratings.map(({ date }) => date)).size;
  const chosen = day && day >= from && day <= today ? day : null;

  return (
    <>
      {/* The words come first once there are any. Nothing else shows what was written next to the numbers. */}
      {together.length > 0 && <GoesWith links={together} entries={entries} />}
      <div className="patterns-choices">
        <Choice
          label="View"
          options={[
            ['lines', 'Lines'],
            ['landscape', 'Landscape'],
            ['table', 'Table'],
          ]}
          value={view}
          onChange={setView}
        />
        <div className="time-choice">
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
        </div>
      </div>
      {view === 'lines' && (
        <div className="lines">
          <Strands measures={measures} dates={dates} numbers={numbers} day={chosen} onDay={setDay} />
          {chosen ? (
            <DaySlip
              day={chosen}
              entries={entries.filter(({ date }) => date === chosen)}
              empty={!written.has(chosen)}
              rated={inRange.some(({ date }) => date === chosen)}
              first={dates[0]!}
              today={today}
              onDay={setDay}
            />
          ) : (
            <p className="lines-hint muted small">
              {rated < 3 ? 'A line needs a few more days. ' : ''}All from 0 to 10. Slide across to read a day.
            </p>
          )}
        </div>
      )}
      {view === 'landscape' && (
        <Landscape
          measures={measures}
          ratings={inRange}
          from={from}
          to={today}
          entries={entries.filter(({ date }) => date >= from && date <= today)}
          onEntry={(entryId) => nav.open({ name: 'entry', entryId })}
        />
      )}
      {view === 'table' && <RatingTable measures={measures} dates={dates} numbers={numbers} />}
      {together.length === 0 && <GoesWith links={together} entries={entries} />}
    </>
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
    <section className="paper day-slip" aria-label={longDay(day)}>
      <div className="day-slip-top">
        <h2 className="eyebrow">{longDay(day)}</h2>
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
