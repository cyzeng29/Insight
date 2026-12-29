import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import type { LifeItem } from '../core/life.ts';
import type { Suggestion } from '../core/suggest.ts';
import { sinceLine } from '../core/ticket.ts';
import { aboutSpan, formatTime, shortTime } from '../core/words.ts';
import { Choice } from './EventFields.tsx';
import { useTear } from './useTear.ts';

/** Says whether it was saved. */
export type Take = (idea: Suggestion, gone?: Promise<void>) => Promise<boolean>;
/** Free times for something that takes so many minutes, the nearest first. */
export type Find = (minutes: number) => Suggestion[];

interface Props {
  item: LifeItem;
  /** When it fits, the nearest first. The first one is on the stub. Without any, the stub asks. */
  times: Suggestion[];
  find?: Find;
  onTake: Take;
  /** What a tap on the ticket itself does. */
  onOpen?: () => void;
  /** Its stub says what to do. One is enough on a page. */
  first?: boolean;
}

/** Something from Life. Pulling the ticket and its stub apart plans it, and a tap on the stub asks for the time first. */
export function Ticket({ item, times, find, onTake, onOpen, first }: Props) {
  const { clock, settings } = useApp();
  // Asked again when it becomes the first one: the ticket before it was pulled by then.
  const [torn] = useLoad(() => settings.get('ticketTorn'), [first]);
  const [short, setShort] = useState(0);
  const idea = times[0];
  const chosen = useRef<Suggestion>(undefined);
  const answer = useRef<(chosen: boolean) => void>(undefined);
  const sheet = useRef<HTMLDialogElement>(null);
  const { handlers, onTap } = useTear({
    timed: !!idea,
    ask: () =>
      new Promise((done) => {
        answer.current = done;
        sheet.current!.showModal();
      }),
    onTear: (gone) => {
      if (!torn) void settings.set('ticketTorn', true).catch((error) => console.error('A setting was not saved', error));
      const time = chosen.current ?? idea!;
      chosen.current = undefined;
      return onTake(time, gone);
    },
    onShort: () => setShort((n) => n + 1),
  });
  useEffect(() => {
    if (!short) return;
    const timer = setTimeout(() => setShort(0), 2600);
    return () => clearTimeout(timer);
  }, [short]);
  const about = item.estimateMinutes ? aboutSpan(item.estimateMinutes).replace('~', 'about ') : sinceLine(item.since, clock());
  const words = (
    <>
      <span className="ticket-title">{item.title}</span>
      {short ? <span className="small ticket-short">Pull a little further</span> : <span className="small muted">{about}</span>}
    </>
  );
  return (
    <div className="ticket" {...handlers}>
      {onOpen ? (
        <button className="ticket-main" aria-label={item.title} onClick={onOpen}>
          {words}
        </button>
      ) : (
        <div className="ticket-main">{words}</div>
      )}
      <button
        className="ticket-stub"
        data-hint={first && torn === null ? '' : undefined}
        data-open={idea ? undefined : ''}
        aria-label={idea ? `Plan ${item.title}, ${formatDate(idea.date, { weekday: 'long' })} at ${shortTime(idea.start)}` : `Plan ${item.title}`}
        onClick={onTap}
      >
        {idea ? (
          <>
            <span className="small">{idea.date === localDate(clock()) ? 'Today' : formatDate(idea.date, { weekday: 'long' })}</span>
            <span className="ticket-time">{shortTime(idea.start)}</span>
          </>
        ) : (
          <span className="ticket-pick">Pick a time</span>
        )}
        {first && <span className="ticket-pull">Pull to plan</span>}
      </button>
      <PlanSheet
        ref={sheet}
        item={item}
        times={times}
        find={find}
        onPlan={(time) => {
          chosen.current = time;
          answer.current?.(true);
        }}
        onClose={() => answer.current?.(false)}
      />
    </div>
  );
}

interface SheetProps {
  ref: Ref<HTMLDialogElement>;
  item: LifeItem;
  times: Suggestion[];
  find?: Find;
  onPlan: (time: Suggestion) => unknown;
  onClose?: () => void;
}

/** Asks when, among the times that are free. If nobody knows how long it takes, it asks that too. */
export function PlanSheet({ ref, item, times, find, onPlan, onClose }: SheetProps) {
  const { clock } = useApp();
  const nav = useNav();
  const id = useId();
  const [at, setAt] = useState(0);
  const [length, setLength] = useState('60');
  const [opened, setOpened] = useState(false);
  const asks = !!find && !item.estimateMinutes;
  // Looking for time is only needed once somebody asks.
  const free = times.length > 0 || !opened || !find ? times : find(item.estimateMinutes ?? Number(length));
  const chosen = free[Math.min(at, free.length - 1)];
  const today = localDate(clock());
  const day = (date: string) =>
    date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' });
  const box = useRef<HTMLDialogElement | null>(null);
  const close = () => box.current?.close();
  // A page that opens above must not lie under the sheet.
  useEffect(() => close, []);
  const other = () => {
    close();
    nav.open({ name: 'new-event', date: chosen?.date, item });
  };
  return (
    <dialog
      className="plan-sheet"
      aria-labelledby={id}
      ref={(element) => {
        box.current = element;
        if (typeof ref === 'function') ref(element);
        else if (ref) ref.current = element;
      }}
      onToggle={(event) => event.target === event.currentTarget && setOpened(event.newState === 'open')}
      onClose={onClose}
      // A tap beside it closes it.
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div className="stack">
        <h2 id={id}>{item.title}</h2>
        {asks && (
          <Choice
            label="How long"
            options={[
              ['30', '30 min'],
              ['60', '1 h'],
              ['120', '2 h'],
              ['180', '3 h'],
            ]}
            value={length}
            onChange={setLength}
          />
        )}
        {free.length > 0 ? (
          <fieldset className="plan-times">
            <legend className="muted small">You are free</legend>
            {free.map((time, i) => (
              <label key={time.date}>
                <input type="radio" name={id} checked={time === chosen} onChange={() => setAt(i)} />
                <span>{day(time.date)}</span>
                <span className="small">
                  {formatTime(time.start).replace(/ .M$/, '')} to {formatTime(time.end)}
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="muted">There is no free time for it in the next seven days.</p>
        )}
        {chosen ? (
          <button
            className="button life-button"
            onClick={() => {
              onPlan(chosen);
              close();
            }}
          >
            Plan it
          </button>
        ) : (
          <button className="button life-button" onClick={other}>
            Pick a day
          </button>
        )}
        <div className="under">
          {chosen && (
            <button className="soft-link" onClick={other}>
              Another time
            </button>
          )}
          <button className="soft-link" onClick={close}>
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}
