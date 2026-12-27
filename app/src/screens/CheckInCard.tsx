import { useApp, useDate, useLoad, useNav, useNow } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { color, Flower } from '../ui/Flower.tsx';

/** From when on the day is looked back on. */
export const EVENING = 17;

/** Lab: today's check-in on the Today screen. It makes room when the support card is there. */
export function CheckInCard() {
  const { journal, ratings, settings } = useApp();
  const nav = useNav();
  const date = useDate();
  const evening = useNow().getHours() >= EVENING;
  const [data] = useLoad(async () => {
    const support =
      (await settings.get('supportDate')) === date ||
      (await journal.list()).some((entry) => entry.aiCheck === 'waiting' && needsSupport(entry.text));
    return { support, measures: await ratings.measures(), values: await ratings.on(date) };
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
                <span>{measure.name}</span> <b>{values.get(measure.id)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Open a petal for each thing.</p>
        )}
      </div>
    </section>
  );
}
