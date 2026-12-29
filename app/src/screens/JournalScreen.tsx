import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { entryDate } from '../core/journal.ts';
import { PenIcon } from '../ui/icons.tsx';

export function JournalScreen() {
  const { clock, journal } = useApp();
  const nav = useNav();
  const [entries] = useLoad(() => journal.list());
  const thisYear = localDate(clock()).slice(0, 4);
  return (
    <main className="screen">
      <header className="row">
        <h1>Journal</h1>
        <button className="icon-button" aria-label="Write" onClick={() => nav.open({ name: 'write' })}>
          <PenIcon />
        </button>
      </header>
      {entries?.length === 0 && <p className="muted">Nothing here yet. Your entries will be kept on this page.</p>}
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
