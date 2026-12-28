import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { comesOff, pull } from '../core/ticket.ts';
import { tapHand } from '../platform/device.ts';

const FLIGHT = 420;
/** A torn ticket makes room for the next one long before this. */
const AT_LAST = 1500;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lets a stub be pulled off its ticket to the right. `onTear` is called at once and gets the time until the stub is
 * out of sight. It says whether that was saved: if not, the ticket is whole again. A tap only calls `onTap`.
 */
export function useTear(onTear: (gone: Promise<void>) => Promise<boolean>, onTap: () => void) {
  const stub = useRef<HTMLButtonElement>(null);
  const held = useRef<{ id: number; x: number; y: number; grip: number; pulling: boolean; steps: number; at: number; far: number; speed: number } | null>(null);
  const dragged = useRef(false);
  const busy = useRef(false);

  function show(dx: number, dy: number, grip: number) {
    const now = pull(dx, dy, grip);
    const { style, dataset } = stub.current!;
    style.transition = 'none';
    const off = now.torn >= 1;
    style.transformOrigin = now.hinge === 'top' ? '0 0' : '0 100%';
    // The free end moves away from the ticket. Once it is off, the stub hangs in the hand.
    const turn = now.hinge === 'top' ? -now.turn : now.turn;
    style.transform = off ? `translate(${dx * 0.9}px, ${dy * 0.9}px) rotate(${turn}deg)` : `translateX(${now.gap}px) rotate(${turn}deg)`;
    dataset.torn = off ? 'off' : 'partly';
    return now;
  }

  function restore() {
    const button = stub.current;
    if (!button) return;
    button.style.transition = still() ? 'none' : 'transform 0.4s var(--glide)';
    button.style.transform = '';
    delete button.dataset.torn;
  }

  /** Takes the stub off, from where it is. */
  async function tear(dx = 0, dy = 0) {
    if (busy.current) return;
    busy.current = true;
    const button = stub.current!;
    const rest = button.previousElementSibling!;
    let gone = Promise.resolve();
    if (!still()) {
      const from = button.style.transform || 'none';
      if (from === 'none') button.style.transformOrigin = '0 0';
      button.dataset.torn = 'off';
      button.animate(
        [
          { transform: from, opacity: 1 },
          ...(from === 'none' ? [{ transform: 'translateX(5px) rotate(-9deg)', opacity: 1, offset: 0.4 }] : []),
          { transform: `translate(${dx + 90}px, ${dy + 24}px) rotate(-14deg)`, opacity: 0 },
        ],
        { duration: FLIGHT, easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)', fill: 'forwards' },
      );
      // What is left of the ticket follows, so that the next one finds the place free.
      rest.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, delay: FLIGHT - 140, fill: 'forwards' });
      gone = new Promise((done) => setTimeout(done, FLIGHT));
    }
    tapHand();
    const saved = await onTear(gone);
    await gone;
    const mend = () => {
      for (const part of [button, rest]) for (const animation of part.getAnimations()) animation.cancel();
      restore();
      busy.current = false;
    };
    // The next ticket comes in a moment. Until then this one stays torn.
    if (saved) setTimeout(mend, AT_LAST);
    else mend();
  }

  // Pulling a stub must not move the page. A finger that goes up or down still scrolls it.
  useEffect(() => {
    const button = stub.current!;
    const hold = (event: TouchEvent) => held.current?.pulling && event.cancelable && event.preventDefault();
    button.addEventListener('touchmove', hold, { passive: false });
    return () => button.removeEventListener('touchmove', hold);
  }, []);

  const handlers = {
    ref: stub,
    onPointerDown: (event: PointerEvent) => {
      dragged.current = false;
      if (busy.current || held.current || event.button !== 0) return;
      const box = stub.current!.getBoundingClientRect();
      held.current = { id: event.pointerId, x: event.clientX, y: event.clientY, grip: (event.clientY - box.top) / box.height, pulling: false, steps: 0, at: event.timeStamp, far: 0, speed: 0 };
    },
    onPointerMove: (event: PointerEvent) => {
      const hand = held.current;
      if (hand?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
      if (!hand.pulling) {
        if (Math.hypot(dx, dy) < 6 || dx < Math.abs(dy) * 0.6) return;
        hand.pulling = true;
        dragged.current = true;
        delete stub.current!.dataset.hint;
        try {
          stub.current!.setPointerCapture(event.pointerId);
        } catch {
          // The finger is already gone.
        }
      }
      const far = Math.hypot(dx, dy);
      const time = Math.max(1, event.timeStamp - hand.at);
      hand.speed = hand.speed * 0.6 + ((far - hand.far) / time) * 0.4;
      [hand.at, hand.far] = [event.timeStamp, far];
      const { steps } = show(dx, dy, hand.grip);
      if (steps > hand.steps) tapHand();
      hand.steps = steps;
    },
    onPointerUp: (event: PointerEvent) => {
      const hand = held.current;
      if (hand?.id !== event.pointerId) return;
      held.current = null;
      if (!hand.pulling) return;
      const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
      if (comesOff(pull(dx, dy, hand.grip), hand.speed)) void tear(dx, dy);
      else restore();
    },
    onPointerCancel: (event: PointerEvent) => {
      if (held.current?.id !== event.pointerId) return;
      held.current = null;
      restore();
    },
    onClick: (event: MouseEvent) => {
      // The end of a pull is not a tap.
      if (busy.current || (dragged.current && event.detail > 0)) return;
      onTap();
    },
  };
  return { handlers, tear };
}
