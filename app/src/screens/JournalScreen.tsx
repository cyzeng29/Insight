import { useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, useNow } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { hasPast } from '../core/firstDay.ts';
import { entryDate, tagsToShow, type Unfinished } from '../core/journal.ts';
import { forPictures, themes, type Place } from '../core/patterns.ts';
import { clip } from '../core/quote.ts';
import { listenAhead, waveOf } from '../core/wave.ts';
import { useLanding } from '../ui/focus.ts';
import { CloseIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { Pieces } from '../ui/Similar.tsx';
import { WavePanel } from '../ui/WavePanel.tsx';
import { EVENING, showsSupport } from './CheckInCard.tsx';
import { QuestionPage } from './QuestionCard.tsx';
import { StillTrueCard } from './StillTrueCard.tsx';

const RECENT = 10;
/** The wave names what a peak was about, so it knows more themes than Patterns shows. */
const THEMES = 40;

export function JournalScreen() {
  const app = useApp();
  const { journal, ratings } = app;
  const nav = useNav();
  const today = useDate();
  const evening = useNow().getHours() >= EVENING;
  useLanding();
  const [data, reload] = useLoad(
    async () => {
      const entries = await journal.list();
      const rated = await ratings.between();
      const measures = await ratings.measures();
      const support = await showsSupport(app, today);
      const pictured = support ? [] : await forPictures(entries);
      await listenAhead(pictured);
      return {
        entries,
        // Not on a hard day.
        wave: support ? null : waveOf(pictured, today, measures, rated, themes(pictured, THEMES)),
        still: support ? null : await app.stillTrue.offer().catch(() => null),
        unfinished: await journal.unfinished(),
        support,
        measures,
        rated,
        past: hasPast([...entries, ...rated], today),
      };
    },
    [today, nav.changes],
  );
  const wroteToday = data?.entries.some((entry) => entryDate(entry) === today);
  return (
    <main className="screen">
      <header className="top">
        <p className="eyebrow">
          {formatDate(today, { weekday: 'long' })} · {formatDate(today, { month: 'short', day: 'numeric' })}
        </p>
      </header>
      <h1>Journal</h1>
      {/* First, or a page that was left would hide below the dock. */}
      {!!data?.unfinished.length && <UnfinishedPages pages={data.unfinished} onChange={reload} />}
      <QuestionPage />
      {data?.still && <StillTrueCard key={data.still.entry.id} offer={data.still} onDone={reload} />}
      {!!data?.wave?.moments.length && <WavePanel wave={data.wave} onOpen={(entryId) => nav.open({ name: 'entry', entryId })} />}
      <section aria-labelledby="earlier">
        <div className="top">
          <h2 id="earlier">Earlier</h2>
          {!!data?.entries.length && (
            <span className="earlier-links">
              {(data.past || data.rated.length > 0) && (
                <button className="soft-link" onClick={() => nav.open({ name: 'patterns' })}>
                  Patterns
                </button>
              )}
              <button className="soft-link" onClick={() => nav.open({ name: 'entries' })}>
                See all
              </button>
            </span>
          )}
        </div>
        {data?.entries.length === 0 && <p className="muted">Nothing here yet. Your entries will be kept on this page.</p>}
        <div className="strip">
          {data?.entries.slice(0, RECENT).map((entry) => (
            <button key={entry.id} className="slip" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
              <span className="eyebrow">{slipDate(entryDate(entry))}</span>
              <span className="slip-text">{entry.text}</span>
            </button>
          ))}
        </div>
        {data && !data.support && wroteToday && data.measures.length > 0 && !data.rated.some(({ date }) => date === today) && (
          <button className="soft-link rate-day" onClick={() => nav.open({ name: 'check-in' })}>
            {evening ? 'How was the day?' : 'How is the day so far?'} <span>Rate it</span>
          </button>
        )}
      </section>
    </main>
  );
}

/** Pages that were started and never saved, such as an answer to yesterday's question. */
function UnfinishedPages({ pages, onChange }: { pages: Unfinished[]; onChange: () => Promise<void> }) {
  const { journal } = useApp();
  const nav = useNav();
  const { run } = useAction();

  const open = ({ questionId, entryId }: Unfinished) =>
    nav.open(entryId ? { name: 'edit', entryId } : { name: 'write', questionId: questionId ?? undefined });

  async function discard({ key, text }: Unfinished) {
    await journal.removeDraft(key);
    nav.say('Discarded', () => journal.saveDraft(key, text));
    await onChange();
  }

  return (
    <section className="fits" aria-labelledby="unfinished">
      <h2 id="unfinished">Unfinished</h2>
      <ul className="unfinished">
        {pages.map((page) => (
          <li key={page.key}>
            <button onClick={() => open(page)}>
              <span className="muted">{page.entryId ? 'Edit' : page.questionId ? 'Answer' : 'Page'}</span> <q>{page.text.trim()}</q>
            </button>
            <button
              className="icon-button"
              aria-label={`Discard “${page.text.trim().slice(0, 40)}”`}
              onClick={() => run(() => discard(page), 'This could not be discarded. Please try again.')}
            >
              <CloseIcon />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const slipDate = (date: string) =>
  `${formatDate(date, { weekday: 'short' })} · ${formatDate(date, { month: 'short', day: 'numeric' })}`;

const plain = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'");

/** Where these words stand in a text. Null if one of them is missing. */
function find(text: string, words: string[]): Place[] | null {
  const small = plain(text);
  const places = words.map((word) => ({ start: small.indexOf(word), end: small.indexOf(word) + word.length, negated: false }));
  return places.every(({ start }) => start >= 0) ? places.sort((a, b) => a.start - b.start) : null;
}

export function EntriesPage() {
  const { journal } = useApp();
  const nav = useNav();
  const [entries] = useLoad(() => journal.list());
  const [search, setSearch] = useState('');
  const thisYear = useDate().slice(0, 4);
  const words = plain(search).split(/\s+/).filter(Boolean);
  const found = entries?.flatMap((entry) => {
    const places = find(entry.text, words);
    // "November" finds what was written then.
    const day = places ?? find(formatDate(entryDate(entry), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), words);
    return day ? [{ entry, pieces: words.length > 0 && places ? clip(entry.text, places) : [] }] : [];
  });
  return (
    <main className="screen plain">
      <PageBar />
      <h1>All entries</h1>
      {!!entries?.length && (
        <label className="field search">
          <span className="hidden">Search</span>
          <input type="search" placeholder="Search" enterKeyHint="search" autoCorrect="off" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      )}
      <p className={words.length > 0 && found?.length === 0 ? 'muted' : 'hidden'} role="status">
        {words.length === 0 || !found ? '' : found.length === 0 ? 'Nothing found.' : `${found.length} found`}
      </p>
      <div className="entry-list">
        {found?.map(({ entry, pieces }) => {
          const date = entryDate(entry);
          return (
            <button key={entry.id} className="entry-row" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
              <span className="eyebrow">
                {[
                  formatDate(date, { weekday: 'short', month: 'short', day: 'numeric', year: date.startsWith(thisYear) ? undefined : 'numeric' }),
                  ...tagsToShow(entry),
                ].join(' · ')}
              </span>
              <p>{pieces.length > 0 ? <Pieces pieces={pieces} /> : entry.text}</p>
            </button>
          );
        })}
      </div>
    </main>
  );
}
