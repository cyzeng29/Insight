import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import type { Entry } from '../core/journal.ts';
import { mayShow } from '../core/patterns.ts';
import { showsSupport } from './CheckInCard.tsx';

/** What was planned and rated on the day of an entry, in one small box. Not beside a hard page, and not on a hard day. */
export function ThatDay({ entry }: { entry: Entry }) {
  const app = useApp();
  const nav = useNav();
  const today = useDate();
  const { date } = entry;
  const [data] = useLoad(async () => {
    if (!mayShow(entry) || (await showsSupport(app, today))) return null;
    const plans = (await app.agenda.between(date, date)).filter((one) => one.date === date && !needsSupport(one.title));
    const values = new Map((await app.ratings.between(date, date)).map((one) => [one.measureId, one.value]));
    return {
      plans: [...new Set(plans.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start).map(({ title }) => title))],
      rated: (await app.ratings.measures()).filter(({ id }) => values.has(id)).map(({ id, name }) => ({ id, name, value: values.get(id) })),
    };
  }, [entry.id, entry.text, today, nav.changes]);
  if (!data || (data.plans.length === 0 && data.rated.length === 0)) return null;
  return (
    <section className="glass that-day" aria-label="That day">
      {data.plans.length > 0 && (
        <button onClick={() => nav.tab('week', date)}>
          <span className="eyebrow">Plans</span>
          <span>{data.plans.join(' · ')}</span>
        </button>
      )}
      {data.rated.length > 0 && (
        <button onClick={() => nav.open({ name: 'check-in', date })}>
          <span className="eyebrow">Ratings</span>
          <span>
            {data.rated.map(({ id, name, value }) => (
              <span key={id} className="one-rating">
                {name} <b>{value}</b>
              </span>
            ))}
          </span>
        </button>
      )}
    </section>
  );
}
