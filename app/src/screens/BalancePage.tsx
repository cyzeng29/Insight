import { useState, type CSSProperties } from 'react';
import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { hoursByDay, leanOf, shareOf, toGoal } from '../core/balance.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { totalsOf, weekDates, weekStart } from '../core/schedule.ts';
import { DEFAULT_LIFE_GOAL } from '../core/settings.ts';
import { formatTime, shortSpan } from '../core/words.ts';
import { BackIcon, PlusIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { BalanceBar } from '../ui/WeekPanel.tsx';
import { showsSupport } from './CheckInCard.tsx';
import { useNudge } from './LifeNudge.tsx';

/** The hours of work and life in a week: against the goal, and day by day. */
export function BalancePage({ monday: first }: { monday: string }) {
  const app = useApp();
  const { agenda, settings } = app;
  const nav = useNav();
  const today = useDate();
  const [monday, setMonday] = useState(first);
  const [data, reload] = useLoad(async () => {
    const all = await agenda.between(monday, addDays(monday, 6));
    return {
      monday,
      days: hoursByDay(all, weekDates(monday)),
      totals: totalsOf(all, monday),
      goal: (await settings.get('lifeGoal')) ?? DEFAULT_LIFE_GOAL,
      support: await showsSupport(app, today),
    };
  }, [monday, today, nav.changes]);
  useOnReturn(reload);
  const nudge = useNudge(reload);
  if (!data) return null;

  const { days, totals, goal } = data;
  const { work, life, uncounted } = totals;
  const share = Math.round(shareOf(work, life));
  const lean = leanOf(work, life, goal);
  // What is over cannot change any more, and a hard day asks for nothing.
  const ahead = data.monday >= weekStart(today) && !data.support;
  const way = ahead ? toGoal(work, life, goal) : null;
  const idea = way && nudge.idea && weekStart(nudge.idea.date) === data.monday ? nudge.idea : null;
  const most = Math.max(4 * 60, ...days.flatMap((day) => [day.work, day.life]));
  const range = `${formatDate(data.monday, { month: 'short', day: 'numeric' })}–${formatDate(addDays(data.monday, 6), {
    month: data.monday.slice(5, 7) === addDays(data.monday, 6).slice(5, 7) ? undefined : 'short', day: 'numeric',
  })}`;

  return (
    <main className="screen plain balance-page">
      <PageBar label={range}>
        <div className="arrows">
          <button className="icon-button" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}>
            <BackIcon />
          </button>
          <button className="icon-button flip" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}>
            <BackIcon />
          </button>
        </div>
      </PageBar>
      <h1>Balance</h1>

      <section className="glass balance-sum" aria-label="The week">
        <p className="balance-share">
          <b>{share}%</b> life
        </p>
        <BalanceBar totals={totals} goal={goal} />
        <p className="muted small">
          {work + life === 0 ? 'Nothing planned.' : goal === 0 ? 'You have no goal set.' : lean === 'level' ? 'This is close to your goal.' : `This is ${lean === 'under' ? 'below' : 'above'} your goal.`}
          {uncounted > 0 && ` ${uncounted === 1 ? '1 event has' : `${uncounted} events have`} no end time and ${uncounted === 1 ? 'is' : 'are'} not counted.`}
        </p>
      </section>

      {way && (
        <section className="glass balance-way" aria-labelledby="balance-way">
          <h2 id="balance-way">To reach {goal}%</h2>
          <ul>
            {way.add !== null && (
              <li>
                <b className="life">+{shortSpan(way.add)}</b> more life
              </li>
            )}
            {way.add !== null && <li className="muted small">or</li>}
            <li>
              <b className="work">{shortSpan(way.swap)}</b> of work becomes life
            </li>
          </ul>
          {idea && (
            <button className="balance-idea" onClick={() => nudge.add(idea)}>
              <span>
                <b>{idea.item.title}</b>
                <span className="muted small">
                  {formatDate(idea.date, { weekday: 'long' })}, {formatTime(idea.start)} · {shortSpan(idea.end - idea.start)}
                </span>
              </span>
              <PlusIcon />
              <span className="hidden">Add</span>
            </button>
          )}
        </section>
      )}

      <section className="glass balance-days" aria-label="Day by day">
        <p className="balance-heads" aria-hidden="true">
          <span className="work">Work</span>
          <span className="life">Life</span>
        </p>
        <ul>
          {days.map((day) => (
            <li key={day.date}>
              <button
                aria-label={`${formatDate(day.date, { weekday: 'long' })}, ${shortSpan(day.work)} work, ${shortSpan(day.life)} life`}
                onClick={() => nav.tab('week', day.date)}
              >
                <Side kind="work" minutes={day.work} most={most} />
                <span className={day.date === today ? 'is-today' : undefined}>{formatDate(day.date, { weekday: 'short' })}</span>
                <Side kind="life" minutes={day.life} most={most} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

const Side = ({ kind, minutes, most }: { kind: 'work' | 'life'; minutes: number; most: number }) => (
  <span className={`balance-side ${kind}`} style={{ '--part': minutes / most } as CSSProperties}>
    <i />
    <span className="small">{minutes > 0 ? shortSpan(minutes) : ''}</span>
  </span>
);
