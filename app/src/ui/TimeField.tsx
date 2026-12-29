import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DAY, minutesOf, timeOf } from '../core/schedule.ts';
import { typedTimes } from '../core/typedTime.ts';
import { formatSpan, formatTime } from '../core/words.ts';

const STEP = 15;

interface Props {
  label: string;
  value: string | null;
  empty: string;
  /** For an end: when it starts. The list goes on from there and says how long it would be. */
  after?: string | null;
  onChange: (next: string | null) => void;
}

/** A time to type, step with the arrows, or choose from a list. For a mouse and a keyboard: a phone has its own wheel. */
export function TimeField({ label, value, empty, after = null, onChange }: Props) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  /** The list goes up when there is no room below. */
  const [up, setUp] = useState(false);
  /** What is being typed, until it is taken over. */
  const [typed, setTyped] = useState<string>();
  /** Which of two meanings was chosen with the arrows. */
  const [second, setSecond] = useState(false);

  const words = value ? formatTime(minutesOf(value)) : '';
  const meant = typed?.trim() ? typedTimes(typed, after) : undefined;
  const from = after ? minutesOf(after) + STEP : 0;
  const options = meant ?? Array.from({ length: after ? DAY / STEP - 1 : DAY / STEP }, (_, i) => timeOf(from + i * STEP));
  /** The one that is marked: what Enter takes, or the time it is, or the last one before it. */
  const near = value ? minutesOf(value) : after ? minutesOf(after) + 60 : 9 * 60;
  const marked = meant ? Number(second && meant.length > 1) : Math.max(0, options.findLastIndex((_, i) => i * STEP <= (near - from + DAY) % DAY));

  useLayoutEffect(() => {
    const row = list.current?.children[marked] as HTMLElement | undefined;
    if (row) list.current!.scrollTop = row.offsetTop - (list.current!.clientHeight - row.offsetHeight) / 2;
  }, [open, marked, !meant]);

  function show() {
    if (open) return;
    const { top, bottom } = field.current!.getBoundingClientRect();
    setUp(innerHeight - bottom < 240 && top > 240);
    setOpen(true);
  }
  function take(next: string | null) {
    setTyped(undefined);
    setSecond(false);
    if (next !== value) onChange(next);
  }
  /** What was typed counts. What means nothing is forgotten. */
  function finish() {
    if (typed === '') take(null);
    else if (typed !== undefined) take(meant?.[marked] ?? value);
  }
  function step(by: 1 | -1) {
    if (meant && meant.length > 1) return setSecond(by > 0);
    const now = meant?.[0] ? minutesOf(meant[0]) : near;
    if (!value && !meant?.[0]) return take(timeOf(now));
    take(timeOf(by > 0 ? Math.floor(now / STEP) * STEP + STEP : Math.ceil(now / STEP) * STEP - STEP));
  }
  function onKeyDown(event: KeyboardEvent) {
    const by = ({ ArrowDown: 1, ArrowUp: -1 } as const)[event.key as 'ArrowDown'];
    if (by) {
      show();
      step(by);
      // The new time is ready to be typed over.
      requestAnimationFrame(() => typed === undefined && field.current?.select());
    } else if (event.key === 'Enter') {
      finish();
      setOpen(!open);
      requestAnimationFrame(() => field.current?.select());
    } else if (event.key === 'Escape' && (open || typed !== undefined)) {
      setTyped(undefined);
      setOpen(false);
      event.stopPropagation();
    } else return;
    event.preventDefault();
  }

  return (
    <span className="value-pill time-field" data-empty={!value || undefined}>
      <input
        ref={field}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open && options.length > 0 ? `${id} ${marked}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={empty}
        value={typed ?? words}
        onFocus={(event) => event.target.select()}
        // All of it is chosen, so that typing takes its place. The browser would put the cursor there.
        onMouseDown={(event) => {
          show();
          if (typed !== undefined) return;
          event.preventDefault();
          field.current!.focus();
          field.current!.select();
        }}
        onChange={(event) => {
          setTyped(event.target.value);
          setSecond(false);
          show();
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          finish();
          setOpen(false);
        }}
      />
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label="Times" className="time-list" data-up={up || undefined}>
          {options.map((time, i) => (
            <li
              key={time}
              id={`${id} ${i}`}
              role="option"
              aria-selected={i === marked}
              // The field keeps the focus, and with it what was typed.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                take(time);
                setOpen(false);
              }}
            >
              {formatTime(minutesOf(time))}
              {after && <span>{formatSpan((minutesOf(time) - minutesOf(after) + DAY) % DAY || DAY)}</span>}
            </li>
          ))}
          {options.length === 0 && <li className="time-hint">Try 5:15 pm</li>}
        </ul>
      )}
    </span>
  );
}
