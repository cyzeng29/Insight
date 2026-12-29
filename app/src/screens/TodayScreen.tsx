import { useLayoutEffect, useRef, useState } from 'react';
import { useApp, useLoad, useNav, useNow, useOnReturn, useSetting } from '../app.ts';
import { addDays, formatDate, greeting, localDate } from '../core/dates.ts';
import { mayClose } from '../core/lived.ts';
import { dayPlan } from '../core/schedule.ts';
import { DayList } from '../ui/DayList.tsx';
import { useLanding } from '../ui/focus.ts';
import { SettingsIcon } from '../ui/icons.tsx';
import { Wheel, type Visit } from '../ui/Wheel.tsx';
import { CheckInCard, showsSupport } from './CheckInCard.tsx';
import { DaySlip, SeasonKey, useMemory } from './DaySlip.tsx';
import { LifeNudge } from './LifeNudge.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { StoryCard } from './StoryCard.tsx';
import { SupportCard } from './SupportCard.tsx';

/** `turns` goes up whenever the user leaves for another tab. */
export function TodayScreen({ turns = 0, newEvents }: { turns?: number; newEvents?: string[] }) {
  const app = useApp();
  const { agenda, settings } = app;
  const nav = useNav();
  const now = useNow();
  const date = localDate(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [view, setView] = useSetting('dayView');
  const [data, reload] = useLoad(
    async () => ({
      support: await showsSupport(app, date),
      name: await settings.get('name'),
      plan: dayPlan(await agenda.between(date, date), date),
    }),
    [date, nav.changes],
  );
  useOnReturn(reload);
  const list = view === 'list';
  useLanding(!!data);

  const memory = useMemory();
  const [visit, setVisit] = useState<Visit>({ day: 0, level: 'day', awake: false });
  const [measureId, setMeasureId] = useState<string>();
  const rated = memory?.measures.filter(({ id }) => memory.ratings.some((one) => one.measureId === id)) ?? [];
  const measure = rated.find(({ id }) => id === measureId) ?? rated[0];
  const onSeason = visit.level === 'season';
  /** Away from today, the cards of today make room for what the other day left behind. */
  const away = memory && !list && (visit.day !== 0 || onSeason);

  const day = useRef<HTMLElement>(null);
  const [switched, setSwitched] = useState(false);
  function show(next: 'list' | 'dial') {
    setSwitched(true);
    void setView(next);
  }
  // The button is below the cards, and what it changes may be out of sight above.
  useLayoutEffect(() => {
    if (!switched || !day.current || day.current.getBoundingClientRect().top >= 0) return;
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [list]);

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
      {data?.support && (
        <>
          <h1 className="hidden">Today</h1>
          <SupportCard />
        </>
      )}
      {data && !data.support && (
        // The title keeps its place, and lends it to the key of the season.
        <div className="today-head" data-back={(!list && onSeason) || undefined}>
          <h1>{[greeting(now), data.name].filter(Boolean).join(', ')}</h1>
          {onSeason && !list && <SeasonKey measures={rated} chosen={measure} onChoose={setMeasureId} />}
        </div>
      )}
      {data && view !== undefined && (
        <section ref={day} aria-label="Your day" key={view} className={switched ? 'day-switched' : undefined}>
          {list ? (
            <DayList plan={data.plan} now={minutes} />
          ) : (
            <>
              <Wheel date={date} plan={data.plan} now={minutes} memory={memory} measure={measure} onVisit={setVisit} onFill={data.support ? undefined : reload} turns={turns} newEvents={newEvents} />
              {data.plan.allDay.length > 0 && (
                <p className="center muted small">All day: {data.plan.allDay.map((one) => one.title).join(', ')}</p>
              )}
            </>
          )}
        </section>
      )}
      {/* Both lie in the same place, so that the page never jumps. The cards of today stay as they are. */}
      <div className="day-cards">
        <div className="days-today" inert={away} data-away={away || undefined}>
          {/* The question, how the day was, and at most one thing more. Only the support card above, on a day that needs it. */}
          {data && !data.support && (
            <>
              <QuestionCard onSupport={reload} />
              <CheckInCard />
              <StoryCard otherwise={<LifeNudge onChange={reload} />} />
            </>
          )}
          <div className="under">
            <button className="soft-link" onClick={() => show(list ? 'dial' : 'list')}>
              {list ? 'Show the day as a dial' : 'Show the day as a list'}
            </button>
            <button className="soft-link" onClick={() => nav.open({ name: 'new-event', date })}>
              Add something
            </button>
            {data && !data.support && mayClose(data.plan, date, now) && (
              <button className="soft-link" onClick={() => nav.open({ name: 'ring', date })}>
                How it went
              </button>
            )}
          </div>
        </div>
        {away && (
          <div className="days-other">
            {onSeason && measure && (
              <p className="muted small center">
                Each ring is a week, the newest outside. Thicker means {(measure.high || 'a high number').toLowerCase()}.
              </p>
            )}
            <DaySlip date={addDays(date, visit.day)} memory={memory} />
          </div>
        )}
      </div>
    </main>
  );
}
