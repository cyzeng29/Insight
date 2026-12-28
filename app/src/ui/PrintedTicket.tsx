import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app.ts';
import { formatDate, localDate } from '../core/dates.ts';
import type { Occurrence } from '../core/schedule.ts';
import type { Suggestion } from '../core/suggest.ts';
import { beforeLine, sinceLine } from '../core/ticket.ts';
import { aboutSpan, shortTime } from '../core/words.ts';
import { useTear } from './useTear.ts';

interface Props {
  idea: Suggestion;
  /** Its number on the bucket list. */
  number: number | null;
  planned: Occurrence[];
  onTake: (gone: Promise<void>) => Promise<void>;
}

/** Something from Life, printed to fit the free time. Pull the stub off, or tap it, to add it to that day. */
export function PrintedTicket({ idea, number, planned, onTake }: Props) {
  const { clock } = useApp();
  const { item, date, start } = idea;
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const tear = useTear('down', onTake);
  // It is printed when somebody is there to see it.
  useEffect(() => {
    const watch = new IntersectionObserver(([one]) => one!.isIntersecting && (setSeen(true), watch.disconnect()), { rootMargin: '0px 0px -120px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="printed" ref={box} data-seen={seen || undefined}>
      <p className="printed-side muted small">{sinceLine(item.since, clock())}</p>
      <div className="printed-out">
        <div className="printed-ticket">
          <div className="printed-main" aria-hidden="true">
            <span className="eyebrow">{number ? `Nº ${String(number).padStart(2, '0')}` : 'Resolution'}</span>
            <span className="printed-title">{item.title}</span>
            {item.estimateMinutes && <span className="small muted">{aboutSpan(item.estimateMinutes).replace('~', 'about ')}</span>}
          </div>
          <button className="printed-stub" {...tear}>
            <span className="printed-time" aria-hidden="true">
              {date !== localDate(clock()) && <small>{formatDate(date, { weekday: 'long' })}</small>}
              {shortTime(start)}
            </span>
            <b>Add it</b>
          </button>
        </div>
      </div>
      <p className="printed-side muted small">{beforeLine(idea, planned)}</p>
    </div>
  );
}
