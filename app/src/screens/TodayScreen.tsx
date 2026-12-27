import { useApp, useLoad, useNav, useNow, useOnReturn, useSetting } from '../app.ts';
import { formatDate, greeting, localDate } from '../core/dates.ts';
import { todayLine } from '../core/headlines.ts';
import { dayPlan } from '../core/schedule.ts';
import { DayList } from '../ui/DayList.tsx';
import { useLanding } from '../ui/focus.ts';
import { SettingsIcon } from '../ui/icons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { Wheel } from '../ui/Wheel.tsx';
import { CheckInCard } from './CheckInCard.tsx';
import { LifeNudge } from './LifeNudge.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { StoryCard } from './StoryCard.tsx';

export function TodayScreen() {
  const { agenda, settings } = useApp();
  const nav = useNav();
  const now = useNow();
  const date = localDate(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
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
  useLanding(!!data);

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
            <DayList plan={data.plan} now={minutes} />
          ) : (
            <>
              <Wheel date={date} plan={data.plan} now={minutes} />
              {data.plan.allDay.length > 0 && (
                <p className="center muted small">All day: {data.plan.allDay.map((one) => one.title).join(', ')}</p>
              )}
            </>
          )}
        </section>
      )}
      <QuestionCard />
      <CheckInCard />
      <StoryCard />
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
