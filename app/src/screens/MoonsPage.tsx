import { useMemo, useState } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { monthFrom, monthWeeks, moonName, moonsLine, nights, type Look, type Night } from '../core/moons.ts';
import { forPictures } from '../core/patterns.ts';
import type { Measure } from '../core/ratings.ts';
import { formatTime } from '../core/words.ts';
import { color } from '../ui/Flower.tsx';
import { BackIcon } from '../ui/icons.tsx';
import { MonthOfMoons } from '../ui/MonthOfMoons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';

const longDate = (date: string) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });
const wordsIn = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'word' : 'words'}`;

/** A month of the journal: each night is a moon, lit by how much was written. */
export function MoonsPage() {
  const { journal, ratings } = useApp();
  const nav = useNav();
  const today = useDate();
  const [data] = useLoad(async () => {
    const byMeasure = new Map<string, Map<string, number>>();
    for (const { measureId, date, value } of await ratings.between()) {
      byMeasure.set(measureId, (byMeasure.get(measureId) ?? new Map()).set(date, value));
    }
    const entries = await journal.list();
    const shown = await forPictures(entries);
    const all = nights(shown);
    return {
      nights: all,
      // Written, but kept out of every picture.
      kept: new Set(entries.map(({ date }) => date).filter((date) => !all.has(date))),
      measures: (await ratings.measures()).filter(({ id }) => byMeasure.has(id)),
      ratings: byMeasure,
    };
  }, [nav.changes]);
  const [month, setMonth] = useState(monthFrom(today));
  const [picked, setPicked] = useState<string | null>(null);
  const [by, setBy] = useState<string>();

  const first = useMemo(() => {
    const dates = data ? [...data.nights.keys(), ...[...data.ratings.values()].flatMap((byDate) => [...byDate.keys()])] : [];
    return monthFrom(dates.reduce((a, b) => (b < a ? b : a), today));
  }, [data, today]);
  if (!data) return null;

  const measure = data.measures.find(({ id }) => id === by);
  const inMonth = (date: string) => date.startsWith(month.slice(0, 7));
  const latest = [...data.nights.keys()].filter(inMonth).sort().at(-1) ?? null;
  const chosen = picked && inMonth(picked) ? picked : (latest ?? (inMonth(today) ? today : null));
  const look = (away: -1 | 0 | 1): Look | null => {
    const start = monthFrom(month, away);
    // There is always a way back to now, also when the first page was just deleted.
    if ((away === -1 && start < first) || (away === 1 && start > today)) return null;
    return { weeks: monthWeeks(start), nights: data.nights, today, values: measure && data.ratings.get(measure.id) };
  };
  const go = (away: -1 | 1) => {
    setPicked(null);
    setMonth(monthFrom(month, away));
  };
  const rated = (date: string) => data.measures.flatMap((one) => ({ one, value: data.ratings.get(one.id)!.get(date) })).filter(({ value }) => value !== undefined);
  const dayLabel = (date: string) => {
    const night = data.nights.get(date);
    const value = measure && data.ratings.get(measure.id)!.get(date);
    return [
      `${longDate(date)}${date === today ? ', tonight' : ''}`,
      night ? `${moonName(night.full)}, ${wordsIn(night.words)}` : 'a dark moon',
      value !== undefined && `${measure!.name} ${value} of 10`,
    ].filter(Boolean).join(', ');
  };
  const name = formatDate(month, { month: 'long', year: 'numeric' });

  return (
    <main className="screen plain moons">
      <PageBar label={name}>
        <div className="arrows">
          <button className="icon-button" aria-label="Previous month" disabled={!look(-1)} onClick={() => go(-1)}>
            <BackIcon />
          </button>
          <button className="icon-button flip" aria-label="Next month" disabled={!look(1)} onClick={() => go(1)}>
            <BackIcon />
          </button>
        </div>
      </PageBar>
      <p className="hidden" role="status">{name}</p>
      <Headline {...moonsLine(month, data.nights, today, data.kept)} tone="work" />
      <MonthOfMoons
        label={`Nights of ${name}`}
        look={look}
        chosen={chosen}
        color={measure && color(measure)}
        dayLabel={dayLabel}
        onChoose={setPicked}
        onMonth={go}
      />
      {data.measures.length > 0 && (
        <div className="moons-with">
          <div className="sky-chips" role="group" aria-label="Show with the moons">
            <button aria-pressed={!measure} onClick={() => setBy(undefined)}>
              Pages
            </button>
            {data.measures.map((one) => (
              <button key={one.id} aria-pressed={one === measure} onClick={() => setBy(one.id)}>
                <i className="spot" style={{ background: color(one) }} />
                {one.name}
              </button>
            ))}
          </div>
          <p className="muted small">{measure ? ringSays(measure) : 'The more you wrote, the fuller the moon.'}</p>
        </div>
      )}
      {chosen && (
        <NightSlip key={chosen} date={chosen} night={data.nights.get(chosen)} kept={data.kept.has(chosen)} rated={rated(chosen)} today={today} />
      )}
      {inMonth(today) && (
        <button className="button" onClick={() => nav.open({ name: 'write' })}>
          Write tonight’s page
        </button>
      )}
    </main>
  );
}

const ringSays = ({ name, high }: Measure) => `The ring shows ${name}. A closed one is a 10${high ? `: ${high[0]!.toLowerCase()}${high.slice(1)}` : ''}.`;

interface SlipProps {
  date: string;
  night?: Night;
  /** Something was written that no picture shows. */
  kept: boolean;
  rated: { one: Measure; value?: number }[];
  today: string;
}

/** What was written that night, taped below the moons. */
function NightSlip({ date, night, kept, rated, today }: SlipProps) {
  const nav = useNav();
  const day = `${formatDate(date, { weekday: 'short' })} · ${formatDate(date, { month: 'short', day: 'numeric' })}`;
  const numbers = rated.length > 0 && (
    <ul aria-label="How the day was">
      {rated.map(({ one, value }) => (
        <li key={one.id}>
          <i className="spot" style={{ background: color(one) }} />
          {one.name} <b>{value}</b>
        </li>
      ))}
    </ul>
  );
  if (!night) {
    return (
      <section className="moon-slip is-dark" aria-label={longDate(date)}>
        <p className="eyebrow">{day}, {date === today ? 'tonight' : 'a dark moon'}</p>
        {kept ? <p className="question">What you wrote is in your journal.</p> : date === today ? <p className="question">Tonight is still open.</p> : !numbers && <p className="question">No page from this night.</p>}
        {numbers}
      </section>
    );
  }
  const { entries, words, full } = night;
  const at = new Date(entries[0]!.createdAt);
  return (
    <section className="paper taped moon-slip" aria-label={longDate(date)}>
      <p className="eyebrow">{day}, {moonName(full)}</p>
      {entries.map((entry) => (
        <button
          key={entry.id}
          className={entries.length === 1 ? 'question whole' : 'question'}
          onClick={() => nav.open({ name: 'entry', entryId: entry.id })}
        >
          <span>{entry.text}</span>
        </button>
      ))}
      <p className="muted small">
        {entries.length === 1
          ? `${wordsIn(words)}, written at ${formatTime(at.getHours() * 60 + at.getMinutes())}`
          : `${wordsIn(words)} on ${entries.length} pages`}
      </p>
      {numbers}
    </section>
  );
}
