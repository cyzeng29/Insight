import { useApp, useDate, useLoad, useNav, useOnReturn, type App } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays } from '../core/dates.ts';
import { usualOf, type Measure } from '../core/ratings.ts';
import { Shape } from '../ui/Shape.tsx';

export { EVENING } from '../core/nextAsk.ts';

/** Whether the support card is there today, or will be once an entry is checked. */
export const showsSupport = async ({ journal, settings }: App, date: string): Promise<boolean> =>
  (await settings.get('supportDate')) === date ||
  (await journal.list()).some((entry) => entry.aiCheck === 'waiting' && needsSupport(entry.text));

export interface CheckIn {
  measures: Measure[];
  rated: boolean;
  usual: Map<string, number>;
}
export function useCheckIn(): CheckIn | undefined {
  const { ratings } = useApp();
  const nav = useNav();
  const date = useDate();
  const [data, reload] = useLoad(async () => {
    const all = await ratings.between(addDays(date, -14), date);
    const measures = await ratings.measures();
    return { measures, rated: all.some((one) => one.date === date && measures.some(({ id }) => id === one.measureId)), usual: usualOf(all, date) };
  }, [date, nav.changes]);
  useOnReturn(reload);
  return data;
}

const NONE = new Map<string, number>();

/** Asks how the day was. */
export function CheckInCard({ checkIn: { measures, usual } }: { checkIn: CheckIn }) {
  const nav = useNav();
  return (
    <section className="day-card" aria-label="Check-in">
      <Shape measures={measures} values={NONE} usual={usual} />
      <div>
        <button className="day-card-title whole" onClick={() => nav.open({ name: 'check-in' })}>
          Rate today
        </button>
        <p className="muted small">How it was, from 0 to 10.</p>
      </div>
    </section>
  );
}
