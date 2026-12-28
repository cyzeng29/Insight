import { useApp, useDate, useLoad, useNav, useNow, type App } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { color, Flower } from '../ui/Flower.tsx';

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
  const evening = useNow().getHours() >= EVENING;
  const [data] = useLoad(async () => {
    return { support: await showsSupport(app, date), measures: await ratings.measures(), values: await ratings.on(date) };
  }, [date, nav.changes]);
  if (!data || data.support) return null;
  const { measures, values } = data;
  const rated = measures.filter(({ id }) => values.has(id));

  return (
    <section className="day-card" aria-label="Check-in">
      <Flower measures={measures} values={values} />
      <div>
        <button className="day-card-title whole" onClick={() => nav.open({ name: 'check-in' })}>
          {rated.length > 0 ? 'Your day' : evening ? 'How was today?' : 'How is today so far?'}
        </button>
        {rated.length > 0 ? (
          <ul>
            {rated.map((measure) => (
              <li key={measure.id}>
                <i className="spot" style={{ background: color(measure) }} />
                {measure.name}
                {/* A low number is hard to meet again on every visit, so it is only said. The petals show it. */}
                <span className="hidden"> {values.get(measure.id)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Rate any of these, 0 to 10.</p>
        )}
      </div>
    </section>
  );
}
