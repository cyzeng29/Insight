import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, useNow, useOnReturn } from '../app.ts';
import { feltOf, hoursByDay } from '../core/balance.ts';
import { hoursOf, movedInput, movedLine, movedSeries, placeOf, samePlace, timeOf, withMoved, type Place } from '../core/carry.ts';
import { addDays, daysBetween, formatDate } from '../core/dates.ts';
import { hasPast } from '../core/firstDay.ts';
import { mayClose } from '../core/lived.ts';
import { dayPlan, totalsOf, weekDates, weekStart, type Occurrence } from '../core/schedule.ts';
import { DEFAULT_LIFE_GOAL } from '../core/settings.ts';
import { hasStory } from '../core/story.ts';
import { DayTimeline } from '../ui/DayTimeline.tsx';
import { freeLine } from '../ui/DayDial.tsx';
import { EventRow } from '../ui/DayList.tsx';
import { useLanding } from '../ui/focus.ts';
import { BackIcon, BalanceIcon, PlusIcon } from '../ui/icons.tsx';
import { useCarry } from '../ui/useCarry.ts';
import { WeekPanel } from '../ui/WeekPanel.tsx';
import { BorrowButton } from './BorrowPage.tsx';
import { showsSupport } from './CheckInCard.tsx';
import { useNudge } from './LifeNudge.tsx';

interface Props {
  /** The chosen date, which stays the same while an event is open. */
  date?: string;
  /** Ids of events that were just planned from a sentence. */
  newEvents: string[];
  onDate: (date: string) => void;
}

interface Draft {
  one: Occurrence;
  to: Place;
  /** Being moved with the arrow keys, waiting for "only this day" or "every time", or on its way to the database. */
  state: 'keys' | 'asking' | 'saving';
}

