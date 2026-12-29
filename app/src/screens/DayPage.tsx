import { useApp, useLoad, useNav, useNow, useOnReturn } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { mayClose } from '../core/lived.ts';
import { dayPlan } from '../core/schedule.ts';
import { EventRow } from '../ui/DayList.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { DaySlip, useMemory } from './DaySlip.tsx';

/** One day, from the story of its week: what was planned, written and rated. */
export function DayPage({ date }: { date: string }) {
  const { agenda } = useApp();
  const nav = useNav();
  const now = useNow();
  const memory = useMemory();
  const [plan, reload] = useLoad(async () => dayPlan(await agenda.between(date, date), date), [date, nav.changes]);
  useOnReturn(reload);
  if (!plan) return null;
  const all = [...plan.allDay, ...plan.blocks];
  return (
    <main className="screen plain day-page">
      <PageBar label={formatDate(date, { month: 'long', day: 'numeric' })} />
      <h1>{formatDate(date, { weekday: 'long' })}</h1>
      {all.length === 0 && <p className="muted">Nothing planned.</p>}
      {all.length > 0 && (
        <ul className="list" aria-label="What was planned">
          {all.map((one) => (
            <li key={`${one.eventId}-${one.date}-${one.start}`}>
              <EventRow one={one} />
            </li>
          ))}
        </ul>
      )}
      {mayClose(plan, date, now) && (
        <button className="glass pill" onClick={() => nav.open({ name: 'ring', date })}>
          How it went
        </button>
      )}
      {memory && <DaySlip date={date} memory={memory} label="Written and rated" />}
    </main>
  );
}
