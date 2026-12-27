import { useMemo } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { baseOf } from '../core/language.ts';
import { echoes, placesOf, readAhead, themes } from '../core/patterns.ts';
import { clip, hang, type Piece } from '../core/thread.ts';
import { PaperSlip, Pieces, Pin, Thread } from './Thread.tsx';

/** Weaker ones share little more than two common words. */
const ALIKE = 0.18;
const MOST_WORDS = 40;

interface Echoed {
  entry: Entry;
  pieces: Piece[];
  /** Shared words that did not fit on the slip. */
  more: string[];
}

/** Up to two earlier entries most like this one, tied to the bottom of its page. */
export function Echoes({ entry }: { entry: Entry }) {
  const { journal, settings } = useApp();
  const nav = useNav();
  const today = useDate();
  const [found] = useLoad(async (): Promise<Echoed[]> => {
    // Not a day for old pages.
    if (entry.aiCheck === 'flagged' || (await settings.get('supportDate')) === today) return [];
    const entries = await journal.list();
    await readAhead(entries);
    return echoes(entry, entries, 2)
      .filter(({ likeness }) => likeness >= ALIKE)
      .map(({ entry: other, shared }) => {
        const places = shared.flatMap((word) => placesOf(other, baseOf(word.toLowerCase()))).sort((a, b) => a.start - b.start);
        // Here a word is only a word, also after "not".
        const pieces = clip(other.text, places.map((one) => ({ ...one, negated: false })));
        const seen = new Set(pieces.flatMap(({ text, mark }) => (mark ? baseOf(text.toLowerCase()) : [])));
        return { entry: other, pieces, more: shared.filter((word) => !seen.has(baseOf(word.toLowerCase()))) };
      });
  }, [entry.id, entry.text, today]);
  const hung = useMemo(() => hang(found?.length ?? 0).map((one) => ({ ...one, tilt: one.tilt * 0.8 })), [found]);
  if (!found || found.length === 0) return null;
  const year = entry.date.slice(0, 4);
  return (
    <section className="echoes" aria-labelledby="echoes">
      <Thread tied={hung}>
        <Pin at={0.72} />
        <h2 id="echoes" className="eyebrow">
          You were here before
        </h2>
        <ol>
          {found.map(({ entry: other, pieces, more }, i) => (
            <li key={other.id}>
              <Pin at={hung[i]!.pin} />
              <PaperSlip hung={hung[i]!} onOpen={() => nav.open({ name: 'entry', entryId: other.id })}>
                <span className="eyebrow">
                  {formatDate(other.date, { month: 'short', day: 'numeric', ...(other.date.startsWith(year) ? {} : { year: 'numeric' }) })}
                </span>
                <span className="thread-text">
                  <Pieces pieces={pieces} />
                </span>
                {more.length > 0 && <span className="thread-shared">also {more.join(', ')}</span>}
              </PaperSlip>
            </li>
          ))}
        </ol>
      </Thread>
    </section>
  );
}

/** The text of an entry. The first of each word that keeps coming back can be followed. */
export function Followable({ entry }: { entry: Entry }) {
  const { journal } = useApp();
  const nav = useNav();
  const [found] = useLoad(async () => {
    if (entry.aiCheck === 'flagged') return [];
    const entries = await journal.list();
    await readAhead(entries);
    return themes(entries, MOST_WORDS)
      .flatMap(({ id }) => placesOf(entry, id).slice(0, 1).map((place) => ({ ...place, id })))
      .sort((a, b) => a.start - b.start);
  }, [entry.id, entry.text]);
  let at = 0;
  const parts = (found ?? []).flatMap(({ id, start, end }) => {
    if (start < at) return [];
    const before = entry.text.slice(at, start);
    at = end;
    return [
      before,
      <button key={start} className="word-link" onClick={() => nav.open({ name: 'word', theme: id })}>
        {entry.text.slice(start, end)}
      </button>,
    ];
  });
  return (
    <>
      {parts}
      {entry.text.slice(at)}
    </>
  );
}