export function WeekScreen({ date: chosen, newEvents, onDate }: Props) {
  const app = useApp();
  const { agenda, events, journal, ratings, settings } = app;
  const nav = useNav();
  const { run } = useAction();
  const today = useDate();
  const now = useNow();
  const wanted = weekStart(chosen ?? today);

  const [data, reload] = useLoad(async () => {
    const support = await showsSupport(app, today);
    const entries = await journal.list();
    const rated = await ratings.between();
    const measures = new Map((await ratings.measures({ hidden: true })).map((one) => [one.id, one]));
    const felt = new Map<string, number | null>();
    if (!support) {
      for (const date of weekDates(wanted)) {
        const values = rated.filter((one) => one.date === date && date <= today && measures.has(one.measureId));
        felt.set(date, feltOf(values.map(({ measureId, value }) => ({ value, better: measures.get(measureId)!.better }))));
      }
    }
    return {
      monday: wanted,
      support,
      felt,
      all: await agenda.between(wanted, addDays(wanted, 6)),
      goal: (await settings.get('lifeGoal')) ?? DEFAULT_LIFE_GOAL,
      story: hasPast([...entries, ...rated], today) && hasStory(entries, rated, wanted, today) && !support,
    };
  }, [wanted, today, nav.changes]);
  useOnReturn(reload);
  const nudge = useNudge(reload);
  useLanding(!!data);

  const [draft, setDraft] = useState<Draft | null>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (draft?.state === 'asking' && !ask.current?.open) ask.current?.showModal();
  }, [draft]);

  // Until another week is there, this one stays in sight.
  const monday = data?.monday ?? wanted;
  const dates = weekDates(monday);
  const day = draft?.state === 'keys' ? draft.to.date : addDays(monday, daysBetween(wanted, chosen ?? today));
  const saved = data ? (draft ? withMoved(data.all, draft.one, draft.to) : data.all) : [];
  const hours = hoursOf(saved, dates);
  // An hour more at the top must not push the day down under the eyes.
  const before = useRef({ monday, start: hours.start });
  useLayoutEffect(() => {
    const more = before.current.start - hours.start;
    if (more !== 0 && before.current.monday === monday && window.scrollY > 0) {
      const line = timeline.current!;
      window.scrollTo(0, window.scrollY + (more / (hours.end - hours.start)) * line.offsetHeight);
    }
    before.current = { monday, start: hours.start };
  }, [monday, hours.start]);
  const { carried, float, onPointerDown } = useCarry({ date: day, dates, hours, timeline, days: row, onDrop: settle });
  if (!data) return null;

  const { idea, add } = nudge;
  // What the week would be like if the finger let go now.
  const live = carried ? withMoved(data.all, carried.one, carried.to) : saved;
  // The day itself keeps still under a carried event.
  const plan = dayPlan(carried?.how === 'size' ? live : saved, day);
  const totals = totalsOf(live, monday);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const free = day < today || draft || carried ? null : freeLine(plan, day === today ? minutes : 0);
  const weeks = daysBetween(weekStart(today), monday) / 7;
  const range = `${formatDate(monday, { month: 'short', day: 'numeric' })}–${formatDate(dates[6]!, {
    month: monday.slice(5, 7) === dates[6]!.slice(5, 7) ? undefined : 'short',
    day: 'numeric',
  })}`;

  /** An event was let go somewhere else. It stays there while it is saved. */
  function settle(one: Occurrence, from: Place, to: Place) {
    if (samePlace(from, to)) return setDraft(null);
    const next: Draft = { one, to, state: 'saving' };
    setDraft(next);
    void run(async () => {
      const event = await events.get(one.eventId);
      // A repeat that is already on that weekday cannot be there twice, so only this date moves.
      if (event && one.repeats && movedSeries(event, one.date, to)) setDraft({ ...next, state: 'asking' });
      else await save(next, false, one.repeats);
    }).catch(() => {});
  }

  async function save({ one, to }: Draft, every: boolean, alone = false) {
    setDraft({ one, to, state: 'saving' });
    try {
      const event = await events.get(one.eventId);
      if (!event) return;
      const { id, skips, ...before } = event;
      const focused = (document.activeElement as HTMLElement | null)?.dataset.event === id;
      let undo: () => Promise<void>;
      let shown = id;
      if (one.repeats && !every) {
        shown = await events.changeOne(id, one.date, movedInput(before, to));
        undo = () => events.putBack(id, one.date, shown);
      } else {
        const next = every ? movedSeries(event, one.date, to)! : { input: movedInput(before, to), skips };
        const by = daysBetween(one.date, to.date);
        const shifts = every && by !== 0;
        await events.change(id, next.input, next.skips, shifts ? { from: one.date, by } : undefined);
        undo = () => events.change(id, before, skips, shifts ? { from: to.date, by: -by } : undefined);
      }
      nav.say(`${movedLine(placeOf(one), to)}${alone ? ', this time only' : ''}`, undo);
      await reload();
      // The idea for free time may have lost its room.
      nav.refresh();
      if (focused) requestAnimationFrame(() => document.activeElement === document.body && document.querySelector<HTMLElement>(`[data-event="${shown}"]`)?.focus({ preventScroll: true }));
    } finally {
      setDraft(null);
    }
  }

  function onKeys(one: Occurrence, to: Place) {
    if (dates.includes(to.date) && (!draft || draft.state === 'keys')) setDraft({ one, to, state: 'keys' });
  }
  function onKeysEnd(kept: boolean) {
    if (draft?.state !== 'keys') return;
    if (!kept) return setDraft(null);
    if (draft.to.date !== day || day !== chosen) onDate(draft.to.date);
    settle(draft.one, placeOf(draft.one), draft.to);
  }

  const asked = draft?.state === 'asking' ? draft : null;
  return (
    <main className="screen week-screen">
      <header className="top">
        <p className="eyebrow">{range}</p>
        <span className="arrows">
          <button className="icon-button" aria-label="Previous week" onClick={() => onDate(addDays(day, -7))}>
            <BackIcon />
          </button>
          <button className="icon-button flip" aria-label="Next week" onClick={() => onDate(addDays(day, 7))}>
            <BackIcon />
          </button>
        </span>
      </header>
      <div className="week-title">
        <h1>{weeks === 0 ? 'This week' : weeks === 1 ? 'Next week' : weeks === -1 ? 'Last week' : 'Week'}</h1>
        {totals.work + totals.life > 0 && (
          <button className="glass pill" onClick={() => nav.open({ name: 'balance', monday })}>
            <BalanceIcon />
            Balance
          </button>
        )}
      </div>

      <div className="week-body">
        <WeekPanel
          days={hoursByDay(live, dates).map((one) => {
            const { blocks, allDay } = dayPlan(live, one.date);
            return { ...one, count: blocks.length + allDay.length, felt: data.felt.get(one.date) ?? null };
          })}
          totals={totals}
          goal={data.goal}
          selected={day}
          today={today}
          aim={carried?.over ? carried.to.date : null}
          carrying={!!carried}
          row={row}
          onDate={onDate}
        />
        <div className="day-head">
          <h2>{formatDate(day, { weekday: 'long' })}</h2>
          {plan.blocks.length + plan.allDay.length === 0 && <p className="muted small">Nothing planned.</p>}
          {mayClose(plan, day, now) && (
            <button className="glass pill" onClick={() => nav.open({ name: 'ring', date: day })}>
              How it went
            </button>
          )}
          <BorrowButton date={day} />
        </div>
        {plan.allDay.length > 0 && (
          <div className="stack">
            {plan.allDay.map((one) => (
              <EventRow key={one.eventId} one={one} />
            ))}
          </div>
        )}
        <DayTimeline
          plan={plan}
          date={day}
          hours={hours}
          now={day === today ? minutes : null}
          free={free}
          idea={idea?.date === day && !draft && !carried ? idea : null}
          newEvents={newEvents}
          timeline={timeline}
          float={float}
          carried={carried}
          draft={draft}
          onPress={(event, one, how) => !draft && onPointerDown(event, one, how)}
          onKeys={onKeys}
          onKeysEnd={onKeysEnd}
          onOpen={(one) => nav.open({ name: 'event', eventId: one.eventId, date: one.date })}
          onPhone={() => nav.say('This is from your iPhone’s calendar. Change it there.')}
          onAdd={(start, kind) => nav.open({ name: 'new-event', date: day, startTime: timeOf(start), endTime: timeOf(start + 60), kind })}
          onIdea={add}
        />
      </div>
      {data.story && (
        <button className="glass pill story-link" onClick={() => nav.open({ name: 'story', monday })}>
          Your week, in a minute
        </button>
      )}
      <button className="week-add" aria-label="Add something" onClick={() => nav.open({ name: 'new-event', date: day })}>
        <PlusIcon />
      </button>

      {/* Closing it in any other way leaves the event where it was. */}
      <dialog ref={ask} className="ask-repeat" aria-labelledby="ask-repeat" onClose={() => setDraft((one) => (one?.state === 'asking' ? null : one))}>
        {asked && (
          <div className="stack">
            <h2 id="ask-repeat">{asked.one.title}</h2>
            <p className="muted">{movedLine(placeOf(asked.one), asked.to)}. It repeats every week.</p>
            {[false, true].map((every) => (
              <button
                key={String(every)}
                className={every ? 'button quiet' : 'button'}
                onClick={() => {
                  void run(() => save(asked, every));
                  ask.current?.close();
                }}
              >
                {every ? 'Every time' : 'Only this day'}
              </button>
            ))}
            <button className="soft-link" onClick={() => ask.current?.close()}>
              Cancel
            </button>
          </div>
        )}
      </dialog>
    </main>
  );
}
