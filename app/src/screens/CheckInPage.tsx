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
  /** Undefined stays today, also after midnight. */
  const [other, setOther] = useState(date);
  const day = other && other < today ? other : today;
  const [data, reload] = useLoad(
    async () => ({ day, measures: await ratings.measures(), values: await ratings.on(day) }),
    [day, nav.changes],
  );
  /** What was changed here, shown before it is saved. */
  const [changed, setChanged] = useState<Map<string, number | null>>(new Map());
  const saving = useRef(Promise.resolve());

  const key = (id: string) => `${day} ${id}`;
  /** One after the other, so that the last change is the one that stays. */
  function rate(id: string, value: number | null) {
    setChanged((now) => new Map(now).set(key(id), value));
    saving.current = saving.current
      .then(() => ratings.rate(id, day, value))
      .catch(async (error) => {
        console.error('A rating was not saved', error);
        nav.say('This could not be saved. Please try again.');
        await reload();
        setChanged(new Map());
      });
  }

  const values = new Map<string, number>();
  for (const { id } of data?.measures ?? []) {
    const mine = changed.get(key(id));
    const value = mine === undefined ? data?.values.get(id) : mine;
    if (value !== undefined && value !== null) values.set(id, value);
  }

  return (
    <main className="screen plain check-in">
      <PageBar label={formatDate(day, { weekday: 'short', month: 'short', day: 'numeric' })} close>
        <div className="arrows">
          <button className="icon-button" aria-label="Previous day" onClick={() => setOther(addDays(day, -1))}>
            <BackIcon />
          </button>
          <button
            className="icon-button flip"
            aria-label="Next day"
            disabled={day === today}
            onClick={() => setOther(addDays(day, 1))}
          >
            <BackIcon />
          </button>
        </div>
      </PageBar>
      <Headline {...asks(day, today, evening)} tone="life" />
      {data?.day === day &&
        (data.measures.length > 0 ? (
          <PetalDial label={formatDate(day, { weekday: 'long', month: 'long', day: 'numeric' })} measures={data.measures} values={values} onRate={rate} />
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
