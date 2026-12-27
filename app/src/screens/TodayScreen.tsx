import { useEffect, useState } from 'react';
import { useApp, useLoad, useNav, useOnReturn, useSetting } from '../app.ts';
import { formatDate, greeting, localDate } from '../core/dates.ts';
import { todayLine } from '../core/headlines.ts';
import { dayPlan } from '../core/schedule.ts';
import { DayDial } from '../ui/DayDial.tsx';
import { DayList } from '../ui/DayList.tsx';
import { SettingsIcon } from '../ui/icons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { LifeNudge } from './LifeNudge.tsx';
import { QuestionCard } from './QuestionCard.tsx';

export function TodayScreen() {
  const { agenda, settings } = useApp();
  const nav = useNav();
  const now = useNow();
  const date = localDate(now);
  const [view, setView] = useSetting('dayView');
  const [data, reload] = useLoad(
    async () => ({
      name: await settings.get('name'),
      plan: dayPlan(await agenda.between(date, date), date),
    }),
    [date, nav.changes],
  );
  useOnReturn(reload);
  const line = data && todayLine(data.plan);
  const list = view === 'list';

  return (
    <main className="screen">
      <header className="top">
        <p className="eyebrow">
          {formatDate(date, { weekday: 'long' })} · {formatDate(date, { month: 'short', day: 'numeric' })}
        </p>
        <span className="brand">
          in·sight
          <button className="icon-button" aria-label="Settings" onClick={() => nav.open({ name: 'settings' })}>
            <SettingsIcon />
          </button>
        </span>
      </header>
      {line && <Headline lead={`${greeting(now)}${data.name ? `, ${data.name}` : ''}. ${line.lead}`} accent={line.accent} tone="life" />}
      {data && view !== undefined && (
        <section aria-label="Your day">
          {list ? (
            <DayList plan={data.plan} />
          ) : (
            <>
              <DayDial plan={data.plan} now={now.getHours() * 60 + now.getMinutes()} />
              {data.plan.allDay.length > 0 && (
                <p className="center muted small">All day: {data.plan.allDay.map((one) => one.title).join(', ')}</p>
              )}
            </>
          )}
        </section>
      )}
      <QuestionCard />
      <LifeNudge onChange={reload} />
      <div className="under">
        <button className="soft-link" onClick={() => setView(list ? 'dial' : 'list')}>
          {list ? 'Show the day as a dial' : 'Show the day as a list'}
        </button>
        <button className="soft-link" onClick={() => nav.open({ name: 'new-event', date })}>
          Add something
        </button>
      </div>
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
