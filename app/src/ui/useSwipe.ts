import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

/** A finger that moves this far to the side turns the page. Up or down first, and it only scrolls. */
const SLOP = 10;
const FAR = 64;
/** Pixels in a millisecond. A quick flick can be shorter. */
const QUICK = 0.4;
const still = matchMedia('(prefers-reduced-motion: reduce)');

interface Swipe {
  id: number;
  x: number;
  y: number;
  /** From where it began to move along. */
  from: number;
  far: number;
  at: number;
  speed: number;
  live: boolean;
}

/** Turns a page of `layer` with a finger. `onTurn` gets 1 for the next one and -1 for the one before. */
export function useSwipe(layer: RefObject<HTMLElement | null>, isBusy: () => boolean, onTurn: (by: 1 | -1) => void) {
  const latest = useRef({ isBusy, onTurn });
  latest.current = { isBusy, onTurn };
  const hand = useRef<Swipe | null>(null);
  const turned = useRef(false);
  const leaving = useRef(false);

  function clear() {
    const page = layer.current;
    if (!page) return;
    for (const animation of page.getAnimations()) animation.cancel();
    page.style.transform = page.style.opacity = '';
  }

  /** The new page comes in from its side. */
  function enter(by: 1 | -1) {
    clear();
    leaving.current = false;
    if (still.matches) return;
    layer.current?.animate([{ transform: `translateX(${by * 3.5}rem)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
      duration: 300, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)',
    });
  }

  function end(kept: boolean) {
    const one = hand.current;
    hand.current = null;
    const page = layer.current;
    if (!one?.live || !page) return;
    turned.current = true;
    setTimeout(() => (turned.current = false), 350);
    const by = one.far < 0 ? 1 : -1;
    const now = { transform: page.style.transform || 'none', opacity: page.style.opacity || '1' };
    const goes = kept && (Math.abs(one.far) > FAR || one.speed * -by > QUICK);
    if (!goes || still.matches) {
      clear();
      if (!still.matches) page.animate([now, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' });
      if (goes) latest.current.onTurn(by);
      return;
    }
    leaving.current = true;
    page.animate([now, { transform: `translateX(${one.far - by * 48}px)`, opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
    setTimeout(() => leaving.current && latest.current.onTurn(by), 120);
  }

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - one.x, event.clientY - one.y];
      if (!one.live) {
        if (latest.current.isBusy() || Math.abs(dy) > SLOP) return void (hand.current = null);
        if (Math.abs(dx) < SLOP) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.5) return void (hand.current = null);
        one.live = true;
        one.from = event.clientX;
      }
      const far = event.clientX - one.from;
      const passed = Math.max(1, event.timeStamp - one.at);
      one.speed = one.speed * 0.5 + ((far - one.far) / passed) * 0.5;
      [one.far, one.at] = [far, event.timeStamp];
      const page = layer.current;
      if (!page || still.matches) return;
      page.style.transform = `translateX(${far.toFixed(1)}px)`;
      page.style.opacity = String(Math.max(0.25, 1 - Math.abs(far) / 320).toFixed(3));
    };
    const onUp = (event: PointerEvent) => hand.current?.id === event.pointerId && end(event.type === 'pointerup');
    // The end of a swipe is not a tap on what is below.
    const onClick = (event: MouseEvent) => {
      if (!turned.current) return;
      turned.current = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const onDown = () => (turned.current = false);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('click', onClick, true);
      hand.current = null;
      leaving.current = false;
      clear();
    };
  }, []);

  function onPointerDown(event: ReactPointerEvent) {
    // A mouse has the days at the top. The lower edge of an event is for its length.
    if (event.pointerType === 'mouse' || leaving.current || (event.target as Element).closest('.event-grip')) return;
    // A second finger ends it.
    if (hand.current) return end(false);
    hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: 0, far: 0, at: event.timeStamp, speed: 0, live: false };
  }
  return { onPointerDown, enter };
}
