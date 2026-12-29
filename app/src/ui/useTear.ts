import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { comesOff, pull } from '../core/ticket.ts';
import { tapHand } from '../platform/device.ts';

const FLIGHT = 560;
/** A torn ticket makes room for the next one long before this. */
const AT_LAST = 1500;
/** What moves less than this is a tap. */
const STEADY = 5;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Hand {
  id: number;
  /** The part that is held. */
  part: HTMLElement;
  x: number;
  y: number;
  grip: number;
  mouse: boolean;
  pulling: boolean;
  steps: number;
  began: number;
}

interface Options {
  /** Asks for the time. Says whether one was chosen. */
  ask: () => Promise<boolean>;
  /** A pull alone is enough, because there is a time on the stub. */
  timed: boolean;
  /** It is called at once and gets the time until the stub is out of sight. It says whether that was saved. */
  onTear: (gone: Promise<void>) => Promise<boolean>;
  /** It was let go too early. */
  onShort: () => void;
}

/**
 * A ticket and its stub can be pulled apart, in any direction and by either part. The stub then flies to Week. If it
 * was let go too early, was not saved, or got no time, the ticket is whole again. A tap on the stub asks for the time.
 */
export function useTear({ ask, timed, onTear, onShort }: Options) {
  const ticket = useRef<HTMLDivElement>(null);
  const hand = useRef<Hand | null>(null);
  const dragged = useRef(false);
  const busy = useRef(false);
  const stubOf = () => ticket.current!.querySelector<HTMLElement>('.ticket-stub');
  const mainOf = () => ticket.current!.querySelector<HTMLElement>('.ticket-main')!;

  function show(one: Hand, dx: number, dy: number) {
    const now = pull(dx, dy, one.grip);
    const { style, dataset } = one.part;
    const inner = one.part === mainOf() ? '100%' : '0';
    // A mouse has already lifted the stub a little, see life.css.
    const lift = one.mouse && one.part !== mainOf() && now.hinge === 'top' ? 1 - now.torn : 0;
    style.transition = 'none';
    style.transformOrigin = `${inner} ${now.hinge === 'top' ? '0' : '100%'}`;
    style.transform = `translate(${(now.x + 4 * lift).toFixed(1)}px, ${now.y.toFixed(1)}px) rotate(${(now.turn - 2 * lift).toFixed(2)}deg)`;
    dataset.torn = now.torn >= 1 ? 'off' : 'partly';
    return now;
  }

  function restore(part: HTMLElement | null) {
    if (!part) return;
    part.style.transition = still() ? 'none' : 'transform 0.45s cubic-bezier(0.3, 1.5, 0.5, 1)';
    part.style.transform = '';
    delete part.dataset.torn;
  }

  async function tear(asked: boolean) {
    const stub = stubOf();
    if (busy.current || !stub) return;
    busy.current = true;
    const main = mainOf();
    const whole = () => {
      for (const part of [stub, main]) {
        for (const animation of part.getAnimations()) if (!(animation instanceof CSSAnimation || animation instanceof CSSTransition)) animation.cancel();
        restore(part);
      }
      busy.current = false;
    };
    if (asked && !(await ask())) return whole();
    let gone = Promise.resolve();
    if (!still()) {
      fly(stub);
      restore(main);
      // What is left of the ticket follows, so that the next one finds the place free.
      main.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: FLIGHT - 200, fill: 'forwards' });
      gone = new Promise((done) => setTimeout(done, FLIGHT));
    }
    tapHand();
    const saved = await onTear(gone);
    await gone;
    // The next ticket comes in a moment. Until then this one stays torn.
    if (saved) setTimeout(whole, AT_LAST);
    else whole();
  }

  // A pull to the side must not move the page. A finger that goes up or down still scrolls it.
  useEffect(() => {
    const whole = ticket.current!;
    const hold = (event: TouchEvent) => hand.current?.pulling && event.cancelable && event.preventDefault();
    whole.addEventListener('touchmove', hold, { passive: false });
    return () => whole.removeEventListener('touchmove', hold);
  }, []);

  const handlers = {
    ref: ticket,
    onPointerDown: (event: PointerEvent) => {
      dragged.current = false;
      const stub = stubOf();
      if (!stub || busy.current || hand.current || event.button !== 0) return;
      const part = stub.contains(event.target as Node) ? stub : mainOf();
      if (!part.contains(event.target as Node)) return;
      const box = part.getBoundingClientRect();
      hand.current = {
        id: event.pointerId, part, x: event.clientX, y: event.clientY, grip: (event.clientY - box.top) / box.height,
        mouse: event.pointerType === 'mouse', pulling: false, steps: 0, began: event.timeStamp,
      };
      delete stub.dataset.hint;
      try {
        // From now on it gets every move, also a quick one that is already outside.
        part.setPointerCapture(event.pointerId);
      } catch {
        // The finger is already gone.
      }
    },
    onPointerMove: (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - one.x, event.clientY - one.y];
      const far = Math.hypot(dx, dy);
      if (far > STEADY) dragged.current = true;
      // A finger that goes up or down may only want to scroll.
      if (!one.pulling && (one.mouse ? far > STEADY : far > 6 && Math.abs(dx) > Math.abs(dy) * 0.7)) one.pulling = true;
      const { steps } = show(one, dx, one.pulling || one.mouse ? dy : 0);
      if (steps > one.steps && one.pulling) tapHand();
      one.steps = steps;
    },
    onPointerUp: (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      hand.current = null;
      const [dx, dy] = [event.clientX - one.x, event.clientY - one.y];
      const far = Math.hypot(dx, dy);
      if (far <= STEADY || !(one.pulling || one.mouse)) return restore(one.part);
      dragged.current = true;
      const now = show(one, dx, dy);
      if (comesOff(now, far / Math.max(1, event.timeStamp - one.began))) return void tear(!timed);
      restore(one.part);
      onShort();
    },
    onPointerCancel: (event: PointerEvent) => {
      if (hand.current?.id !== event.pointerId) return;
      restore(hand.current.part);
      hand.current = null;
    },
    // The end of a pull is not a tap.
    onClickCapture: (event: MouseEvent) => {
      const part = (event.target as Element).closest('.ticket-main, .ticket-stub');
      if (part && (busy.current || (dragged.current && event.detail > 0))) event.stopPropagation();
    },
  };
  return { handlers, onTap: () => void tear(true) };
}

