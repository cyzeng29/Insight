import { useNav } from '../app.ts';
import type { DayPlan, Occurrence } from '../core/schedule.ts';
import { formatBlock } from '../core/words.ts';

export const KIND_NAMES: Record<Occurrence['kind'], string> = { work: 'Work', life: 'Life', phone: 'iPhone calendar' };

/** A day as plain rows. Holds the same events as the dial. */
export function DayList({ plan }: { plan: DayPlan }) {
  const all = [...plan.allDay, ...plan.blocks];
  if (all.length === 0) return <p className="muted">Nothing planned.</p>;
  return (
    <ul className="list">
      {all.map((one) => (
        <li key={`${one.eventId}-${one.date}-${one.start}`}>
          <EventRow one={one} />
        </li>
      ))}
    </ul>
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
