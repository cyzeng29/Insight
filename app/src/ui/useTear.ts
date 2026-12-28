import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { comesOff, pull } from '../core/ticket.ts';

const FLIGHT = 460;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lets a stub be torn off its ticket, down or to the right, with a finger or with a tap. `onTear` is called at once
 * and gets the time until the stub is out of sight. If the ticket is still there afterwards, it is whole again.
 */
export function useTear(away: 'down' | 'right', onTear: (gone: Promise<void>) => Promise<void>) {
  const stub = useRef<HTMLButtonElement>(null);
  const held = useRef<{ id: number; x: number; y: number; grip: number; pulling: boolean; torn: number; at: number; far: number; speed: number } | null>(null);
  const dragged = useRef(false);
  const busy = useRef(false);

  /** Along and away from the perforation, for a move on the screen. */
  const turned = (dx: number, dy: number) => (away === 'down' ? { out: dy, along: dx } : { out: dx, along: dy });

  function show(dx: number, dy: number, grip: number) {
    const { out, along } = turned(dx, dy);
    const now = pull(out, along, grip);
    const { style } = stub.current!;
    const start = now.hinge === 'start';
    style.transition = 'none';
    style.transformOrigin = away === 'down' ? (start ? '0 0' : '100% 0') : start ? '0 0' : '0 100%';
    // The free end moves away from the ticket.
    const turn = now.turn * (start === (away === 'down') ? 1 : -1);
    style.transform = now.torn < 1 ? `rotate(${turn}deg)` : `translate(${dx * 0.9}px, ${dy * 0.9}px) rotate(${turn}deg)`;
    stub.current!.dataset.torn = now.torn >= 1 ? 'off' : 'partly';
    return now;
  }

  function restore() {
    const button = stub.current;
    if (!button) return;
    button.style.transition = still() ? 'none' : 'transform 0.4s cubic-bezier(0.3, 1.6, 0.5, 1), opacity 0.3s';
    button.style.transform = '';
    button.style.opacity = '';
    delete button.dataset.torn;
  }

  async function tear(dx: number, dy: number, turn: number) {
    if (busy.current) return;
    busy.current = true;
    const button = stub.current!;
    let gone = Promise.resolve();
    if (!still()) {
      const from = button.style.transform || 'none';
      const side = turn < 0 ? -1 : 1;
      const [x, y] = away === 'down' ? [dx + side * 16, dy + 130] : [dx + 70, dy + 60];
      button.dataset.torn = 'off';
      if (from === 'none') button.style.transformOrigin = '0 0';
      button.style.transition = 'none';
      button.animate(
        [
          { transform: from, opacity: 1 },
          ...(from === 'none' ? [{ transform: `rotate(${away === 'down' ? 10 : -10}deg)`, opacity: 1, offset: 0.42, easing: 'ease-in' }] : []),
          { transform: `translate(${x}px, ${y}px) rotate(${side * 17}deg)`, opacity: 0 },
        ],
        { duration: FLIGHT, easing: 'ease-in', fill: 'forwards' },
      );
      gone = new Promise((done) => setTimeout(done, FLIGHT));
    }
    await onTear(gone);
    await gone;
    for (const animation of stub.current?.getAnimations() ?? []) animation.cancel();
    restore();
    busy.current = false;
  }

  // Pulling a stub down must not move the page. A finger that goes up still scrolls it.
  useEffect(() => {
    const button = stub.current!;
    const hold = (event: TouchEvent) => held.current?.pulling && event.cancelable && event.preventDefault();
    button.addEventListener('touchmove', hold, { passive: false });
    return () => button.removeEventListener('touchmove', hold);
  }, []);

  return {
    ref: stub,
    onPointerDown: (event: PointerEvent) => {
      dragged.current = false;
      if (busy.current || held.current || event.button !== 0) return;
      const box = stub.current!.getBoundingClientRect();
      const grip = away === 'down' ? (event.clientX - box.left) / box.width : (event.clientY - box.top) / box.height;
      held.current = { id: event.pointerId, x: event.clientX, y: event.clientY, grip, pulling: false, torn: 0, at: event.timeStamp, far: 0, speed: 0 };
    },
    onPointerMove: (event: PointerEvent) => {
      const hand = held.current;
      if (hand?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
      const { out, along } = turned(dx, dy);
      if (!hand.pulling) {
        // Up is scrolling, and so is straight down beside a ticket that tears to the right.
        if (Math.hypot(dx, dy) < 6 || out < Math.abs(along) * 0.6) return;
        hand.pulling = true;
        dragged.current = true;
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
      show(dx, dy, hand.grip);
    },
    onPointerUp: (event: PointerEvent) => {
      const hand = held.current;
      if (hand?.id !== event.pointerId) return;
      held.current = null;
      if (!hand.pulling) return;
      const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
      const { out, along } = turned(dx, dy);
      const now = pull(out, along, hand.grip);
      if (comesOff(now, hand.speed)) void tear(dx, dy, now.turn);
      else restore();
    },
    onPointerCancel: (event: PointerEvent) => {
      if (held.current?.id !== event.pointerId) return;
      held.current = null;
      restore();
    },
    onClick: (event: MouseEvent) => {
      // The end of a pull is not a tap.
      if (dragged.current && event.detail > 0) return;
      void tear(0, 0, 1);
    },
  };
}