/** The stub goes to where it is planned now: the tab Week. */
function fly(stub: HTMLElement) {
  const middle = () => {
    const box = stub.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  // Where it hangs now, said from its own middle.
  const turn = Number(stub.style.transform.match(/rotate\((-?[\d.]+)/)?.[1] ?? 0);
  const [nowX, nowY] = middle();
  Object.assign(stub.style, { transition: 'none', transform: 'none' });
  const [homeX, homeY] = middle();
  const [x, y] = [nowX - homeX, nowY - homeY];
  const week = document.querySelector('.dock button[aria-label="Week"]')?.getBoundingClientRect();
  const [toX, toY] = week ? [week.x + week.width / 2 - homeX, week.y + week.height / 2 - homeY] : [x + stub.offsetWidth, y + stub.offsetHeight / 3];
  stub.dataset.torn = 'off';
  stub.style.transformOrigin = '50% 50%';
  stub.animate(
    [
      { transform: `translate(${x}px, ${y}px) rotate(${turn}deg)`, opacity: 1, easing: 'cubic-bezier(0.2, 0.8, 0.4, 1)' },
      { transform: `translate(${x + 10}px, ${y - 16}px) rotate(${turn / 2 + 4}deg) scale(1.04)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(0.5, 0, 0.6, 1)' },
      { opacity: 1, offset: 0.86 },
      { transform: `translate(${toX}px, ${toY}px) rotate(-10deg) scale(0.16)`, opacity: 0 },
    ],
    { duration: FLIGHT, fill: 'forwards' },
  );
}
