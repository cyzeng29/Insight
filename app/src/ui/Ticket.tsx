import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { useApp, useNav, useSetting } from '../app.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import type { Suggestion } from '../core/suggest.ts';
import { sinceLine } from '../core/ticket.ts';
import { aboutSpan, formatTime, shortTime } from '../core/words.ts';
import { useTear } from './useTear.ts';

/** Says whether it was saved. */
export type Take = (idea: Suggestion, gone?: Promise<void>) => Promise<boolean>;

interface Props {
  /** When it fits, the nearest first. The first one is on the stub. */
  times: [Suggestion, ...Suggestion[]];
  onTake: Take;
  /** What a tap on the ticket itself does. */
  onOpen?: () => void;
}

/** Something from Life that fits into free time. Pulling the stub off plans it, and a tap asks for the time first. */
export function Ticket({ times, onTake, onOpen }: Props) {
  const { clock } = useApp();
  const [torn, setTorn] = useSetting('ticketTorn');
  const [idea] = times;
  const { item, date, start } = idea;
  const chosen = useRef(idea);
  const sheet = useRef<HTMLDialogElement>(null);
  const { handlers, tear } = useTear(
    (gone) => {
      if (!torn) void setTorn(true);
      return onTake(chosen.current, gone);
    },
    () => sheet.current!.showModal(),
  );
  const about = item.estimateMinutes ? aboutSpan(item.estimateMinutes).replace('~', 'about ') : null;
  const words = (
    <>
      <span className="ticket-title">{item.title}</span>
      <span className="small muted">{about ?? sinceLine(item.since, clock())}</span>
    </>
  );
  return (
    <div className="ticket">
      {onOpen ? (
        <button className="ticket-main" aria-label={item.title} onClick={onOpen}>
          {words}
        </button>
      ) : (
        <div className="ticket-main">{words}</div>
      )}
      <button
        className="ticket-stub"
        data-hint={torn === null ? '' : undefined}
        aria-label={`Plan ${item.title}, ${formatDate(date, { weekday: 'long' })} at ${shortTime(start)}`}
        {...handlers}
      >
        <span className="small">{date === localDate(clock()) ? 'Today' : formatDate(date, { weekday: 'long' })}</span>
        <span className="ticket-time">{shortTime(start)}</span>
        <span className="ticket-pull">
          Pull to plan
          <i />
        </span>
      </button>
      <PlanSheet
        ref={sheet}
        times={times}
        onPlan={(time) => {
          chosen.current = time;
          void tear().then(() => (chosen.current = idea));
        }}
      />
    </div>
  );
}

interface SheetProps {
  ref: Ref<HTMLDialogElement>;
  times: Suggestion[];
  onPlan: (time: Suggestion) => unknown;
}

/** Asks when, among the times that are free. */
export function PlanSheet({ ref, times, onPlan }: SheetProps) {
  const { clock } = useApp();
  const nav = useNav();
  const id = useId();
  const [at, setAt] = useState(0);
  const chosen = times[Math.min(at, times.length - 1)]!;
  const { item } = chosen;
  const today = localDate(clock());
  const day = (date: string) =>
    date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' });
  const box = useRef<HTMLDialogElement | null>(null);
  const close = () => box.current?.close();
  // A page that opens above must not lie under the sheet.
  useEffect(() => close, []);
  return (
    <dialog
      className="plan-sheet"
      aria-labelledby={id}
      ref={(element) => {
        box.current = element;
        if (typeof ref === 'function') ref(element);
        else if (ref) ref.current = element;
      }}
      // A tap beside it closes it.
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div className="stack">
        <h2 id={id}>{item.title}</h2>
        <fieldset className="plan-times">
          <legend className="muted small">You are free</legend>
          {times.map((time, i) => (
            <label key={time.date}>
              <input type="radio" name={id} checked={time === chosen} onChange={() => setAt(i)} />
              <span>{day(time.date)}</span>
              <span className="small">
                {formatTime(time.start).replace(/ .M$/, '')} to {formatTime(time.end)}
              </span>
            </label>
          ))}
        </fieldset>
        <button
          className="button life-button"
          onClick={() => {
            close();
            onPlan(chosen);
          }}
        >
          Plan it
        </button>
        <div className="under">
          <button
            className="soft-link"
            onClick={() => {
              close();
              nav.open({ name: 'new-event', date: chosen.date, item });
            }}
          >
            Another time
          </button>
          <button className="soft-link" onClick={close}>
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}
