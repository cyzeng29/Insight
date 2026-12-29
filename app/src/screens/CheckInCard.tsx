import { useApp, useDate, useLoad, useNav, type App } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays } from '../core/dates.ts';
import { usualOf } from '../core/ratings.ts';
import { betterThanUsual } from '../ui/series.ts';
import { Shape } from '../ui/Shape.tsx';

/** From when on the day is looked back on. */
export const EVENING = 17;

/** Whether the support card is there today, or will be once an entry is checked. */
export const showsSupport = async ({ journal, settings }: App, date: string): Promise<boolean> =>
  (await settings.get('supportDate')) === date ||
  (await journal.list()).some((entry) => entry.aiCheck === 'waiting' && needsSupport(entry.text));

/** Lab: today's check-in on the Today screen. It makes room when the support card is there. */
export function CheckInCard() {
  const app = useApp();
  const { ratings } = app;
  const nav = useNav();
  const date = useDate();
  const [data] = useLoad(async () => {
    const all = await ratings.between(addDays(date, -14), date);
    return {
      support: await showsSupport(app, date),
      measures: await ratings.measures(),
      values: new Map(all.filter((one) => one.date === date).map((one) => [one.measureId, one.value])),
      usual: usualOf(all, date),
    };
  }, [date, nav.changes]);
  if (!data || data.support) return null;
  const { measures, values, usual } = data;
  const rated = measures.filter(({ id }) => values.has(id));

  return (
    <section className="day-card" aria-label="Check-in">
      <Shape measures={measures} values={values} usual={usual} />
      <div>
        <button className="day-card-title whole" onClick={() => nav.open({ name: 'check-in' })}>
          {rated.length > 0 ? 'Your day' : 'Rate today'}
        </button>
        <p className="muted small">
          {rated.length === 0 ? 'How it was, from 0 to 10.' : betterThanUsual(measures, values, usual) || `${rated.length} of ${measures.length} rated`}
        </p>
        {/* The shape shows the numbers. This says them. */}
        <ul className="hidden">
          {rated.map(({ id, name }) => (
            <li key={id}>
              {name} {values.get(id)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
