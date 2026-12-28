import { useEffect, useState, type CSSProperties } from 'react';
import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { doneItems, stampLook } from '../core/stamps.ts';
import { freshInk, inkNext } from '../ui/freshInk.ts';
import { PageBar } from '../ui/PageBar.tsx';
import { Stamp } from '../ui/Stamp.tsx';

/** What was done from the bucket list, the newest first. One that was just done is stamped now. */
export function DonePage() {
  const { life } = useApp();
  const nav = useNav();
  const [items, reload] = useLoad(async () => doneItems(await life.list()), [useDate(), nav.changes]);
  useOnReturn(reload);
  const [fresh, setFresh] = useState(freshInk);
  useEffect(() => void inkNext(null), []);
  if (!items) return null;
  return (
    <main className="screen plain">
      <PageBar label="Life" />
      <h1>Done</h1>
      {items.length === 0 && <p className="muted">Nothing here yet.</p>}
      <ul className="done-grid">
        {items.map((item) => (
          <li key={item.id} className="glass" style={{ '--color': `var(--m${stampLook(item.id).color})` } as CSSProperties}>
            <button
              className={fresh === item.id ? 'is-fresh' : undefined}
              aria-label={`${item.title}, done on ${formatDate(item.doneOn!, { month: 'long', day: 'numeric', year: 'numeric' })}`}
              onAnimationEnd={() => setFresh(null)}
              onClick={() => nav.open({ name: 'life-item', itemId: item.id })}
            >
              <Stamp item={item} />
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
