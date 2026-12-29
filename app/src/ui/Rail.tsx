import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useAction, useApp, useDate, useLoad, useNav } from '../app.ts';
import { movedInput, placeOf, STEP } from '../core/carry.ts';
import { daysBetween, formatDate } from '../core/dates.ts';
import type { LifeItem } from '../core/life.ts';
import { fitNear, hoursLine, LENGTHS, longestOf, ordersFor, partsIn } from '../core/rail.ts';
import { DAY, timeOf, type Occurrence, type Span } from '../core/schedule.ts';
import { shortTime } from '../core/words.ts';
import { inDay } from '../core/wheel.ts';
import { tapHand } from '../platform/device.ts';

/** What the rail needs from the ring above it. Times are those of the wheel. */
export interface Dial {
  /** Shows a piece under the pointer, and says when it would start. Nothing where it does not fit, or beside the ring. */
  carry(at: { clientX: number; clientY: number }, minutes: number, title: string): number | undefined;
  /** Shows faintly where something would go. Nothing takes it away again. */
  hint(start?: number, minutes?: number): void;
  /** Where a time is on the screen, and how far the ring is turned there. */
  spot(time: number): { x: number; y: number; angle: number };
  /** A new piece comes down in a moment. */
  land(key: string): void;
}
export interface Slot extends Span {
  /** When the next thing would start. */
  at: number;
}
interface Props {
  date: string;
  slot: Slot;
  /** Everything on that day that is free. */
  parts: Span[];
  /** The piece on the ring that was tapped. */
  chosen?: Occurrence;
  dial: Dial;
  /** The next thing starts at this time. The ring turns there, after a while if something is still flying. */
  onAt: (at: number, wait?: number) => void;
  /** Only turns the ring. */
  onTurn: (time: number) => void;
  onDone: () => void;
  onClose: () => void;
  /** Reads the day again. */
  onChange: () => Promise<void>;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SLOP = 6;
/** Without a length, this much is shown while a ticket is in the hand. */
const GUESS = 60;

/** What is still open in Life, as tickets on a rail. A tap or a pull puts one into the free time on the ring. */
export function Rail({ date, slot, parts, chosen, dial, onAt, onTurn, onDone, onClose, onChange }: Props) {
  const { events, life } = useApp();
  const nav = useNav();
  const today = useDate();
  const { run } = useAction();
  const [items, reload] = useLoad(async () => ordersFor(await life.list(), date, today), [date, today, nav.changes]);
  /** The ticket that was asked how long it takes. */
  const [asked, setAsked] = useState<string>();
  const rail = useRef<HTMLElement>(null);
  const line = useRef<HTMLUListElement>(null);
  const day = daysBetween(today, date) * DAY;
  const room = partsIn(slot, parts);
  const most = longestOf(room);
  const fits = (item: LifeItem) => (item.estimateMinutes ?? STEP) <= most;
  const orders = items && [...items.filter(fits), ...items.filter((item) => !fits(item))];
  const when = (time: number) => `${date === today ? '' : `${formatDate(date, { weekday: 'short' })} `}${shortTime(inDay(time))}`;

  // The dock must not cover the tickets on a small screen.
  useEffect(() => {
    rail.current!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
    rail.current!.querySelector<HTMLElement>('.rail-time')?.focus({ preventScroll: true });
    return () => dial.hint();
  }, []);
  useSway(line);
  useSlide(line, orders?.map(({ id }) => id).join() ?? '');

  /** Saves it first. Then the ticket flies to its place. */
  const put = (item: LifeItem, minutes: number, start: number, from?: DOMRect) =>
    run(async () => {
      if (item.estimateMinutes === null) {
        const { type, title, target } = item;
        await life.change(item.id, { type, title, target, estimateMinutes: minutes });
      }
      const at = start - day;
      const [id] = await events.add([{
        title: item.title, kind: 'life', date, startTime: timeOf(at), endTime: timeOf(at + minutes), allDay: false,
        repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: item.id,
      }]);
      tapHand();
      dial.land(`${id} ${date} ${at}`);
      if (from) fly(item.id, from, dial.spot(start + minutes / 2));
      nav.say(`On the clock: ${item.title}, ${when(start)}`, () => events.remove([id!]), true);
      setAsked(undefined);
      await onChange();
      await reload();
      // The next one goes right after it.
      onAt(start + minutes, from ? 420 : 160);
    });

  function fly(id: string, from: DOMRect, to: { x: number; y: number; angle: number }) {
    const ticket = line.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!ticket || calm()) return;
    const ghost = inHand(ticket, from);
    ticket.dataset.gone = '';
    const [dx, dy] = [to.x - from.x - from.width / 2, to.y - from.y - from.height / 2];
    ghost
      .animate(
        [
          { transform: 'none', opacity: 1, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
          { transform: 'translateY(7px) rotate(-2deg)', opacity: 1, offset: 0.2, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' },
          { transform: `translate(${dx}px, ${dy}px) rotate(${to.angle}rad) scale(0.3)`, opacity: 1, offset: 0.9 },
          { transform: `translate(${dx}px, ${dy}px) rotate(${to.angle}rad) scale(0.24)`, opacity: 0 },
        ],
        { duration: 420, fill: 'forwards' },
      )
      .finished.then(() => ghost.remove(), () => ghost.remove());
  }
  /** A copy that is not held back by the edges of the row. */
  function inHand(ticket: HTMLElement, from: DOMRect): HTMLElement {
    const ghost = ticket.cloneNode(true) as HTMLElement;
    const box = rail.current!.getBoundingClientRect();
    ghost.classList.add('in-hand');
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { left: `${from.x - box.x}px`, top: `${from.y - box.y}px`, width: `${from.width}px`, height: `${from.height}px` });
    return rail.current!.appendChild(ghost);
  }

  function tap(item: LifeItem, from: DOMRect) {
    if (!fits(item)) return;
    const minutes = item.estimateMinutes;
    if (minutes === null) return setAsked(asked === item.id ? undefined : item.id);
    const start = fitNear(room, slot.at, minutes);
    if (start !== null) void put(item, minutes, start, from);
  }
  const wouldGo = (item: LifeItem) => {
    const minutes = item.estimateMinutes ?? GUESS;
    const start = fitNear(room, slot.at, minutes);
    dial.hint(start ?? undefined, minutes);
  };

  /** Every quarter of an hour that is free, and where a free part begins. */
  const starts = room.flatMap(({ start, end }) => {
    const first = Math.floor(start / STEP) * STEP;
    return [start, ...Array.from({ length: Math.ceil((end - first) / STEP) - 1 }, (_, i) => first + (i + 1) * STEP)];
  });
  function step(by: 1 | -1) {
    if (!chosen) {
      const next = by > 0 ? starts.find((time) => time > slot.at) : starts.findLast((time) => time < slot.at);
      if (next !== undefined) onAt(next);
      return;
    }
    const { start, end } = chosen;
    const free = partsIn({ start: day, end: day + DAY }, [...parts, { start: day + start, end: day + end }].sort((a, b) => a.start - b.start).reduce<Span[]>(joined, []));
    const next = fitNear(free, day + start + by * STEP, end - start);
    if (next === null || (next - day - start) * by <= 0) return;
    void run(async () => {
      await moveOne(events, chosen, next - day);
      await onChange();
      onTurn(next);
    });
  }
  const takeOff = () =>
    run(async () => {
      const { title, eventId } = chosen!;
      const back = await events.get(eventId);
      await events.remove([eventId]);
      tapHand();
      nav.say(`Off the clock: ${title}`, back ? async () => void (await events.add([back])) : undefined, true);
      onDone();
      await onChange();
      await reload();
    });

  const time = chosen ? day + chosen.start : slot.at;
  const part = room.find(({ start, end }) => slot.at >= start && slot.at < end);
  return (
    <section
      ref={rail}
      className="rail"
      aria-label={chosen ? chosen.title : 'Fill free time'}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (asked) setAsked(undefined);
        else onClose();
      }}
    >
      <header className="rail-head" data-plain={(!chosen && !!part) || undefined}>
        <div className="rail-pick">
          <button className="rail-step" aria-label="Earlier" onClick={() => step(-1)}>
            <Sign />
          </button>
          <p className="rail-time" tabIndex={-1} aria-live="polite">
            {when(time)}
          </p>
          <button className="rail-step" aria-label="Later" onClick={() => step(1)}>
            <Sign more />
          </button>
        </div>
        {chosen ? (
          <button className="rail-name" onClick={() => nav.open({ name: 'event', eventId: chosen.eventId, date })}>
            {chosen.title}
          </button>
        ) : (
          !part && <p className="rail-until">{most > 0 ? 'Planned' : 'No free time left'}</p>
        )}
        {chosen && (
          <button className="rail-off" onClick={takeOff}>
            Take off
          </button>
        )}
        <button className="rail-close" aria-label={chosen ? 'Done' : 'Close'} onClick={chosen ? onDone : onClose}>
          <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      </header>
      <div className="rail-bar" aria-hidden="true" />
      {orders && (
        <ul ref={line} className="rail-line">
          {orders.map((item, i) => (
            <Order
              key={item.id}
              item={item}
              place={i}
              fits={fits(item)}
              most={most}
              asked={asked === item.id}
              onTap={(from) => tap(item, from)}
              onLength={(minutes, from) => {
                const start = fitNear(room, slot.at, minutes);
                if (start !== null) void put(item, minutes, start, from);
              }}
              onHint={(on) => (on && fits(item) ? wouldGo(item) : dial.hint())}
              onLift={(ticket) => inHand(ticket, ticket.getBoundingClientRect())}
              onCarry={(at) => dial.carry(at, item.estimateMinutes ?? GUESS, item.title)}
              onDrop={(start) => {
                dial.hint();
                if (item.estimateMinutes !== null) return void put(item, item.estimateMinutes, start);
                onAt(start);
                setAsked(item.id);
              }}
              onMissed={() => dial.hint()}
            />
          ))}
          {orders.length === 0 && (
            <li className="rail-empty">
              Nothing is waiting in Life.
              <button className="soft-link" onClick={() => nav.open({ name: 'life-item', type: 'bucket' })}>
                Add one
              </button>
            </li>
          )}
          <li className="rail-hook">
            <button
              className="order is-blank"
              data-id="new"
              onClick={() => {
                nav.open({ name: 'new-event', date, startTime: timeOf(inDay(slot.at)) });
                onClose();
              }}
            >
              Something else
              <Sign more />
            </button>
          </li>
        </ul>
      )}
    </section>
  );
}

