import type { CSSProperties } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { forPictures } from '../core/patterns.ts';
import { doneItems, stampLook } from '../core/stamps.ts';
import { PageBar } from '../ui/PageBar.tsx';
import { Stamp } from '../ui/Stamp.tsx';

/** Something that was done, and what was written that day. */
export function MemoryPage({ itemId }: { itemId: string }) {
  const { journal, life } = useApp();
  const nav = useNav();
  const [data] = useLoad(async () => {
    const item = doneItems(await life.list()).find(({ id }) => id === itemId) ?? null;
    const written = item ? (await journal.list()).filter(({ date }) => date === item.doneOn) : [];
    return { item, written: await forPictures(written) };
  }, [itemId, nav.changes]);
  if (!data) return null;
  const { item, written } = data;
  if (!item) {
    return (
      <main className="screen plain">
        <PageBar label="Done" />
        <h1>Not here any more</h1>
      </main>
    );
  }
  return (
    <main className="screen plain memory">
      <PageBar label="Done">
        {/* In place of this page, so that Back leads to the others also when it is deleted there. */}
        <button className="soft-link" onClick={() => nav.swap({ name: 'life-item', itemId })}>
          Edit
        </button>
      </PageBar>
      <h1 className="hidden">{item.title}</h1>
      <figure className="glass" role="img" aria-label={`Done on ${formatDate(item.doneOn!, { month: 'long', day: 'numeric', year: 'numeric' })}`} style={{ '--color': `var(--m${stampLook(item.id).color})` } as CSSProperties}>
        <Stamp item={item} />
      </figure>
      <p className="muted small">
        On your list since {formatDate(item.since, { month: 'long', day: 'numeric' })}
      </p>
      {written.length > 0 && (
        <section aria-label="Written that day">
          <h2>That day</h2>
          <ul>
            {written.map(({ id, text }) => (
              <li key={id}>
                <button className="glass" onClick={() => nav.open({ name: 'entry', entryId: id })}>
                  <span>{text}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
