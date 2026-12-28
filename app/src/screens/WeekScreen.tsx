import { Fragment } from 'react';
import { useApp, useDate, useLoad, useNav, useNow, useOnReturn } from '../app.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { weekLine } from '../core/headlines.ts';
import { dayPlan, longest, freeGaps, weekDates, weekStart, weekTotals, type DayPlan, type Occurrence, type Totals } from '../core/schedule.ts';
import { DEFAULT_LIFE_GOAL } from '../core/settings.ts';
import { hasPast } from '../core/firstDay.ts';
import { hasStory } from '../core/story.ts';
import type { Suggestion } from '../core/suggest.ts';
import { aboutSpan, clockTime, formatBlock, formatSpan, formatTime, shortSpan, WAKING } from '../core/words.ts';
import { MiniDial } from '../ui/DayDial.tsx';
import { EventRow, KIND_NAMES } from '../ui/DayList.tsx';
import { BackIcon, MobileIcon } from '../ui/icons.tsx';
import { useLanding } from '../ui/focus.ts';
import { Headline } from '../ui/Notebook.tsx';
import { mayClose } from '../core/lived.ts';
import { showsSupport } from './CheckInCard.tsx';
import { useNudge } from './LifeNudge.tsx';

interface Props {
  /** The chosen date, which stays the same while an event is open. */
  date?: string;
  /** Ids of events that were just planned from a sentence. */
  newEvents: string[];
  onDate: (date: string) => void;
}

