import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { DAY, minutesOf, timeOf, type Occurrence } from '../core/schedule.ts';
import { timeWords } from '../core/when.ts';
import { formatSpan, shortTime } from '../core/words.ts';
import { tapHand } from '../platform/device.ts';

/** It moves in steps of so many minutes. The time below it can be any. */
const STEP = 15;
/** So close to the edge, in pixels, the day moves along. */
const EDGE = 28;
/** How long something is before anybody said so. */
const USUAL = 60;

export interface Times {
  startTime: string | null;
  endTime: string | null;
}

interface Props extends Times {
  allDay: boolean;
  /** What else is on that day. */
  blocks: Occurrence[];
  /** The ids of those at the same time. */
  clashes: string[];
  /** The minute it is, if it is that day. */
  now: number | null;
  /** Goes to this time when another day is picked. */
  onChange: (next: Times) => void;
}

const at = (minutes: number) => `${(minutes / DAY) * 100}%`;
const limit = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));

type Part = 'whole' | 'start' | 'end';

/** The day from left to right, with what is planned, and the new thing as a piece to move and stretch. */
export function TimeSlice({ startTime, endTime, allDay, blocks, clashes, now, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  /** How wide the day is, in pixels. The grip of a piece at midnight reaches over it, which `scrollWidth` would count. */
  const wide = () => (box.current!.firstElementChild as HTMLElement).offsetWidth;
  const start = startTime && !allDay ? minutesOf(startTime) : null;
  const open = !endTime;
  const length = start === null ? USUAL : open ? USUAL : (minutesOf(endTime) - start + DAY) % DAY || USUAL;
  const [held, setHeld] = useState<Part | null>(null);

  /** What the hand holds: which part, how far from its edge, and where it was. */
  const hand = useRef<{ id: number; part: Part; off: number; from: number; x: number; start: number; end: number; frame: number } | null>(null);
  const latest = useRef({ start, length, onChange });
  latest.current = { start, length, onChange };

  function set(nextStart: number, nextLength: number, keepOpen = open) {
    const one = latest.current;
    if (nextStart === one.start && nextLength === one.length) return;
    tapHand();
    one.onChange({ startTime: timeOf(nextStart), endTime: keepOpen ? null : timeOf(nextStart + nextLength) });
  }
  function move(part: Part, to: number, from: { start: number; end: number }) {
    const near = Math.round(to / STEP) * STEP;
    // It is never as long as a whole day, and one that ends after midnight stays so until its end is moved back.
    if (part === 'whole') set(limit(near, 0, DAY - STEP), from.end - from.start);
    else if (part === 'end') set(from.start, limit(near, from.start + STEP, Math.min(Math.max(DAY, from.end), from.start + DAY - STEP)) - from.start, false);
    else {
      const next = limit(near, Math.max(0, from.end - DAY + STEP), Math.min(from.end, DAY) - STEP);
      set(next, from.end - next, false);
    }
  }

  // It is in view, also after another time was typed.
  const first = useRef(true);
  useLayoutEffect(() => {
    if (hand.current) return;
    const track = box.current!;
    const minute = wide() / DAY;
    const middle = (start ?? now ?? 14 * 60) + length / 2;
    const [left, right] = [(start ?? 0) * minute - track.scrollLeft, Math.min(DAY, (start ?? 0) + length) * minute - track.scrollLeft];
    const seen = start === null || (left >= 8 && right <= track.clientWidth - 8);
    if (first.current || !seen) track.scrollTo({ left: middle * minute - track.clientWidth / 2, behavior: first.current ? 'instant' : 'smooth' });
    first.current = false;
  }, [start, length]);
  useEffect(() => () => cancelAnimationFrame(hand.current?.frame ?? 0), []);

  /** Follows the hand. At the edge, the day moves on below it. */
  function follow() {
    const [one, track] = [hand.current, box.current];
    if (!one || !track) return;
    const { left, width } = track.getBoundingClientRect();
    const x = one.x - left;
    // Only for a hand that goes there, not for one that starts there.
    const pull = x < EDGE && one.x < one.from ? x - EDGE : x > width - EDGE && one.x > one.from ? x - width + EDGE : 0;
    if (pull) track.scrollLeft += limit(pull / 3, -9, 9);
    move(one.part, ((x + track.scrollLeft - one.off) / wide()) * DAY, one);
    one.frame = pull ? requestAnimationFrame(follow) : 0;
  }

  const touch = (part: Part) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (hand.current || event.button !== 0 || start === null) return;
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      const track = box.current!;
      const x = event.clientX - track.getBoundingClientRect().left + track.scrollLeft;
      const edge = ((part === 'end' ? start + length : start) / DAY) * wide();
      hand.current = { id: event.pointerId, part, off: x - edge, from: event.clientX, x: event.clientX, start, end: start + length, frame: 0 };
      setHeld(part);
    },
    onPointerMove: (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      one.x = event.clientX;
      cancelAnimationFrame(one.frame);
      follow();
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onClick: (event: MouseEvent) => event.stopPropagation(),
  });
  function letGo(event: PointerEvent) {
    if (hand.current?.id !== event.pointerId) return;
    cancelAnimationFrame(hand.current.frame);
    hand.current = null;
    setHeld(null);
  }
  const keys = (part: 'whole' | 'end') => (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!by || start === null) return;
    event.preventDefault();
    event.stopPropagation();
    const step = by * (event.shiftKey ? 60 : STEP);
    if (part === 'whole') set(limit(start + step, 0, DAY - STEP), length);
    else set(start, limit(length + step, STEP, DAY - STEP), false);
  };

  // A mouse can pull the day along. A finger does it by itself.
  const pan = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const panning = {
    onPointerDown: (event: PointerEvent) => {
      pan.current = event.pointerType === 'mouse' && event.button === 0 ? { x: event.clientX, left: box.current!.scrollLeft, moved: false } : null;
    },
    onPointerMove: (event: PointerEvent) => {
      const one = pan.current;
      if (!one || !(event.buttons & 1)) return;
      if (Math.abs(event.clientX - one.x) > 4) one.moved = true;
      if (one.moved) box.current!.scrollLeft = one.left - (event.clientX - one.x);
    },
    onClick: (event: MouseEvent) => {
      if (pan.current?.moved || allDay) return;
      const { left } = box.current!.getBoundingClientRect();
      const minute = ((event.clientX - left + box.current!.scrollLeft) / wide()) * DAY;
      set(limit(Math.floor(minute / 30) * 30, 0, DAY - 30), length, open && start !== null);
    },
  };

  return (
    <div className="slice" data-all-day={allDay || undefined}>
      <div className="slice-scroll" ref={box} {...panning}>
        <div className="slice-day">
          {Array.from({ length: 23 }, (_, i) => (
            <span key={i} className="slice-hour" style={{ left: at((i + 1) * 60) }} aria-hidden="true">
              {shortTime((i + 1) * 60)}
            </span>
          ))}
          <div className="slice-lane">
            {now !== null && <span className="slice-past" style={{ width: at(now) }} />}
            {blocks.map((one) => (
              <span
                key={`${one.eventId} ${one.date}`}
                className={`slice-block ${one.kind}`}
                data-clash={clashes.includes(one.eventId) || undefined}
                style={{ left: at(one.start), width: at(one.end - one.start) }}
              >
                <span>{one.title}</span>
              </span>
            ))}
            {start !== null && (
              <div
                className="slice-piece"
                data-held={held ?? undefined}
                data-open={open || undefined}
                style={{ left: at(start), width: at(Math.min(length, DAY - start)) }}
              >
                <div
                  className="slice-body"
                  role="slider"
                  tabIndex={0}
                  aria-label="When"
                  aria-valuemin={0}
                  aria-valuemax={DAY - STEP}
                  aria-valuenow={start}
                  aria-valuetext={timeWords(startTime!, endTime)}
                  {...touch('whole')}
                  onKeyDown={keys('whole')}
                >
                  {!open && length >= 45 && <span aria-hidden="true">{formatSpan(length)}</span>}
                </div>
                <i className="slice-grip start" {...touch('start')} />
                <i
                  className="slice-grip end"
                  role="slider"
                  tabIndex={0}
                  aria-label="How long"
                  aria-valuemin={STEP}
                  aria-valuemax={DAY - STEP}
                  aria-valuenow={length}
                  aria-valuetext={open ? 'No end time' : formatSpan(length)}
                  {...touch('end')}
                  onKeyDown={keys('end')}
                />
              </div>
            )}
          </div>
        </div>
      </div>
      {allDay && <span className="slice-all">All day</span>}
      {!allDay && start === null && <span className="slice-ask">Tap a time</span>}
    </div>
  );
}
