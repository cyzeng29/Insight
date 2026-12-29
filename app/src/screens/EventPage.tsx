import { useState, type ReactNode } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { changedSeries } from '../core/carry.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { firstDate, problemWith, type EventProblem } from '../core/events.ts';
import type { LifeItem } from '../core/life.ts';
import type { Draft } from '../core/plan.ts';
import { DAY, dayPlan, minutesOf, timeOf, type EventInput, type Kind, type Span } from '../core/schedule.ts';
import { savedLine, savedTitle } from '../core/when.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Choice, EventFields } from '../ui/EventFields.tsx';
import { PageBar } from '../ui/PageBar.tsx';

export const PROBLEMS: Record<EventProblem, string> = {
  title: 'Give it a name first.',
  date: 'Pick a day first.',
  start: 'Pick a start time, or make it all day.',
  end: 'The end time is the same as the start.',
  until: 'The last date is before the first one.',
};

interface NewProps {
  date?: string;
  startTime?: string;
  endTime?: string;
  kind?: Kind;
  item?: LifeItem;
}

export function NewEventPage(props: NewProps) {
  const { agenda, clock } = useApp();
  const day = props.date ?? localDate(clock());
  const [planned] = useLoad(() => agenda.between(day, day));
  return planned && <NewEvent {...props} date={day} blocks={dayPlan(planned, day).blocks} />;
}

function NewEvent({ date: day, startTime, endTime, kind, item, blocks }: NewProps & { date: string; blocks: Span[] }) {
  const { clock, events } = useApp();
  const nav = useNav();
  const long = item?.estimateMinutes ?? 60;
  const start = startTime ?? firstTime(day === localDate(clock()) ? clock() : null, long, blocks);
  /** The end follows the start until one was picked. */
  const [ends, setEnds] = useState(!!endTime);
  const [input, setInput] = useState<Draft['input']>({
    title: item?.title ?? '',
    kind: kind ?? (item ? 'life' : 'work'),
    date: day,
    startTime: start,
    endTime: endTime ?? later(start, long),
    allDay: false,
    repeatDays: [],
    repeatUntil: null,
    sourceText: null,
    lifeItemId: item?.id ?? null,
  });

  function change(next: Draft['input']) {
    const span = ({ startTime, endTime }: Draft['input']) => startTime && endTime && (minutesOf(endTime) - minutesOf(startTime) + DAY) % DAY;
    // Moving all of it picks no other end.
    const picked = ends || (next.endTime !== input.endTime && span(next) !== span(input));
    setEnds(picked);
    setInput(picked || next.endTime !== input.endTime ? next : { ...next, endTime: later(next.startTime, long) });
  }

  async function save(event: EventInput) {
    const ids = await events.add([event]);
    nav.show(firstDate(event), ids);
    nav.say(savedLine('Added', [event], localDate(clock())), () => events.remove(ids));
  }
  return (
    <Form title="Add something" input={input} onSave={save}>
      <EventFields value={input} onChange={change} fresh />
    </Form>
  );
}

/** The next full hour that is free, or on another day from nine. Late in the evening there is none left. */
function firstTime(now: Date | null, long: number, blocks: Span[]): string | null {
  const next = (now ? now.getHours() + 1 : 9) * 60;
  if (next >= DAY) return null;
  for (let start = next; start + long <= DAY; start += 60) if (!blocks.some((one) => one.start < start + long && start < one.end)) return timeOf(start);
  return timeOf(next);
}
/** So many minutes after a time, also past midnight. */
const later = (start: string | null, minutes: number) => start && timeOf(minutesOf(start) + minutes);

export function EventPage({ eventId, date }: { eventId: string; date: string }) {
  const { clock, events } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const [edits, setEdits] = useState<Partial<Record<'one' | 'all', Draft['input']>>>({});
  const [event] = useLoad(() => events.get(eventId), [eventId]);
  if (!event) return null;

  const { id, skips: _, ...saved } = event;
  const repeats = saved.repeatDays.length > 0;
  const one = repeats && scope === 'one';
  // Each choice keeps its own edits, because "this date" and "all dates" start from different days.
  const input = edits[scope] ?? (one ? { ...saved, date, repeatDays: [], repeatUntil: null } : saved);
  const day = formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' });

  async function save(next: EventInput) {
    let undo = await events.remember(id);
    let shown = id;
    if (one) {
      shown = await events.changeOne(id, date, next);
      undo = () => events.putBack(id, date, shown);
    } else {
      const moved = changedSeries(event!, next);
      await events.change(id, next, moved?.skips, moved?.shift);
    }
    // A repeat is seen on the day it was opened from, if it is still on it.
    const still = (await events.between(date, date)).some((other) => other.eventId === shown && other.date === date);
    // Today can stand on another day, and still does.
    if (still && nav.from() === 'today' && date !== localDate(clock())) nav.back();
    else nav.show(still ? date : firstDate(next), [shown], true);
    nav.say(savedLine('Changed', [next], localDate(clock())), undo);
  }

  async function remove() {
    const undo = await events.remember(id);
    if (one) await events.removeOne(id, date);
    else await events.remove([id]);
    nav.back();
    nav.say(`Deleted: ${savedTitle(saved.title)}${one ? `, ${day}` : ''}`, undo);
  }

  return (
    <Form title="Change event" input={input} onSave={save}>
      {repeats && (
        <Choice
          className="sliding"
          label="Which dates to change"
          options={[
            ['one', `Only ${day}`],
            ['all', 'All dates'],
          ]}
          value={scope}
          onChange={setScope}
        />
      )}
      <EventFields value={input} onChange={(next) => setEdits({ ...edits, [scope]: next })} repeat={!one} itself={(other) => other.eventId === id && (!one || other.date === date)} />
      {saved.sourceText && <p className="form-source muted small">You wrote: “{saved.sourceText}”</p>}
      <button className="form-delete" onClick={confirm.open}>
        {one ? `Delete ${day} only` : repeats ? 'Delete all dates' : 'Delete'}
      </button>
      <Confirm control={confirm} title={`Delete “${saved.title}”?`} action="Delete" onConfirm={() => run(remove, 'This could not be deleted. Please try again.')}>
        {one ? `Only ${day} is removed. The other dates stay.` : repeats ? 'Every date of it is removed.' : 'You can undo this right after.'}
      </Confirm>
    </Form>
  );
}

interface FormProps {
  title: string;
  input: Draft['input'];
  onSave: (input: EventInput) => Promise<void>;
  children: ReactNode;
}

function Form({ title, input, onSave, children }: FormProps) {
  const nav = useNav();
  const { run } = useAction();
  function save() {
    const event: EventInput = { ...input, date: input.date ?? '' };
    const problem = problemWith(event);
    if (problem) nav.say(PROBLEMS[problem]);
    else
      void run(async () => {
        await onSave(event);
        if (needsSupport(event.title)) nav.open({ name: 'support' });
      });
  }
  return (
    <main className="screen plain form" data-tone={input.kind}>
      <PageBar label={title} title close>
        <button className="button" onClick={save}>
          Save
        </button>
      </PageBar>
      {children}
    </main>
  );
}
