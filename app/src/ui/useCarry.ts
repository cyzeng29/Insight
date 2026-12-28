import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { placeOf, samePlace, shiftTo, snap, stretchTo, type Place } from '../core/carry.ts';
import { tapHand } from '../platform/device.ts';
import type { Occurrence, Span } from '../core/schedule.ts';

/** How long a finger rests on an event before it lifts. Until then, a finger that moves scrolls the page. */
const HOLD = 250;
/** How long it rests on a day at the top before that day opens. */
const REST = 480;
const SLOP = { touch: 9, mouse: 4 };
/** Near the edges the page scrolls by itself, up to this many pixels a frame. */
const EDGE = { size: 64, speed: 11 };
/** At the top it waits this long, because a finger on its way to another day only passes. */
const PASS = 220;
/** The size of an event over the days at the top. */
const SMALL = 0.62;

export interface Carried {
  one: Occurrence;
  from: Place;
  to: Place;
  how: 'move' | 'size';
  /** Over the days at the top. */
  over: boolean;
}

interface Press {
  id: number;
  one: Occurrence;
  how: Carried['how'];
  touch: boolean;
  /** Where the finger was first, where it is, and where on the event it holds. */
  first: { x: number; y: number };
  now: { x: number; y: number };
  grab: { x: number; y: number };
  timer?: ReturnType<typeof setTimeout>;
  /** The day it rests on, and since when. */
  rest?: { date: string; at: number };
  /** It came down from the days, and has not left the edge yet, where the page would scroll. */
  fromDays?: boolean;
  /** Since when it has been near the top edge. */
  edge?: number;
  live: boolean;
}

interface Options {
  /** The day in sight, its hours, and the week. */
  date: string;
  dates: string[];
  hours: Span;
  timeline: RefObject<HTMLDivElement | null>;
  /** The days at the top, which take an event to another day. */
  days: RefObject<HTMLDivElement | null>;
  /** Opens another day under the finger. */
  onDay: (date: string) => void;
  onDrop: (one: Occurrence, from: Place, to: Place) => void;
}

const still = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Carries an event with a finger or a mouse. `carried` says where it would land, in steps of a quarter of an hour.
 * The event itself follows the finger without React, through `float`.
 */
