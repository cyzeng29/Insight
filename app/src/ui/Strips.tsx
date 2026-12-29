import { useImperativeHandle, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { formatDate } from '../core/dates.ts';
import type { Measure } from '../core/ratings.ts';
import { drawing, factOf, hoursShown, ratingShown, stripLabel, type Strip } from '../core/strips.ts';

/** The hours above the rows, once. */
const HOURS = [['6 AM', 360], ['12 PM', 720], ['6 PM', 1080]] as const;
const percent = (part: number) => `${Number((part * 100).toFixed(2))}%`;

interface Props {
  strips: Strip[];
  /** The ratings that a tap goes through, and the one that was chosen. */
  measures: Measure[];
  chosen?: string;
  onChoose: (id: string) => void;
  today: string;
  /** Minutes after midnight, to mark the present on the row of today. */
  now?: number;
  /** The day that is looked at, if it is not today. */
  here?: string;
  onOpen: (date: string) => void;
  /** After a hard week nothing is said about it. */
  quiet?: boolean;
  /** What is said when no day stands out. */
  otherwise?: string;
  /** Between the sentence and the rows. */
  children?: ReactNode;
  /** Shows it as it is after a part of its time, from 0 to 1. */
  stage?: Ref<(part: number) => void>;
}

/** The week as seven rows, from morning to night, with one rating at the end of each. */
export function Strips({ strips, measures, chosen, onChoose, today, now, here, onOpen, quiet, otherwise, children, stage }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const hours = hoursShown(strips);
  const at = (minutes: number) => (minutes - hours.start) / (hours.end - hours.start);
  const measure = ratingShown(measures, strips, chosen);
  const planned = strips.some(({ pieces }) => pieces.length > 0);
  const fact = (quiet ? undefined : factOf(strips, measure, today)) ?? otherwise ?? (planned ? undefined : 'Nothing planned.');
  /** What it says about the other ratings. */
  const others = quiet ? [] : [...new Set(measures.flatMap((one) => factOf(strips, one, today) ?? []))].filter((one) => one !== fact);
  useImperativeHandle(stage, () => (part) => box.current && show(box.current, part));

  const next = measures.length > 1 && measure ? measures[(measures.indexOf(measure) + 1) % measures.length]! : undefined;
  return (
    <div ref={box} className="strips" style={{ '--now': now === undefined ? undefined : percent(at(now)) } as CSSProperties}>
      {(fact || others.length > 0) && (
        <p className="strips-fact serif">
          {fact && <span>{fact}</span>}
          {others.map((one) => (
            <span key={one} aria-hidden="true">
              {one}
            </span>
          ))}
        </p>
      )}
      {children}
      <div className="strips-head">
        <div className="strips-hours" aria-hidden="true">
          {HOURS.map(([text, minutes]) => (
            <span key={text} style={{ left: percent(at(minutes)) }}>
              {text}
            </span>
          ))}
        </div>
        {next && measure ? (
          <button className="strips-rating" aria-label={`Rating: ${measure.name}. Show ${next.name}`} onClick={() => onChoose(next.id)}>
            {measure.name}
            <svg viewBox="0 0 10 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 5l3-3 3 3M2 9l3 3 3-3" />
            </svg>
          </button>
        ) : (
          <span className="strips-rating">{measure?.name}</span>
        )}
      </div>
      <div className="strips-rows" role="group" aria-label="The days of the week">
        {strips.map((strip) => {
          const { date, pieces, values } = strip;
          const value = measure && values.get(measure.id);
          return (
            <button
              key={date}
              className="strip-row"
              aria-label={stripLabel(strip, measure)}
              aria-current={date === today ? 'date' : undefined}
              data-here={date === here || undefined}
              onClick={() => onOpen(date)}
            >
              <span className="strip-day">{formatDate(date, { weekday: 'short' })}</span>
              <span className="strip-track">
                {HOURS.map(([text, minutes]) => at(minutes) > 0 && <i key={text} className="strip-hour" style={{ left: percent(at(minutes)) }} />)}
                {pieces.map(({ key, kind, start, end, missed, lane, lanes }) => (
                  <i
                    key={key}
                    className={`strip-piece ${kind}`}
                    data-missed={missed || undefined}
                    data-from={at(start)}
                    data-to={at(end)}
                    style={{ left: percent(at(start)), width: percent(at(end) - at(start)), '--lane': lane, '--lanes': lanes } as CSSProperties}
                  >
                    <i />
                  </i>
                ))}
                {stage && <i className="strip-light" />}
                {date === today && now !== undefined && <i className="strip-now" />}
              </span>
              <span className="strip-value" data-none={value === undefined || undefined}>
                {measure && (value ?? '–')}
              </span>
            </button>
          );
        })}
      </div>
      <Key strips={strips} short={!stage} />
    </div>
  );
}

/** What the colors mean. `short` only says what cannot be known from the rest of the app. */
function Key({ strips, short }: { strips: Strip[]; short: boolean }) {
  const pieces = strips.flatMap((strip) => strip.pieces);
  const has = (kind: string) => !short && pieces.some((one) => one.kind === kind);
  if (short ? !pieces.some(({ missed }) => missed) : pieces.length === 0) return null;
  return (
    <ul className="strips-key" aria-hidden="true">
      {(['work', 'life', 'phone'] as const).filter(has).map((kind) => (
        <li key={kind}>
          <i className={kind} /> {{ work: 'Work', life: 'Life', phone: 'Calendar' }[kind]}
        </li>
      ))}
      {pieces.some(({ missed }) => missed) && (
        <li>
          <i data-missed /> Didn’t happen
        </li>
      )}
    </ul>
  );
}

/** Draws the rows as they are at this moment of the story. */
function show(box: HTMLElement, now: number) {
  const done = now >= 1;
  box.toggleAttribute('data-drawing', !done);
  box.querySelectorAll<HTMLElement>('.strip-row').forEach((row, i) => {
    const day = drawing.row(now, i);
    const part = (name: string) => row.querySelector<HTMLElement>(name)!;
    row.style.opacity = String(Math.min(1, day * 6));
    for (const piece of row.querySelectorAll<HTMLElement>('.strip-piece')) {
      const [from, to] = [Number(piece.dataset.from), Number(piece.dataset.to)];
      const seen = Math.max(0, Math.min(1, (day - from) / (to - from)));
      (piece.firstChild as HTMLElement).style.transform = seen < 1 ? `translateX(${(seen - 1) * 100 - 2}%)` : '';
    }
    const light = part('.strip-light');
    light.style.transform = `translateX(${day * 100}%)`;
    light.style.opacity = String(Math.min(1, day * 8, (1 - day) * 8));
    const landed = drawing.value(now, i);
    const value = part('.strip-value');
    value.style.opacity = String(landed);
    value.style.transform = landed < 1 ? `scale(${1.9 - 0.9 * landed})` : '';
  });
  const later = (name: string, seen: number) => {
    const one = box.querySelector<HTMLElement>(name);
    if (!one) return;
    one.style.opacity = String(seen);
    one.style.transform = seen < 1 ? `translateY(${(1 - seen) * 0.5}rem)` : '';
  };
  later('.strips-rating', drawing.value(now, 0));
  later('.strips-fact', drawing.fact(now));
}

/** The same week, small. */
export function MiniStrips({ strips }: { strips: Strip[] }) {
  const hours = hoursShown(strips);
  const at = (minutes: number) => (minutes - hours.start) / (hours.end - hours.start);
  return (
    <div className="strips-mini" aria-hidden="true">
      {strips.map(({ date, pieces }) => (
        <span key={date} className="strip-track">
          {pieces.map(({ key, kind, start, end, missed }) => (
            <i key={key} className={`strip-piece ${kind}`} data-missed={missed || undefined} style={{ left: percent(at(start)), width: percent(at(end) - at(start)) }}>
              <i />
            </i>
          ))}
        </span>
      ))}
    </div>
  );
}
