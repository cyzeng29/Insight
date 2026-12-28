import { useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, type App } from '../app.ts';
import { borrowed, daysFor, goodDays, keepLine, layOver, type GoodDay, type Laid } from '../core/borrow.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { readAhead } from '../core/patterns.ts';
import { dayPlan, type Occurrence } from '../core/schedule.ts';
import { formatTime } from '../core/words.ts';
import { BorrowDial } from '../ui/BorrowDial.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { showsSupport } from './CheckInCard.tsx';

/** Good past days, or none while the support card is on Today. */
async function findDays(app: App, today: string): Promise<GoodDay[]> {
  const { events, journal, ratings, settings } = app;
  if (await showsSupport(app, today)) return [];
  const rated = await ratings.between(undefined, addDays(today, -1));
  if (rated.length === 0) return [];
  const entries = await journal.list();
  await readAhead(entries);
  const past = await events.between(rated[0]!.date, addDays(today, -1));
  return goodDays(await ratings.measures(), rated, entries, past, today, await settings.get('supportDate'));
}

/** For the button: read once for a few seconds, because a turning wheel asks for many days in a row. */
let recent: { at: number; today: string; days: Promise<GoodDay[]> } | undefined;
function recentDays(app: App, today: string): Promise<GoodDay[]> {
  if (!recent || recent.today !== today || performance.now() - recent.at > 5000) recent = { at: performance.now(), today, days: findDays(app, today) };
  return recent.days;
}

/** The last answers by date, so that the button is there at once when a screen is drawn again. */
const known = new Map<string, boolean>();

/** The way to the page, for a day that is still to come. Only if there is a good day to borrow from. */
export function BorrowButton({ date }: { date: string }) {
  const app = useApp();
  const nav = useNav();
  const today = useDate();
  // A new object each time, so that the button is drawn again.
  useLoad(async () => {
    // The support card may have come within these seconds.
    const some = date > today && !(await showsSupport(app, today)) && daysFor(await recentDays(app, today), await app.agenda.between(date, date), date).length > 0;
    known.set(date, some);
    return { some };
  }, [date, today, nav.changes]);
  if (!known.get(date)) return null;
  return (
    <button className="glass pill" onClick={() => nav.open({ name: 'borrow', date })}>
      Borrow a day
    </button>
  );
}

/** Lays what was done for life on a good past day over a coming one. What fits can be kept. */
export function BorrowPage({ date }: { date: string }) {
  const app = useApp();
  const { agenda, events, life } = app;
  const nav = useNav();
  const { run, busy } = useAction();
  const today = useDate();
  const [data] = useLoad(
    async () => {
      const planned = await agenda.between(date, date);
      return {
        days: date > today ? daysFor(await findDays(app, today), planned, date) : [],
        planned,
        again: new Set((await life.list()).filter(({ type }) => type === 'resolution').map(({ id }) => id)),
      };
    },
    [date, today, nav.changes],
  );
  const [from, setFrom] = useState<string>();
  /** What the user does not want, by event. Everything that fits is lit at first. */
  const [left, setLeft] = useState<string[]>([]);
  if (!data) return null;
  const { days, planned, again } = data;
  const day = days.find((one) => one.date === from) ?? days[0];
  const laid = day ? layOver(day.life, planned, date) : [];
  const kept = laid.filter(({ one, taken }) => !taken && !left.includes(one.eventId)).map(({ one }) => one);
  const toggle = ({ eventId }: Occurrence) => setLeft(left.includes(eventId) ? left.filter((id) => id !== eventId) : [...left, eventId]);
  const name = date === addDays(today, 1) ? 'Tomorrow' : formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' });

  const keep = () =>
    run(async () => {
      const ids = await events.add(kept.map((one) => borrowed(one, date, again)));
      nav.back();
      nav.say(`Added to ${date === addDays(today, 1) ? 'tomorrow' : formatDate(date, { weekday: 'long' })}`, () => events.remove(ids));
    });

  return (
    <main className="screen plain borrow">
      <PageBar label={name} />
      <h1>Borrow a day</h1>
      {!day ? (
        <p className="muted">Nothing from a good day fits here.</p>
      ) : (
        <>
          <p className="muted small">Use a good day again. Choose one, and keep what fits.</p>
          <div className="borrow-days" role="group" aria-label="Good days">
            {days.map((one) => (
              <button
                key={one.date}
                className="glass"
                aria-pressed={one === day}
                onClick={() => {
                  setFrom(one.date);
                  setLeft([]);
                }}
              >
                <b>{formatDate(one.date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>
                <span className="small">
                  {one.best.name} {one.best.value}
                </span>
              </button>
            ))}
          </div>
          <BorrowDial
            key={day.date}
            plan={dayPlan(planned, date)}
            laid={laid}
            kept={kept}
            title={formatDate(date, { weekday: 'long' })}
            from={formatDate(day.date, { month: 'short', day: 'numeric' })}
            onToggle={toggle}
          />
          <ul className="borrow-list glass">
            {laid.map(({ one, taken }: Laid) => (
              <li key={one.eventId}>
                <label>
                  <input type="checkbox" disabled={!!taken} checked={kept.includes(one)} onChange={() => toggle(one)} />
                  <span>{one.title}</span>
                  <span className="small muted">{taken ?? formatTime(one.start)}</span>
                </label>
              </li>
            ))}
          </ul>
          <button className="button life-button" disabled={kept.length === 0 || busy} onClick={keep}>
            {keepLine(kept.length)}
          </button>
        </>
      )}
    </main>
  );
}
