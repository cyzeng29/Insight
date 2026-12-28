import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { times } from '../core/headlines.ts';
import type { Entry } from '../core/journal.ts';
import { forPictures, phrase, placesOf, themeOf } from '../core/patterns.ts';
import type { Measure } from '../core/ratings.ts';
import { across, clip, hang, type Piece } from '../core/thread.ts';
import { Headline } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { average, byMeasure, inSentence } from '../ui/series.ts';
import { PaperSlip, Pieces, Pin, Thread } from '../ui/Thread.tsx';

/** A long thread starts with the latest ones. */
const AT_ONCE = 24;

interface Told {
  entry: Entry;
  pieces: Piece[];
  /** It only says that it did not happen. */
  not: boolean;
}

/** Everything the user wrote about one theme, tied together from the first time to the last. */
export function WordPage({ theme: id, measureId }: { theme: string; measureId?: string }) {
  const { journal, ratings } = useApp();
  const nav = useNav();
  const [data] = useLoad(async () => {
    const entries = await forPictures(await journal.list());
    const theme = themeOf(id, entries);
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    const told = (theme?.entryIds ?? []).map((entryId): Told => {
      const entry = byId.get(entryId)!;
      const places = placesOf(entry, id);
      return { entry, pieces: clip(entry.text, places), not: places.every(({ negated }) => negated) };
    });
    const numbers = byMeasure(await ratings.between());
    const measures = (await ratings.measures()).filter((one) => told.some(({ entry }) => numbers.get(one.id)?.has(entry.date)));
    return { about: theme ? phrase(theme, entries) : id, told, numbers, measures };
  }, [id, nav.changes]);

  return (
    <main className="screen plain word-page">
      <PageBar label="A thread" />
      {data && (data.told.length > 0 ? <Told {...data} first={measureId} /> : <Headline lead="Nothing is tied" accent="to this thread any more." tone="work" />)}
    </main>
  );
}

interface ToldProps {
  about: string;
  told: Told[];
  numbers: Map<string, Map<string, number>>;
  measures: Measure[];
  first?: string;
}

function Told({ about, told, numbers, measures, first }: ToldProps) {
  const nav = useNav();
  const [by, setBy] = useState(first);
  const [all, setAll] = useState(false);
  const measure = measures.find(({ id }) => id === by);
  const byDate = measure && numbers.get(measure.id)!;
  const shown = all ? told : told.slice(-AT_ONCE);
  const hung = useMemo(() => hang(shown.length, byDate && shown.map(({ entry }) => byDate.get(entry.date))), [shown.length, told, byDate]);
  const usual = byDate ? average([...byDate.values()])! : null;
  const hidden = told.length - shown.length;
  const [from, to] = [told[0]!.entry.date, told.at(-1)!.entry.date];
  const chips = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chosen = chips.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (chosen) chips.current!.scrollLeft = chosen.offsetLeft - 40;
  }, []);

  return (
    <>
      <Headline lead={`You wrote about ${about}`} accent={`${times(told.length)}.`} tone="work" />
      <p className="muted small word-dates">{from === to ? longDate(from) : `${shortDate(from, to)} to ${shortDate(to, from)}`}</p>
      {measures.length > 0 && (
        <div className="sky-chips" role="group" aria-label="Hang by" ref={chips}>
          {[{ id: undefined, name: 'As they came', slot: 0 }, ...measures].map(({ id, name, slot }) => (
            <button key={id ?? 'none'} aria-pressed={measure?.id === id} onClick={() => setBy(id)}>
              {id && <i style={{ background: `var(--m${slot})` }} />}
              {name}
            </button>
          ))}
        </div>
      )}
      {measure && <Scale measure={measure} usual={usual!} open={shown.some(({ entry }) => !byDate!.has(entry.date))} />}
      {hidden > 0 && (
        <button className="soft-link word-earlier" onClick={() => setAll(true)}>
          Show the {hidden === 1 ? 'one' : hidden} before
        </button>
      )}
      <Thread tied={hung}>
        {measure && <Guides usual={usual!} slot={measure.slot} />}
        <ol>
          {shown.map(({ entry, pieces, not }, i) => {
            const value = byDate?.get(entry.date);
            return (
              <li key={entry.id}>
                <Pin at={hung[i]!.pin} value={measure && (value ?? null)} slot={measure?.slot} />
                <PaperSlip hung={hung[i]!} onOpen={() => nav.open({ name: 'entry', entryId: entry.id })}>
                  <span className="eyebrow">{shortDate(entry.date, to)}</span>
                  <span className="thread-text">
                    <Pieces pieces={pieces} />
                  </span>
                  {not && <span className="thread-not">not this time</span>}
                  {measure && <span className="hidden">{value === undefined ? `${measure.name} not rated` : `${measure.name} ${value} of 10`}</span>}
                </PaperSlip>
              </li>
            );
          })}
        </ol>
        <div className="word-more">
          {/* Below the last pin, so that the thread falls beside the words. */}
          <Pin at={Math.max(0.06, Math.min(0.94, hung.at(-1)!.pin))} />
          <section className="paper notebook" aria-label="Write about it">
            <p className="question">Is there more to say about {about}?</p>
            <button className="button" onClick={() => nav.open({ name: 'write', about })}>
              Write
            </button>
          </section>
        </div>
      </Thread>
    </>
  );
}

/** What left and right mean. It stays in sight. */
function Scale({ measure, usual, open }: { measure: Measure; usual: number; open: boolean }) {
  return (
    <>
      <p className="muted small word-says">
        Each pin sits at that day’s number for {inSentence(measure.name)}. The dashed line is your average, {usual.toFixed(1)}.{open && ' Empty pins were not rated.'}
      </p>
      <div className="word-scale" aria-hidden="true">
        <span>
          <b>0</b> {measure.low}
        </span>
        <span>
          {measure.high} <b>10</b>
        </span>
      </div>
    </>
  );
}

/** Lines for 0, 5, 10 and the average, behind the slips. */
function Guides({ usual, slot }: { usual: number; slot: number }) {
  const at = (value: number) => ({ left: `${across(value) * 100}%`, '--mark': `var(--m${slot})` }) as CSSProperties;
  return (
    <div className="word-guides" aria-hidden="true">
      <i style={at(0)} />
      <i style={at(10)} />
      <i className="usual" style={at(usual)} />
    </div>
  );
}

const longDate = (date: string) => formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' });
/** With the year only if it differs from the other one. */
const shortDate = (date: string, other: string) =>
  formatDate(date, { month: 'short', day: 'numeric', ...(date.slice(0, 4) === other.slice(0, 4) ? {} : { year: 'numeric' }) });
