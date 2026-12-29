import { useNav } from '../app.ts';
import type { DayPlan, Occurrence } from '../core/schedule.ts';
import { formatBlock, formatTime } from '../core/words.ts';
import { freeLine, nextLine } from './DayDial.tsx';

export const KIND_NAMES: Record<Occurrence['kind'], string> = { work: 'Work', life: 'Life', phone: 'iPhone calendar' };

/** A day as plain rows. Says the same as the dial. */
export function DayList({ plan, now }: { plan: DayPlan; now: number }) {
  const all = [...plan.allDay, ...plan.blocks];
  const next = nextLine(plan, now);
  const free = freeLine(plan, now);
  return (
    <div className="stack">
      <div className="small">
        <p>
          Now {formatTime(now)}. {next.text}
        </p>
        {free && (
          <p className="life">
            Longest free time: {formatTime(free.start)} to {formatTime(free.end)}
          </p>
        )}
      </div>
      {all.length > 0 && (
        <ul className="list">
          {all.map((one) => (
            <li key={`${one.eventId}-${one.date}-${one.start}`}>
              <EventRow one={one} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EventRow({ one }: { one: Occurrence }) {
  const nav = useNav();
  const content = (
    <>
      <span>{one.title}</span>
      <span className="muted small">
        {one.allDay ? 'All day' : formatBlock(one)} · {KIND_NAMES[one.kind]}
      </span>
    </>
  );
  // The iPhone's own events can only be changed in its calendar app.
  if (one.kind === 'phone') return <div className="event-row phone">{content}</div>;
  return (
    <button className={`event-row ${one.kind}`} onClick={() => nav.open({ name: 'event', eventId: one.eventId, date: one.date })}>
      {content}
    </button>
  );
}
