import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { entryDate } from '../core/journal.ts';
import { BackIcon } from '../ui/icons.tsx';
import { QuestionPage } from './QuestionCard.tsx';

const RECENT = 10;

export function JournalScreen() {
  const { journal } = useApp();
  const nav = useNav();
  const [data] = useLoad(async () => ({ entries: await journal.list(), streak: await journal.streak() }));
  return (
    <main className="screen">
      <header className="top">
        <p className="eyebrow">Journal</p>
        {!!data?.streak && (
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
      <h1>Tonight’s page</h1>
      <QuestionPage />
      <section aria-labelledby="earlier">
        <div className="top">
          <h2 id="earlier" className="eyebrow">
            Earlier
          </h2>
          {!!data?.entries.length && (
            <button className="soft-link" onClick={() => nav.open({ name: 'entries' })}>
              See all
            </button>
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
      </section>
    </main>
  );
}

const slipDate = (date: string) =>
  `${formatDate(date, { weekday: 'short' })} · ${formatDate(date, { month: 'short', day: 'numeric' })}`;

export function EntriesPage() {
  const { clock, journal } = useApp();
  const nav = useNav();
  const [entries] = useLoad(() => journal.list());
  const thisYear = localDate(clock()).slice(0, 4);
  return (
    <main className="screen plain">
      <header className="bar">
        <button className="icon-button" aria-label="Back" onClick={nav.back}>
          <BackIcon />
        </button>
      </header>
      <h1>All entries</h1>
      <div>
        {entries?.map((entry) => {
          const date = entryDate(entry);
          return (
            <button key={entry.id} className="entry-row" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
              <span className="muted small">
                {formatDate(date, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: date.startsWith(thisYear) ? undefined : 'numeric',
                })}
                {` · ${entry.tags.join(', ')}`}
              </span>
              <p>{entry.text}</p>
            </button>
          );
        })}
      </div>
    </main>
  );
}