/** Puts parts together that touch. */
function joined(all: Span[], next: Span): Span[] {
  const last = all.at(-1);
  if (!last || next.start > last.end) return [...all, next];
  return [...all.slice(0, -1), { start: last.start, end: Math.max(last.end, next.end) }];
}

/** Saves another start for something on the ring. It keeps its length. */
export async function moveOne(events: ReturnType<typeof useApp>['events'], one: Occurrence, start: number): Promise<void> {
  const event = await events.get(one.eventId);
  if (!event) return;
  const place = placeOf(one);
  await events.change(one.eventId, movedInput(event, { ...place, start, end: start + place.end - place.start }));
}

interface OrderProps {
  item: LifeItem;
  /** The first ones swing in first. */
  place: number;
  fits: boolean;
  /** The longest free time that is left. */
  most: number;
  asked: boolean;
  onTap: (from: DOMRect) => void;
  onLength: (minutes: number, from: DOMRect) => void;
  onHint: (on: boolean) => void;
  /** Gives the copy that is moved. */
  onLift: (ticket: HTMLElement) => HTMLElement;
  onCarry: (at: PointerEvent) => number | undefined;
  onDrop: (start: number) => void;
  onMissed: () => void;
}

function Order({ item, place, fits, most, asked, onTap, onLength, onHint, onLift, onCarry, onDrop, onMissed }: OrderProps) {
  const ticket = useRef<HTMLButtonElement>(null);
  const hand = useRef<{ id: number; x: number; y: number; left: number; ghost?: HTMLElement; scrolls?: boolean; start?: number }>(undefined);
  /** The end of a pull is not a tap. */
  const pulled = useRef(false);
  const swing = () => {
    if (calm() || ticket.current!.getAnimations().length > 0) return;
    ticket.current!.animate([{ rotate: '0deg' }, { rotate: '-2.6deg' }, { rotate: '1.9deg' }, { rotate: '-1.1deg' }, { rotate: '0.4deg' }, { rotate: '0deg' }], { duration: 900, easing: 'ease-in-out' });
  };
  // A finger that pulls a ticket off does not move the page.
  useEffect(() => {
    const button = ticket.current;
    if (!button) return;
    const hold = (event: TouchEvent) => hand.current?.ghost && event.cancelable && event.preventDefault();
    button.addEventListener('touchmove', hold, { passive: false });
    return () => button.removeEventListener('touchmove', hold);
  }, [asked]);

  // When the question goes away without an answer, the ticket has the focus again.
  const wasAsked = useRef(false);
  useEffect(() => {
    if (wasAsked.current && !asked && document.activeElement === document.body) ticket.current?.focus({ preventScroll: true });
    wasAsked.current = asked;
  }, [asked]);

  function onPointerDown(event: PointerEvent) {
    pulled.current = false;
    if (event.button !== 0 || hand.current) return;
    hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: ticket.current!.closest('ul')!.scrollLeft };
    // At once: a quick mouse is outside of the ticket with its first move.
    if (event.pointerType === 'mouse') ticket.current!.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event: PointerEvent) {
    const held = hand.current;
    if (held?.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
    const row = ticket.current!.closest('ul')!;
    if (!held.ghost) {
      if (Math.hypot(dx, dy) < SLOP) return;
      pulled.current = true;
      // A mouse moves the row sideways, as a finger does. Upward it takes the ticket off.
      const sideways = Math.abs(dx) > Math.abs(dy) * 1.4 && row.scrollWidth > row.clientWidth + 2;
      held.scrolls ??= sideways;
      if (held.scrolls && dy < -44) held.scrolls = false;
      if (held.scrolls) return void (row.scrollLeft = held.left - dx);
      if (!fits) return;
      try {
        ticket.current!.setPointerCapture(event.pointerId);
      } catch {
        // The finger is already gone.
      }
      held.ghost = onLift(ticket.current!);
      ticket.current!.dataset.gone = '';
      tapHand();
    }
    held.start = onCarry(event);
    held.ghost.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-8, Math.min(8, dx / 14))}deg)`;
    held.ghost.toggleAttribute('data-over', held.start !== undefined);
  }
  function onPointerUp(event: PointerEvent) {
    const held = hand.current;
    if (held?.id !== event.pointerId) return;
    hand.current = undefined;
    const { ghost, start } = held;
    if (!ghost) return;
    const button = ticket.current!;
    if (event.type === 'pointerup' && start !== undefined) {
      ghost.remove();
      if (item.estimateMinutes === null) delete button.dataset.gone;
      return onDrop(start);
    }
    // Back onto the rail.
    onMissed();
    const mend = () => {
      ghost.remove();
      delete button.dataset.gone;
      swing();
    };
    if (calm()) return mend();
    ghost.animate([{ transform: ghost.style.transform }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' }).finished.then(mend, mend);
  }

  const length = item.estimateMinutes === null ? 'How long?' : fits ? hoursLine(item.estimateMinutes) : `needs ${hoursLine(item.estimateMinutes)}`;
  const words: ReactNode = (
    <>
      <span className="order-title">{item.title}</span>
      <span className="order-length">{length}</span>
    </>
  );
  return (
    <li className="rail-hook" style={{ animationDelay: `${240 + Math.min(place, 6) * 65}ms` }}>
      {asked ? (
        <div className="order is-asked" data-id={item.id} role="group" aria-label={`How long does ${item.title} take?`}>
          <span className="order-title">{item.title}</span>
          <div className="order-lengths">
            {LENGTHS.map((minutes, i) => (
              <button
                key={minutes}
                autoFocus={i === 0}
                disabled={minutes > most}
                onClick={(event) => onLength(minutes, event.currentTarget.closest('.order')!.getBoundingClientRect())}
              >
                {hoursLine(minutes).replace(/ hrs?/, ' h')}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button
          ref={ticket}
          className="order"
          data-id={item.id}
          aria-disabled={!fits || undefined}
          onClick={(event) => {
            if (pulled.current && event.detail > 0) return;
            if (!fits) swing();
            onTap(ticket.current!.getBoundingClientRect());
          }}
          onPointerEnter={(event) => event.pointerType === 'mouse' && (swing(), onHint(true))}
          onPointerLeave={(event) => event.pointerType === 'mouse' && !hand.current?.ghost && onHint(false)}
          onFocus={(event) => event.target.matches(':focus-visible') && onHint(true)}
          onBlur={() => onHint(false)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {words}
        </button>
      )}
    </li>
  );
}

const Sign = ({ more }: { more?: boolean }) => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    <path d={more ? 'M2 6h8M6 2v8' : 'M2 6h8'} />
  </svg>
);

/** The tickets lag behind when their row is swiped, and swing until they hang still. */
function useSway(line: { current: HTMLElement | null }) {
  useEffect(() => {
    let [frame, last, angle, speed, before] = [0, 0, 0, 0, 0];
    const move = (at: number) => {
      const row = line.current;
      if (!row) return void (frame = 0);
      const passed = Math.min(32, at - last) / 1000;
      last = at;
      const by = row.scrollLeft - before;
      before = row.scrollLeft;
      speed += (by * 26 - angle * 190 - speed * 7) * passed;
      angle = Math.max(-11, Math.min(11, angle + speed * passed));
      const still = Math.abs(angle) < 0.03 && Math.abs(speed) < 0.3 && by === 0;
      row.style.setProperty('--sway', still ? '0deg' : `${angle.toFixed(2)}deg`);
      frame = still ? 0 : requestAnimationFrame(move);
    };
    const onScroll = (event: Event) => {
      if (event.target !== line.current || frame || calm()) return;
      last = performance.now();
      frame = requestAnimationFrame(move);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, []);
}

/** When a ticket is gone, the ones after it slide along the rail instead of jumping. */
function useSlide(line: { current: HTMLElement | null }, order: string) {
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    for (const hook of line.current?.children ?? []) {
      const id = hook.querySelector<HTMLElement>('.order')?.dataset.id;
      if (!id) continue;
      const [left, was] = [(hook as HTMLElement).offsetLeft, places.current.get(id)];
      now.set(id, left);
      if (was !== undefined && was !== left && !calm()) hook.animate([{ translate: `${was - left}px` }, { translate: '0px' }], { duration: 380, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' });
    }
    places.current = now;
  }, [order]);
}
