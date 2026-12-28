import { useState } from 'react';
import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { passportLine, passportPages } from '../core/passport.ts';
import type { Occurrence } from '../core/schedule.ts';
import { shortTime } from '../core/words.ts';
import { freshInk, inkNext } from '../ui/freshInk.ts';
import { PlusIcon } from '../ui/icons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { PassportBook } from '../ui/PassportBook.tsx';

const LOOK_AHEAD_DAYS = 60;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What was done from the bucket list, as stamps in a passport. */
export function PassportPage() {
  const { clock, events, life, settings } = useApp();
  const nav = useNav();
  const today = useDate();
  const [data, reload] = useLoad(async () => {
    const pages = passportPages(await life.list());
    const open = new Map(pages.flat().filter(({ item }) => !item.doneOn).map(({ item }) => [item.id, item]));
    const now = clock();
    const minute = now.getHours() * 60 + now.getMinutes();
    const next = (await events.between(today, addDays(today, LOOK_AHEAD_DAYS)))
      .filter((one) => one.lifeItemId && !needsSupport(one.title) && open.has(one.lifeItemId) && (one.date > today || (one.date === today && one.end > minute)))
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
    const quiet = (await settings.get('supportDate')) === today;
    const waiting = freshInk();
    const fresh = !quiet && !still() && pages.flat().some(({ item }) => item.id === waiting && item.doneOn) ? waiting : null;
    // Without the motion the ink is simply there.
    if (!fresh) inkNext(null);
    return { pages, next, quiet, fresh, first: waiting };
  }, [today, nav.changes]);
  useOnReturn(reload);
  const [stamped, setStamped] = useState<string | null>(null);
  if (!data) return null;
  const { pages, next, quiet } = data;
  const fresh = data.fresh === stamped ? null : data.fresh;
  const empty = pages.flat().length === 0;

  return (
    <main className="screen plain passport-screen">
      <PageBar label="Life · Passport">
        <button className="icon-button passport-add" aria-label="Add to Life" onClick={() => nav.open({ name: 'life-item' })}>
          <PlusIcon />
        </button>
      </PageBar>
      <Headline {...passportLine(pages, quiet)} tone="life" />
      <PassportBook
        // Opens at the page of a new stamp.
        key={data.first ?? 'open'}
        pages={pages}
        fresh={fresh}
        onStamped={() => {
          inkNext(null);
          setStamped(data.fresh);
        }}
        onOpen={(itemId) => nav.open({ name: 'life-item', itemId })}
      />
      {empty && <p className="muted">Things you want to do once go in here. When you have done one, it gets its stamp.</p>}
      {next && (
        <section className="next-ink" aria-label="Next ink">
          <p>
            <span className="life small">Next ink</span>
            <b>
              {next.title}, {whenIs(next, today)}
            </b>
          </p>
          <button className="soft-link life" onClick={() => nav.open({ name: 'event', eventId: next.eventId, date: next.date })}>
            See ticket
          </button>
        </section>
      )}
    </main>
  );
}

function whenIs({ date, start, allDay }: Occurrence, today: string): string {
  const day =
    date === today ? 'today' : date === addDays(today, 1) ? 'tomorrow'
    : formatDate(date, date <= addDays(today, 6) ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' });
  return allDay ? day : `${day} at ${shortTime(start)}`;
}
