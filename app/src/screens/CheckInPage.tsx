import { useRef, useState } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { mayShow } from '../core/patterns.ts';
import { usualOf } from '../core/ratings.ts';
import { BackIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { betterThanUsual } from '../ui/series.ts';
import { ShapeDial } from '../ui/ShapeDial.tsx';
import { showsSupport } from './CheckInCard.tsx';

/** The title says which day it is. */
function titleOf(date: string, today: string): string {
  if (date === today) return 'Rate today';
  if (date === addDays(today, -1)) return 'Rate yesterday';
  return `Rate ${formatDate(date, date > addDays(today, -7) ? { weekday: 'long' } : { month: 'long', day: 'numeric' })}`;
}

/** Nothing is compared while the support card shows, or on a day with a page that needed care. */
const NOTHING = new Map<string, number>();

/** Rates one day. Every change is saved at once, so there is nothing to finish. */
export function CheckInPage({ date }: { date?: string }) {
  const app = useApp();
  const { journal, ratings } = app;
  const nav = useNav();
  const today = useDate();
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
    const [measures, before] = [await ratings.measures(), await ratings.between(addDays(day, -14), day)];
    const calm = !(await showsSupport(app, today)) && (await journal.list()).every((entry) => entry.date !== day || mayShow(entry));
    return {
      known, measures,
      values: new Map(before.filter((one) => one.date === day).map((one) => [one.measureId, one.value])),
      usual: calm ? usualOf(before, day) : NOTHING,
    };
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

  /** One or two are bars, and have no outline. */
  const whole = (data?.measures.length ?? 0) > 2;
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
      <h1>{titleOf(day, today)}</h1>
      {day === opened && day < today && <p className="muted small still-for">This is for {formatDate(day, { weekday: 'long' })}.</p>}
      {/* The shape stays while another day loads, and then moves over to it. */}
      {data && (
        <>
          {data.measures.length === 0 && <p className="muted">There is nothing to rate yet.</p>}
          {data.measures.length > 0 && (
            <ShapeDial
              label={formatDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}
              isToday={day === today}
              measures={data.measures}
              values={values}
              usual={data.usual}
              onRate={rate}
            >
              <p className="muted small compared">
                {whole && data.usual.size > 2 && (
                  <span>
                    <i /> Your usual
                  </span>
                )}
                <span>
                  {values.size > 0 ? betterThanUsual(data.measures, values, data.usual) : whole ? 'Drag a corner, or tap where it should be.' : 'Drag a bar, or tap it.'}
                </span>
              </p>
            </ShapeDial>
          )}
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
        </>
      )}
    </main>
  );
}
