import { useAction, useApp, useDate, useLoad, useNav, useNow } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { hasPast } from '../core/firstDay.ts';
import { entryDate, type Unfinished } from '../core/journal.ts';
import { forPictures } from '../core/patterns.ts';
import { byDay } from '../core/ratings.ts';
import { useLanding } from '../ui/focus.ts';
import { CloseIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { PressedFlower } from '../ui/PressedFlower.tsx';
import { MOST, SkyLink } from '../ui/SkyLink.tsx';
import { EVENING, showsSupport } from './CheckInCard.tsx';
import { QuestionPage } from './QuestionCard.tsx';

const RECENT = 10;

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
      return {
        entries,
        // Enough for the slips below, and for the strand.
        pictured: await forPictures(entries, Math.max(RECENT, MOST)),
        streak: await journal.streak(),
        unfinished: await journal.unfinished(),
        support: await showsSupport(app, today),
        measures: await ratings.measures(),
        days: byDay(rated),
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
        {!!data?.streak && !data.support && (
          <p className="streak">
            <span aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <i key={i} className={i < data.streak ? 'on' : undefined} />
              ))}
            </span>
            {data.streak}-day streak
          </p>
        )}
      </header>
      <h1>Journal</h1>
      <QuestionPage />
      {!!data?.unfinished.length && <UnfinishedPages pages={data.unfinished} onChange={reload} />}
      <section aria-labelledby="earlier">
        <div className="top">
          <h2 id="earlier" className="eyebrow">
            Earlier
          </h2>
          {!!data?.entries.length && (
            <span className="earlier-links">
              {data.past && !data.support && (
                <button className="soft-link" onClick={() => nav.open({ name: 'moons' })}>
                  Moons
                </button>
              )}
              {(data.past || data.days.size > 0) && (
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
              {!data.support && data.pictured.includes(entry) && (
                <PressedFlower measures={data.measures} values={data.days.get(entryDate(entry))} date={entryDate(entry)} />
              )}
            </button>
          ))}
        </div>
        {data && !data.support && <SkyLink entries={data.pictured} onOpen={data.past ? () => nav.open({ name: 'sky' }) : null} />}
        {data && !data.support && wroteToday && data.measures.length > 0 && !data.days.has(today) && (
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
      <h2 id="unfinished" className="eyebrow">
        Unfinished
      </h2>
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

export function EntriesPage() {
  const { journal } = useApp();
  const nav = useNav();
  const [entries] = useLoad(() => journal.list());
  const thisYear = useDate().slice(0, 4);
  return (
    <main className="screen plain">
      <PageBar label="Journal" />
      <h1>All entries</h1>
      <div>
        {entries?.map((entry) => {
          const date = entryDate(entry);
          return (
            <button key={entry.id} className="entry-row" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
              <span className="eyebrow">
                {formatDate(date, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: date.startsWith(thisYear) ? undefined : 'numeric',
                })}
                {entry.tags.length > 0 && ` · ${entry.tags.join(', ')}`}
              </span>
              <p>{entry.text}</p>
            </button>
          );
        })}
      </div>
    </main>
  );
}
