import { useState, type ReactNode } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { problemWith, type EventProblem } from '../core/events.ts';
import type { LifeItem } from '../core/life.ts';
import type { Draft } from '../core/plan.ts';
import { DAY, minutesOf, type EventInput, type Kind } from '../core/schedule.ts';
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

export function NewEventPage({ date, startTime, endTime, kind, item }: NewProps) {
  const { clock, events } = useApp();
  const nav = useNav();
  const today = localDate(clock());
  const day = date ?? today;
  const start = startTime ?? firstTime(day === today ? clock() : null);
  const long = item?.estimateMinutes ?? 60;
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
    const picked = ends || next.endTime !== input.endTime;
    setEnds(picked);
    setInput(picked ? next : { ...next, endTime: later(next.startTime, long) });
  }

  async function save(event: EventInput) {
    const ids = await events.add([event]);
    nav.back();
    nav.say('Added', () => events.remove(ids));
  }
  return (
    <Form title="Add something" input={input} onSave={save}>
      <EventFields value={input} onChange={change} />
    </Form>
  );
}

/** The next full hour, or on another day nine in the morning. Late in the evening there is none left. */
function firstTime(now: Date | null): string | null {
  const hour = now ? now.getHours() + 1 : 9;
  return hour < 24 ? timeOf(hour * 60) : null;
}
/** So many minutes after a time, also past midnight. */
const later = (start: string | null, minutes: number) => start && timeOf((minutesOf(start) + minutes) % DAY);
const timeOf = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':');

export function EventPage({ eventId, date }: { eventId: string; date: string }) {
  const { events } = useApp();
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
  const input = edits[scope] ?? (one ? { ...saved, date } : saved);
  const day = formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' });

  async function save(next: EventInput) {
    if (one) await events.changeOne(id, date, next);
    else await events.change(id, next);
    nav.back();
    nav.say('Changed');
  }

  async function remove() {
    if (one) await events.removeOne(id, date);
    else await events.remove([id]);
    nav.back();
    nav.say('Deleted');
  }

  return (
    <Form title="Change event" input={input} onSave={save}>
      {repeats && (
        <Choice
          label="Which dates to change"
          options={[
            ['one', `Only ${day}`],
            ['all', 'All dates'],
          ]}
          value={scope}
          onChange={setScope}
        />
      )}
      <EventFields value={input} onChange={(next) => setEdits({ ...edits, [scope]: next })} repeat={!one} />
      {saved.sourceText && <p className="muted small">You wrote: “{saved.sourceText}”</p>}
      <div className="rows glass">
        <button className="row alert" onClick={confirm.open}>
          {one ? `Delete ${day} only` : repeats ? 'Delete all dates' : 'Delete'}
        </button>
      </div>
      <Confirm control={confirm} title={`Delete “${saved.title}”?`} action="Delete" onConfirm={() => run(remove, 'This could not be deleted. Please try again.')}>
        {one ? `Only ${day} is removed. The other dates stay.` : repeats ? 'Every date of it is removed.' : 'This cannot be undone.'}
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
    <main className="screen plain">
      <PageBar label={title} title>
        <button className="button" onClick={save}>
          Save
        </button>
      </PageBar>
      {children}
    </main>
  );
}
