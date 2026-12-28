import { useRef, useState } from 'react';
import { useApp, useDate, useLoad, useNav, useNow } from '../app.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { BackIcon } from '../ui/icons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { PetalDial } from '../ui/PetalDial.tsx';
import { EVENING } from './CheckInCard.tsx';

/** The words above the dial. */
function asks(date: string, today: string, evening: boolean): { lead: string; accent: string } {
  if (date === today) return evening ? { lead: 'How was', accent: 'today?' } : { lead: 'How is today', accent: 'so far?' };
  if (date === addDays(today, -1)) return { lead: 'How was', accent: 'yesterday?' };
  const near = date > addDays(today, -7);
  return { lead: 'How was', accent: `${formatDate(date, near ? { weekday: 'long' } : { month: 'long', day: 'numeric' })}?` };
}

/** Rates one day. Every change is saved at once, so there is nothing to finish. */
export function CheckInPage({ date }: { date?: string }) {
  const { ratings } = useApp();
  const nav = useNav();
  const today = useDate();
  const evening = useNow().getHours() >= EVENING;
  /** The day it was opened on. At midnight the page stays with it, and says so. */
  const [opened] = useState(today);
  const [wanted, setWanted] = useState(date ?? today);
  const day = wanted < today ? wanted : today;
  /** What was changed here, shown before it is saved. `n` counts the changes. */
  const [changed, setChanged] = useState<Map<string, { value: number | null; n: number }>>(new Map());
  const count = useRef(0);
  const saving = useRef(Promise.resolve());
  const [data, reload] = useLoad(async () => {
    // What is read after these changes were saved is newer than they are: the day may have been changed on another page.
    const known = count.current;
    await saving.current;
    return { day, known, measures: await ratings.measures(), values: await ratings.on(day) };
  }, [day, nav.changes]);

  const key = (id: string) => `${day} ${id}`;
  /** One after the other, so that the last change is the one that stays. */
  function rate(id: string, value: number | null) {
    const n = ++count.current;
    setChanged((now) => new Map(now).set(key(id), { value, n }));
    saving.current = saving.current
      .then(() => ratings.rate(id, day, value))
      .catch((error) => {
        console.error('A rating was not saved', error);
        nav.say('This could not be saved. Please try again.');
        // Shows what is saved instead. It waits for this one to end.
        void reload();
      });
  }

  const values = new Map<string, number>();
  for (const { id } of data?.measures ?? []) {
    const mine = changed.get(key(id));
    const value = mine && mine.n > data!.known ? mine.value : data!.values.get(id);
    if (value !== undefined && value !== null) values.set(id, value);
  }

  return (
    <main className="screen plain check-in">
      <PageBar label={formatDate(day, { weekday: 'short', month: 'short', day: 'numeric' })} close>
        <div className="arrows">
          <button className="icon-button" aria-label="Previous day" onClick={() => setWanted(addDays(day, -1))}>
            <BackIcon />
          </button>
          <button
            className="icon-button flip"
            aria-label="Next day"
            disabled={day === today}
            onClick={() => setWanted(addDays(day, 1))}
          >
            <BackIcon />
          </button>
        </div>
      </PageBar>
      <Headline {...asks(day, today, evening)} tone="life" />
      {day === opened && day < today && <p className="muted small still-for">This is for {formatDate(day, { weekday: 'long' })}.</p>}
      {data?.day === day &&
        (data.measures.length > 0 ? (
          <PetalDial
            label={formatDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}
            isToday={day === today}
            measures={data.measures} values={values}
            onRate={rate}
          />
        ) : (
          <p className="muted">There is nothing to rate. Add something that matters to you.</p>
        ))}
      <div className="check-in-next">
        {day === today && (
          <button className="button" onClick={() => nav.open({ name: 'write' })}>
            Write about it
          </button>
        )}
        <button className="button quiet" onClick={() => nav.open({ name: 'patterns' })}>
          See patterns
        </button>
      </div>
      <button className="soft-link" onClick={() => nav.open({ name: 'measures' })}>
        Choose what you rate
      </button>
    </main>
  );
}
