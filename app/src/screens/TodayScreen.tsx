import { useEffect, useState } from 'react';
import { useApp, useLoad, useNav, useOnReturn, useSetting } from '../app.ts';
import { formatDate, greeting, localDate } from '../core/dates.ts';
import { dayPlan } from '../core/schedule.ts';
import { DayDial } from '../ui/DayDial.tsx';
import { DayList } from '../ui/DayList.tsx';
import { Choice } from '../ui/EventFields.tsx';
import { SettingsIcon } from '../ui/icons.tsx';
import { LifeNudge } from './LifeNudge.tsx';
import { QuestionCard } from './QuestionCard.tsx';

export function TodayScreen() {
  const { agenda, journal, settings } = useApp();
  const nav = useNav();
  const now = useNow();
  const date = localDate(now);
  const [view, setView] = useSetting('dayView');
  const [data, reload] = useLoad(
    async () => ({
      name: await settings.get('name'),
      streak: await journal.streak(),
      plan: dayPlan(await agenda.between(date, date), date),
    }),
    [date, nav.changes],
  );
  useOnReturn(reload);

  return (
    <main className="screen">
      <header className="bar">
        <p className="muted">{formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <button className="icon-button" aria-label="Settings" onClick={() => nav.open({ name: 'settings' })}>
          <SettingsIcon />
        </button>
      </header>
      <h1>
        {greeting(now)}
        {data?.name && `, ${data.name}`}
      </h1>
      {data && view !== undefined && (
        <section className="stack" aria-label="Your day">
          {view === 'list' ? (
            <DayList plan={data.plan} />
          ) : (
            <>
              <DayDial plan={data.plan} now={now.getHours() * 60 + now.getMinutes()} />
              {data.plan.allDay.length > 0 && <p className="center">Today: {data.plan.allDay.map((one) => one.title).join(', ')}</p>}
            </>
          )}
          <div className="row">
            <Choice
              label="Show the day as"
              options={[
                ['dial', 'Dial'],
                ['list', 'List'],
              ]}
              value={view ?? 'dial'}
              onChange={setView}
            />
            <button className="link" onClick={() => nav.open({ name: 'new-event', date })}>
              Add something
            </button>
          </div>
        </section>
      )}
      <QuestionCard />
      <LifeNudge onChange={reload} />
      {data && data.streak > 1 && <p className="muted">You have written {data.streak} days in a row.</p>}
    </main>
  );
}

/** The current time, moving with the clock. */
function useNow(): Date {
  const { clock } = useApp();
  const [now, setNow] = useState(clock);
  useEffect(() => {
    const timer = setInterval(() => setNow(clock()), 20_000);
    return () => clearInterval(timer);
  }, [clock]);
  useOnReturn(() => setNow(clock()));
  return now;
}