export function useCarry(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [carried, setCarried] = useState<Carried | null>(null);
  const shown = useRef<Carried | null>(null);
  const press = useRef<Press | null>(null);
  const float = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const at = useRef<{ x: number; y: number; scale: number } | null>(null);
  const dropped = useRef(false);
  /** Saves what was let go of and is still gliding to its place. */
  const landing = useRef<(() => void) | null>(null);

  const show = (next: Carried | null) => {
    const before = shown.current;
    if (before && next && samePlace(before.to, next.to) && before.over === next.over) return;
    shown.current = next;
    setCarried(next);
  };

  function lift() {
    const held = press.current;
    if (!held || held.live) return;
    held.live = true;
    at.current = null;
    const from = placeOf(held.one);
    show({ one: held.one, from, to: from, how: held.how, over: false });
    let before = performance.now();
    const loop = (time: number) => {
      frame.current = requestAnimationFrame(loop);
      step(Math.min(50, Math.max(1, time - before)));
      before = time;
    };
    frame.current = requestAnimationFrame(loop);
  }

  /** Reads where the finger is, and moves what it carries. */
  function step(passed: number) {
    const held = press.current;
    const now = shown.current;
    const { timeline, days, hours, date, dates } = latest.current;
    if (!held || !now || !timeline.current || !days.current) return;
    const lane = timeline.current.getBoundingClientRect();
    const top = days.current.getBoundingClientRect();
    const { x, y } = held.now;
    const minute = lane.height / (hours.end - hours.start);
    const { from } = now;

    if (held.how === 'size') {
      scrollNear(y, top.bottom, lane, passed);
      const end = from.end + snap((y - held.first.y - (lane.top - held.grab.y)) / minute);
      show({ ...now, to: end === from.end ? from : stretchTo(from, end, hours.end) });
      return;
    }

    const over = y < top.bottom && y > top.top - 40;
    let to: Place;
    if (over) {
      const day = Math.floor(((x - top.left) / top.width) * 7);
      to = { ...from, date: dates[Math.max(0, Math.min(6, day))]! };
      held.fromDays = true;
      if (held.rest?.date !== to.date) held.rest = { date: to.date, at: performance.now() };
      else if (to.date !== date && performance.now() - held.rest.at > REST) {
        held.rest.at = Infinity;
        tapHand();
        latest.current.onDay(to.date);
      }
    } else {
      held.rest = undefined;
      if (y > top.bottom + EDGE.size) held.fromDays = false;
      if (!held.fromDays) scrollNear(y, top.bottom, lane, passed);
      const length = from.end - from.start;
      const middle = lane.left + lane.width / 2;
      // A little past the middle, so that it does not flicker there.
      const kind = x > middle + (now.to.kind === 'work' ? 14 : -14) ? 'life' : 'work';
      const start = from.start + snap((lane.top + (from.start - hours.start) * minute - (y - held.grab.y)) / -minute);
      to = { ...shiftTo(from, start, hours.start, Math.max(from.start, hours.end - length)), date, kind };
    }
    show({ ...now, to, over });

    const card = float.current;
    if (!card) return;
    const width = card.offsetWidth;
    const small = over ? SMALL : 1.03;
    const goal = {
      x: over ? x - lane.left - width / 2 : (to.kind === 'life' ? lane.width - width : 0) + Math.max(-8, Math.min(8, (x - held.first.x) * 0.1)),
      y: over ? y - lane.top - 20 : y - held.grab.y - lane.top,
      scale: small,
    };
    const start = at.current ?? { x: from.kind === 'life' ? lane.width - width : 0, y: goal.y, scale: 1 };
    // It keeps up with the finger, and glides to the side.
    const part = (ms: number) => (still.matches ? 1 : 1 - Math.exp(-passed / ms));
    at.current = { x: start.x + (goal.x - start.x) * part(55), y: start.y + (goal.y - start.y) * part(over ? 40 : 14), scale: start.scale + (goal.scale - start.scale) * part(60) };
    place(card);
  }
  const place = (card: HTMLElement) => {
    const { x, y, scale } = at.current!;
    card.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
  };

  function scrollNear(y: number, top: number, lane: DOMRect, passed: number) {
    const dock = document.querySelector('.dock')?.getBoundingClientRect().top ?? innerHeight;
    const up = Math.min(1, (top + EDGE.size - y) / EDGE.size);
    const down = Math.min(1, (y - dock + EDGE.size) / EDGE.size);
    const speed = (EDGE.speed * passed) / 16;
    const held = press.current!;
    held.edge = up > 0 ? (held.edge ?? performance.now()) : undefined;
    if (up > 0) {
      if (lane.top < top + 12 && performance.now() - held.edge! > PASS) window.scrollTo(0, window.scrollY - up * speed);
    } else if (down > 0 && lane.bottom > dock - 12) window.scrollTo(0, window.scrollY + down * speed);
  }

  /** Lets go. It glides to its place first, and then it is saved. */
  function drop(kept: boolean) {
    const held = press.current;
    const now = shown.current;
    clearTimeout(held?.timer);
    cancelAnimationFrame(frame.current);
    press.current = null;
    if (!held?.live || !now) return;
    dropped.current = true;
    setTimeout(() => (dropped.current = false), 400);
    const to = kept ? now.to : now.from;
    const card = float.current;
    const { timeline, hours, date } = latest.current;
    const end = () => {
      if (landing.current !== end) return;
      landing.current = null;
      show(null);
      // Taken back: the day it came from comes back too.
      if (to === now.from && latest.current.date !== to.date) latest.current.onDay(to.date);
      if (!samePlace(to, now.from)) latest.current.onDrop(now.one, now.from, to);
    };
    landing.current = end;
    if (!card || !timeline.current || !at.current || still.matches) return end();
    const lane = timeline.current.getBoundingClientRect();
    if (to.date !== date) at.current = { ...at.current, scale: 0.2 };
    else {
      const minute = lane.height / (hours.end - hours.start);
      at.current = { x: to.kind === 'life' ? lane.width - card.offsetWidth : 0, y: (to.start - hours.start) * minute, scale: 1 };
    }
    const before = card.style.transform;
    place(card);
    const glide = card.animate([{ transform: before }, { transform: card.style.transform, ...(to.date !== date ? { opacity: 0 } : {}) }], {
      duration: 240, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)', fill: 'forwards',
    });
    glide.onfinish = end;
    glide.oncancel = end;
  }

  function onPointerDown(event: ReactPointerEvent, one: Occurrence, how: Carried['how']) {
    if (press.current || shown.current || event.button !== 0) return;
    event.stopPropagation();
    const card = (event.currentTarget as HTMLElement).closest('[data-event]')!.getBoundingClientRect();
    const lane = latest.current.timeline.current!.getBoundingClientRect();
    const touch = event.pointerType === 'touch';
    const finger = { x: event.clientX, y: event.clientY };
    press.current = {
      id: event.pointerId, one, how, touch, first: finger, now: finger, live: false,
      // For the length it is where the page was, which can scroll in between.
      grab: how === 'size' ? { x: 0, y: lane.top } : { x: finger.x - card.left, y: finger.y - card.top },
      timer: touch && how === 'move' ? setTimeout(lift, HOLD) : undefined,
    };
  }

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const held = press.current;
      if (held?.id !== event.pointerId) return;
      held.now = { x: event.clientX, y: event.clientY };
      if (held.live) return;
      const far = Math.hypot(held.now.x - held.first.x, held.now.y - held.first.y);
      if (held.touch && held.how === 'move') far > SLOP.touch && drop(false);
      else if (far > SLOP.mouse) lift();
    };
    const onUp = (event: PointerEvent) => press.current?.id === event.pointerId && drop(event.type === 'pointerup');
    /** An iPhone scrolls unless this listener was there from the start and says no. */
    const onTouch = (event: TouchEvent) => (press.current?.live || press.current?.how === 'size') && event.cancelable && event.preventDefault();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && press.current?.live && drop(false);
    // The click that ends a drag opens nothing.
    const onClick = (event: MouseEvent) => {
      if (!dropped.current) return;
      dropped.current = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const onDown = () => (dropped.current = false);
    const onMenu = (event: Event) => press.current?.touch && event.preventDefault();
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchmove', onTouch, { passive: false });
    window.addEventListener('click', onClick, true);
    window.addEventListener('contextmenu', onMenu);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchmove', onTouch);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('contextmenu', onMenu);
      clearTimeout(press.current?.timer);
      cancelAnimationFrame(frame.current);
      // Another tab was chosen before it had landed.
      landing.current?.();
      press.current = null;
      shown.current = null;
      setCarried(null);
    };
  }, []);

  return { carried, float, onPointerDown, isCarrying: () => !!shown.current };
}
