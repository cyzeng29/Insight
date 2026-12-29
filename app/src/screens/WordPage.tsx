import { useState } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { daysOf, forPictures, phrase, placesOf, themeOf } from '../core/patterns.ts';
import { clip } from '../core/quote.ts';
import { PageBar } from '../ui/PageBar.tsx';
import { Pieces } from '../ui/Similar.tsx';

/** A long list starts with the latest ones. */
const AT_ONCE = 20;

/** The same days as in Patterns, which leaves out those on which it did not happen. */
function daysLine({ days, leftOut, doing }: { days: number; leftOut: number; doing: boolean }): string {
  const all = `You wrote about it on ${days} ${days === 1 ? 'day' : 'days'}.`;
  if (leftOut === 0 || !doing) return all;
  return `${all} ${leftOut < days ? `On ${leftOut} of them it` : 'It'} was only a plan, or did not happen.`;
}

/** Everything the user wrote about one theme, newest first. With a measure, each has that day's number. */
export function WordPage({ theme: id, measureId }: { theme: string; measureId?: string }) {
  const { journal, ratings } = useApp();
  const nav = useNav();
  const [all, setAll] = useState(false);
  const [data] = useLoad(async () => {
    const entries = await forPictures(await journal.list());
    const theme = themeOf(id, entries);
    const ids = new Set(theme?.entryIds);
    const measure = (await ratings.measures()).find((one) => one.id === measureId);
    const numbers = new Map((await ratings.between()).filter((one) => one.measureId === measureId).map(({ date, value }) => [date, value]));
    return {
      count: theme && daysOf(theme, entries),
      about: theme ? phrase(theme, entries) : id,
      found: entries.filter((entry) => ids.has(entry.id)).map((entry) => ({ entry, pieces: clip(entry.text, placesOf(entry, id)) })),
      measure,
      numbers,
    };
  }, [id, nav.changes]);
  if (!data) return null;
  const { about, count, found, measure, numbers } = data;
  const other = found.length > 0 && found[0]!.entry.date.slice(0, 4) !== found.at(-1)!.entry.date.slice(0, 4);

  return (
    <main className="screen plain word-page">
      <PageBar label="Journal" />
      <h1>{about[0]!.toUpperCase() + about.slice(1)}</h1>
      <p className="muted">{count ? daysLine(count) : 'Nothing in your journal is about it any more.'}</p>
      <ol>
        {(all ? found : found.slice(0, AT_ONCE)).map(({ entry, pieces }) => (
          <li key={entry.id}>
            <button className="glass" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
              <span className="eyebrow">
                <span>{formatDate(entry.date, { weekday: 'short', month: 'short', day: 'numeric', ...(other ? { year: 'numeric' } : {}) })}</span>
                {measure && numbers.has(entry.date) && (
                  <span>
                    {measure.name} {numbers.get(entry.date)} of 10
                  </span>
                )}
              </span>
              <span className="passage">
                <Pieces pieces={pieces} />
              </span>
            </button>
          </li>
        ))}
      </ol>
      {!all && found.length > AT_ONCE && (
        <button className="soft-link" onClick={() => setAll(true)}>
          Show all
        </button>
      )}
    </main>
  );
}