export function WeekScreen({ date: chosen, newEvents, onDate }: Props) {
  const app = useApp();
  const { agenda, events, journal, ratings, settings } = app;
  const nav = useNav();
  const today = useDate();
  const now = useNow();
  const selected = chosen ?? today;
  const monday = weekStart(selected);
  const dates = weekDates(monday);

  const [data, reload] = useLoad(
    async () => {
      const support = await showsSupport(app, today);
      const entries = await journal.list();
      const rated = await ratings.between();
      return {
        monday,
        support,
        all: await agenda.between(monday, dates[6]!),
        totals: weekTotals(await events.list(), monday),
        goal: (await settings.get('lifeGoal')) ?? DEFAULT_LIFE_GOAL,
        story: hasPast([...entries, ...rated], today) && hasStory(entries, rated, monday, today) && !support,
      };
    },
    [monday, today, nav.changes],
  );
  useOnReturn(reload);
  const nudge = useNudge(reload);
  useLanding(!!data);
  if (!data) return null;

  const plans = new Map(dates.map((date) => [date, dayPlan(data.all, date)]));
  const plan = plans.get(selected)!;
  const line = weekLine(plans, today);
  const { idea, add } = nudge;
  // Without anything on it, the mobile is only a bare wire.
  const hangs = data.totals.work + data.totals.life > 0 || (!!idea && weekStart(idea.date) === monday);
  const range = `${formatDate(monday, { month: 'short', day: 'numeric' })}–${formatDate(dates[6]!, {
    month: monday.slice(5, 7) === dates[6]!.slice(5, 7) ? undefined : 'short',
    day: 'numeric',
  })}`;
  return (
    <main className="screen">
      <header className="top">
        <p className="eyebrow">
          {monday === weekStart(today) ? 'This week' : monday === weekStart(addDays(today, 7)) ? 'Next week' : 'Week'} · {range}
        </p>
        <span className="arrows">
          {hangs && (
            <button className="icon-button" aria-label="The week as a mobile" onClick={() => nav.open({ name: 'mobile', monday })}>
              <MobileIcon />
            </button>
          )}
          <button className="icon-button" aria-label="Previous week" onClick={() => onDate(addDays(selected, -7))}>
            <BackIcon />
          </button>
          <button className="icon-button flip" aria-label="Next week" onClick={() => onDate(addDays(selected, 7))}>
            <BackIcon />
          </button>
        </span>
      </header>
      <Headline {...line} tone="work" />

      <div className="dials">
        {dates.map((date) => {
          const count = plans.get(date)!.blocks.length + plans.get(date)!.allDay.length;
          return (
            <button
              key={date}
              aria-pressed={date === selected}
              aria-label={`${formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}, ${count === 1 ? '1 event' : `${count} events`}`}
              onClick={() => onDate(date)}
            >
              <MiniDial plan={plans.get(date)!} />
              <span className={date === today ? 'is-today' : undefined}>
                {formatDate(date, { weekday: 'narrow' })} {Number(date.slice(8))}
              </span>
            </button>
          );
        })}
      </div>

      <Balance totals={data.totals} goal={data.goal} />
      {data.story && data.monday === monday && (
        <button className="soft-link story-link" onClick={() => nav.open({ name: 'story', monday })}>
          Your week, in a minute
        </button>
      )}

      <section className="fits">
        <h2 className="hidden">{formatDate(selected, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
        {plan.blocks.length + plan.allDay.length === 0 && <p className="muted center all-day">Nothing planned.</p>}
        {plan.allDay.length > 0 && (
          <div className="stack all-day">
            {plan.allDay.map((one) => (
              <EventRow key={one.eventId} one={one} />
            ))}
          </div>
        )}
        <Timeline plan={plan} date={selected} isToday={selected === today} newEvents={newEvents} idea={idea?.date === selected ? idea : null} onAdd={add} />
      </section>
      <div className="under center">
        <button className="soft-link" onClick={() => nav.open({ name: 'new-event', date: selected })}>
          Add something
        </button>
        {hangs && !data.support && (
          <button className="soft-link" onClick={() => nav.open({ name: 'mobile', monday })}>
            See the balance
          </button>
        )}
        {mayClose(plan, selected, now) && (
          <button className="soft-link" onClick={() => nav.open({ name: 'ring', date: selected })}>
            How it really went
          </button>
        )}
      </div>
    </main>
  );
}

function Balance({ totals: { work, life, uncounted }, goal }: { totals: Totals; goal: number }) {
  return (
    <section className="totals" aria-label="Work and life">
      <div>
        <span>
          {shortSpan(work)} work · <span className="life">{shortSpan(life)} life</span>
        </span>
        {goal > 0 && <span className="muted">aiming for {goal}% life</span>}
      </div>
      <div className="balance" aria-hidden="true">
        {work > 0 && <i style={{ flexGrow: work }} />}
        {life > 0 && <b style={{ flexGrow: life }} />}
      </div>
      {uncounted > 0 && (
        <p className="muted small">
          {uncounted === 1 ? '1 event has no end time, so it is not counted.' : `${uncounted} events have no end time, so they are not counted.`}
        </p>
      )}
    </section>
  );
}

interface TimelineProps {
  plan: DayPlan;
  date: string;
  isToday: boolean;
  newEvents: string[];
  idea: Suggestion | null;
  onAdd: (idea: Suggestion) => void;
}

/** The day from top to bottom, with work on the left and life on the right. */
function Timeline({ plan, date, isToday, newEvents, idea, onAdd }: TimelineProps) {
  const nav = useNav();
  const free = plan.blocks.length > 0 ? longest(freeGaps(plan.blocks, WAKING.start, WAKING.end)) : null;
  const gap = free && free.end - free.start >= 60 ? free : null;
  const starts = [...new Set([...plan.blocks.map((block) => block.start), ...(gap ? [gap.start] : [])])].sort((a, b) => a - b);
  if (starts.length === 0 && !isToday) return null;

  const card = (block: Occurrence) => {
    const label = `${block.title}, ${formatBlock(block)}, ${KIND_NAMES[block.kind]}`;
    const isNew = newEvents.includes(block.eventId);
    const content = (
      <>
        <span>{block.title}</span>
        <span className="small">
          {block.kind === 'phone' ? 'iPhone calendar' : isNew ? 'new · from your message' : block.openEnded ? 'no end time' : formatSpan(block.end - block.start)}
        </span>
      </>
    );
    const key = `${block.eventId}-${block.start}`;
    return block.kind === 'phone' ? (
      <div key={key} className="slot phone" role="img" aria-label={label}>
        {content}
      </div>
    ) : (
      <button
        key={key}
        className={`slot ${block.kind}${isNew ? ' new' : ''}`}
        aria-label={isNew ? `${label}, new` : label}
        onClick={() => nav.open({ name: 'event', eventId: block.eventId, date: block.date })}
      >
        {content}
      </button>
    );
  };

  return (
    <div className={starts.length > 5 ? 'timeline tight' : 'timeline'}>
      <p className="eyebrow work">Work</p>
      <p className="eyebrow">{formatDate(date, { weekday: 'short' })}</p>
      <p className="eyebrow life">Life</p>
      {starts.map((start) => {
        const here = plan.blocks.filter((block) => block.start === start);
        const fits = idea && gap && idea.start >= gap.start && idea.end <= gap.end ? idea : null;
        return (
          <Fragment key={start}>
            <span className="time">{clockTime(start)}</span>
            <div className="side left">{here.filter((block) => block.kind !== 'life').map(card)}</div>
            <div className="side right">
              {here.filter((block) => block.kind === 'life').map(card)}
              {gap?.start === start &&
                (fits ? (
                  <button className="slot free" aria-label={`Add ${fits.item.title} at ${formatTime(fits.start)}`} onClick={() => onAdd(fits)}>
                    <span>Free · {aboutSpan(gap.end - gap.start).slice(1)}</span>
                    <span className="small">{fits.item.title}?</span>
                  </button>
                ) : (
                  <div className="slot free">
                    <span>Free · {aboutSpan(gap.end - gap.start).slice(1)}</span>
                  </div>
                ))}
            </div>
          </Fragment>
        );
      })}
      {isToday && (
        <>
          <span className="time">tonight</span>
          <div className="side right">
            <button className="slot page" onClick={() => nav.tab('journal')}>
              <span>Journal</span>
              <span className="small">tonight’s question</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
