import { useApp, useLoad, useNav, useOnReturn } from '../app.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { dayPlan, longest, freeGaps, weekDates, weekStart, weekTotals, type DayPlan, type Occurrence, type Totals } from '../core/schedule.ts';
import { DEFAULT_LIFE_GOAL } from '../core/settings.ts';
import { formatBlock, formatSpan, formatTime, WAKING } from '../core/words.ts';
import { MiniDial } from '../ui/DayDial.tsx';
import { EventRow, KIND_NAMES } from '../ui/DayList.tsx';
import { BackIcon } from '../ui/icons.tsx';

interface Props {
  /** The chosen date, which stays the same while an event is open. */
  date?: string;
  onDate: (date: string) => void;
}

export function WeekScreen({ date: chosen, onDate }: Props) {
  const { agenda, clock, events, settings } = useApp();
  const nav = useNav();
  const today = localDate(clock());
  const selected = chosen ?? today;
  const monday = weekStart(selected);
  const dates = weekDates(monday);

  const [data, reload] = useLoad(
    async () => ({
      monday,
      all: await agenda.between(monday, dates[6]!),
      totals: weekTotals(await events.list(), monday),
      goal: (await settings.get('lifeGoal')) ?? DEFAULT_LIFE_GOAL,
    }),
    [monday, nav.changes],
  );
  useOnReturn(reload);
  if (!data) return null;

  const plans = new Map(dates.map((date) => [date, dayPlan(data.all, date)]));
  const plan = plans.get(selected)!;
  return (
    <main className="screen">
      <header className="bar">
        <button className="icon-button" aria-label="Previous week" onClick={() => onDate(addDays(selected, -7))}>
          <BackIcon />
        </button>
        <p className="muted">
          {formatDate(monday, { month: 'short', day: 'numeric' })} to {formatDate(dates[6]!, { month: 'short', day: 'numeric' })}
        </p>
        <button className="icon-button flip" aria-label="Next week" onClick={() => onDate(addDays(selected, 7))}>
          <BackIcon />
        </button>
      </header>
      <h1>{monday === weekStart(today) ? 'This week' : monday === weekStart(addDays(today, 7)) ? 'Next week' : 'Your week'}</h1>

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
              <span>{formatDate(date, { weekday: 'narrow' })}</span>
              <span className={date === today ? 'is-today' : undefined}>{Number(date.slice(8))}</span>
            </button>
          );
        })}
      </div>

      <Balance totals={data.totals} goal={data.goal} />

      <section className="stack">
        <div className="row">
          <h2>{formatDate(selected, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
          <button className="link" onClick={() => nav.open({ name: 'new-event', date: selected })}>
            Add
          </button>
        </div>
        {plan.allDay.map((one) => (
          <EventRow key={one.eventId} one={one} />
        ))}
        {plan.blocks.length > 0 ? <Timeline plan={plan} /> : plan.allDay.length === 0 && <p className="muted">Nothing planned.</p>}
      </section>
    </main>
  );
}

function Balance({ totals, goal }: { totals: Totals; goal: number }) {
  const all = totals.work + totals.life;
  const share = all > 0 ? Math.round((totals.life / all) * 100) : 0;
  return (
    <section className="stack" aria-label="Work and life">
      <div className="row">
        <span>
          <i className="dot work" /> Work {formatSpan(totals.work)}
        </span>
        <span>
          <i className="dot life" /> Life {formatSpan(totals.life)}
        </span>
      </div>
      <div className="balance" aria-hidden="true">
        {all > 0 && <i style={{ width: `${100 - share}%` }} />}
        {all > 0 && <b style={{ width: `${share}%` }} />}
        {goal > 0 && <span style={{ left: `${100 - goal}%` }} />}
      </div>
      <p className="muted small">
        {all === 0
          ? 'Hours add up here once you plan something.'
          : goal > 0
            ? `Life is ${share}% of your planned hours. Your goal is ${goal}%.`
            : `Life is ${share}% of your planned hours.`}
        {totals.uncounted > 0 &&
          (totals.uncounted === 1
            ? ' 1 event has no end time, so it is not counted.'
            : ` ${totals.uncounted} events have no end time, so they are not counted.`)}
      </p>
    </section>
  );
}

const HOUR_REM = 3;

/** The day drawn to scale. Events at the same time sit side by side. */
function Timeline({ plan }: { plan: DayPlan }) {
  const nav = useNav();
  const first = Math.floor(Math.min(WAKING.start, plan.blocks[0]!.start) / 60);
  const last = Math.ceil(Math.max(WAKING.start + 60, ...plan.blocks.map((block) => block.end)) / 60);
  const free = longest(freeGaps(plan.blocks, first * 60, last * 60));
  const place = (start: number, end: number) => ({
    top: `${((start - first * 60) / 60) * HOUR_REM}rem`,
    height: `${((end - start) / 60) * HOUR_REM}rem`,
  });
  return (
    <div className="timeline" style={{ height: `${(last - first) * HOUR_REM}rem` }}>
      {Array.from({ length: last - first }, (_, i) => (
        <span key={i} className="hour muted" style={place((first + i) * 60, (first + i + 1) * 60)}>
          {formatTime((first + i) * 60).replace(':00', '')}
        </span>
      ))}
      <div className="lanes">
        {free && free.end - free.start >= 60 && (
          <span className="free muted small" style={place(free.start, free.end)}>
            {formatSpan(free.end - free.start)} free
          </span>
        )}
        {lanes(plan.blocks).map(({ block, lane, of }) => {
          const style = { ...place(block.start, block.end), left: `${(lane / of) * 100}%`, width: `${100 / of}%` };
          const label = `${block.title}, ${formatBlock(block)}, ${KIND_NAMES[block.kind]}`;
          return block.kind === 'phone' ? (
            <div key={`${block.eventId}-${block.start}`} className="block phone" style={style} role="img" aria-label={label}>
              {block.title}
            </div>
          ) : (
            <button
              key={`${block.eventId}-${block.start}`}
              className={`block ${block.kind}`}
              style={style}
              aria-label={label}
              onClick={() => nav.open({ name: 'event', eventId: block.eventId, date: block.date })}
            >
              {block.title}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Splits each run of overlapping events into columns. */
function lanes(blocks: Occurrence[]): { block: Occurrence; lane: number; of: number }[] {
  const placed: { block: Occurrence; lane: number; of: number }[] = [];
  let group: typeof placed = [];
  let ends: number[] = [];
  for (const block of blocks) {
    if (ends.length > 0 && block.start >= Math.max(...ends)) {
      group = [];
      ends = [];
    }
    let lane = ends.findIndex((end) => end <= block.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = block.end;
    group.push({ block, lane, of: 1 });
    placed.push(group.at(-1)!);
    for (const one of group) one.of = ends.length;
  }
  return placed;
}
