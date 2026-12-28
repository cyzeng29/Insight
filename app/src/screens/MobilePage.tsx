import { useEffect, useMemo, useState } from 'react';
import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { addDays, daysBetween, formatDate } from '../core/dates.ts';
import { answerLine, buildMobile, discName, gather, groupWeek, keyOf, leanOf, levelShare, mobileLine, type Group } from '../core/mobile.ts';
import type { Suggestion } from '../core/suggest.ts';
import { weekDates, weekStart, weekTotals } from '../core/schedule.ts';
import { DEFAULT_LIFE_GOAL } from '../core/settings.ts';
import { formatBlock, formatTime, shortSpan } from '../core/words.ts';
import { widthOf } from '../ui/DayDial.tsx';
import { BackIcon, CloseIcon } from '../ui/icons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { WeekMobile } from '../ui/WeekMobile.tsx';
import { showsSupport } from './CheckInCard.tsx';
import { useNudge } from './LifeNudge.tsx';

const ROOM = { width: 353, height: 400 };

/** Names are measured, so they have to wait for their font. */
function useFonts(): boolean {
  const [ready, setReady] = useState(document.fonts.status === 'loaded');
  useEffect(() => void document.fonts.ready.then(() => setReady(true)), []);
  return ready;
}

/** The week as a mobile: work on one arm, life on the other, and every disc as heavy as its hours. */
export function MobilePage({ monday: first }: { monday: string }) {
  const app = useApp();
  const { agenda, events, ratings, settings } = app;
  const nav = useNav();
  const today = useDate();
  const [monday, setMonday] = useState(first);
  const [chosen, setChosen] = useState<string | null>(null);
  const fonts = useFonts();
  const sunday = addDays(monday, 6);

  const [data, reload] = useLoad(async () => {
    const balance = (await ratings.measures()).find(({ id }) => id === 'balance');
    return {
      monday,
      groups: groupWeek(await agenda.between(monday, sunday), monday),
      totals: weekTotals(await events.list(), monday),
      goal: (await settings.get('lifeGoal')) ?? DEFAULT_LIFE_GOAL,
      balance,
      felt: balance ? (await ratings.between(monday, sunday)).filter(({ measureId, date }) => measureId === balance.id && date <= today) : [],
      support: await showsSupport(app, today),
    };
  }, [monday, today, nav.changes]);
  useOnReturn(reload);
  const nudge = useNudge(reload);

  const weeks = daysBetween(weekStart(today), data?.monday ?? monday) / 7;
  const { work, life } = data?.totals ?? { work: 0, life: 0 };
  const lean = leanOf(work, life, data?.goal ?? 0);
  // An idea only helps on the light side, and has no place on a hard day.
  const idea =
    data && !data.support && nudge.idea && weekStart(nudge.idea.date) === data.monday && (lean === 'work' || (lean === 'empty' && weeks >= 0)) ? nudge.idea : null;

  const mobile = useMemo(
    () => (data && fonts ? buildMobile([...data.groups, ...(idea ? [asDisc(idea, data.groups)] : [])], data.goal, ROOM, widthOf) : null),
    [data, fonts, idea?.item.id, idea?.start, idea?.date],
  );
  if (!data || !mobile) return null;

  const { groups, goal, totals, balance, felt } = data;
  const shown = [...gather(groups.filter(({ kind }) => kind === 'work')), ...gather(groups.filter(({ kind }) => kind === 'life'))];
  const open = shown.find(({ key }) => key === chosen);
  const line = mobileLine(lean, weeks);
  const go = (by: number) => {
    setChosen(null);
    setMonday(addDays(monday, by));
  };
  const share = work + life > 0 ? Math.round((100 * life) / (work + life)) : 0;
  const range = `${formatDate(data.monday, { month: 'short', day: 'numeric' })} to ${formatDate(addDays(data.monday, 6), {
    month: data.monday.slice(5, 7) === addDays(data.monday, 6).slice(5, 7) ? undefined : 'short', day: 'numeric',
  })}`;

  return (
    <main className="screen plain mobile-page">
      <PageBar label={range}>
        <div className="arrows">
          <button className="icon-button" aria-label="Previous week" onClick={() => go(-7)}>
            <BackIcon />
          </button>
          <button className="icon-button flip" aria-label="Next week" onClick={() => go(7)}>
            <BackIcon />
          </button>
        </div>
      </PageBar>
      <Headline {...line} tone={lean === 'life' || lean === 'level' ? 'life' : 'work'} />
      <WeekMobile
        mobile={mobile}
        label={`The week as a mobile. ${shortSpan(work)} of work on the left, ${shortSpan(life)} of life on the right. ${line.lead} ${line.accent}`}
        chosen={open?.key ?? null}
        onChoose={(key) => setChosen(key === chosen ? null : key)}
      />
      <section className="mobile-sides" aria-label="Work and life">
        <p>
          <b className="work">{shortSpan(work)} work</b>
          <b className="life">{shortSpan(life)} life</b>
        </p>
        <p className="muted">
          {work + life > 0 && `Life is ${share}% of it. `}
          {goal > 0 ? `At ${Math.round(levelShare(goal) * 100)}%, ${Math.round(levelShare(goal) * 100) === goal ? 'your goal' : 'near your goal'}, it hangs level.` : 'Half and half hangs level.'}
          {totals.uncounted > 0 && ` ${totals.uncounted === 1 ? 'One event has' : `${totals.uncounted} events have`} no end time and no weight.`}
        </p>
      </section>
      {open ? (
        <Slip key={open.key} group={open} onClose={() => setChosen(null)} />
      ) : (
        <>
          {idea && (
            <section className="offer" aria-label="An idea for the light side">
              <p className="serif">
                Hang “{idea.item.title}” on the {lean === 'work' ? 'light' : 'life'} side?
              </p>
              <p className="muted small">
                {answerLine(idea.end - idea.start, work, life)} It fits on {formatDate(idea.date, { weekday: 'long' })} at {formatTime(idea.start)}.
              </p>
              <div className="offer-buttons">
                <button className="button life-button" onClick={() => nudge.add(idea)}>
                  Hang it
                </button>
                <button className="soft-link life" onClick={() => nudge.skip(idea)}>
                  Not this week
                </button>
              </div>
            </section>
          )}
          {balance && felt.length > 0 && (
            <section className="mobile-felt" aria-label={`${balance.name}, as you rated it`}>
              <p className="muted small">{balance.name}, as you rated it</p>
              <ul>
                {weekDates(data.monday).map((date) => {
                  const value = felt.find((one) => one.date === date)?.value;
                  return (
                    <li key={date} aria-label={`${formatDate(date, { weekday: 'long' })}, ${value === undefined ? 'not rated' : `${value} of 10`}`}>
                      <b>{value ?? '·'}</b>
                      <span>{formatDate(date, { weekday: 'narrow' })}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}

/** An idea hangs as an outline. When it is hung, the disc in its place has the same key and grows into it. */
function asDisc({ item, start, end }: Suggestion, groups: Group[]): Group {
  const key = keyOf('life', item.title);
  return {
    key: groups.some((one) => one.key === key) ? `${key}+` : key,
    kind: 'life', title: item.title, minutes: end - start, events: [], others: 0, idea: true,
  };
}

/** What one disc is made of. */
function Slip({ group, onClose }: { group: Group; onClose: () => void }) {
  const nav = useNav();
  return (
    <section className="paper taped mobile-slip" aria-label={group.title}>
      <button className="icon-button" aria-label="Close" onClick={onClose}>
        <CloseIcon />
      </button>
      <p className="eyebrow">
        {group.kind} · {shortSpan(group.minutes)}
      </p>
      <h2>{group.others ? 'The small ones' : group.title}</h2>
      <ul>
        {group.events.map((one) => (
          <li key={`${one.eventId} ${one.date}`}>
            <button onClick={() => nav.open({ name: 'event', eventId: one.eventId, date: one.date })}>
              <b>{group.others ? discName(one.title) : formatDate(one.date, { weekday: 'long' })}</b>
              <span className="muted small">
                {group.others ? `${formatDate(one.date, { weekday: 'short' })}, ` : ''}
                {formatBlock(one)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
