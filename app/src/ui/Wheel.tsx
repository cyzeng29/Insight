import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useApp, useLoad, useNav, useOnReturn } from '../app.ts';
import { addDays, formatDate, toDate } from '../core/dates.ts';
import { DAY, dayPlan, type DayPlan } from '../core/schedule.ts';
import { formatTime } from '../core/words.ts';
import {
  blocksOf, clamp, clockOf, dayOf, ease, glideAt, inDay, letGo, mix, momentAt, onRing, periodAt, PERIOD_ZOOM, PERIODS, pinchZoom, polar,
  restingZoom, ringAt, smooth, speedOf, timeAt, turnTime, MINUTES_PER_RADIAN, wrap, type Block, type Glide, type View,
} from '../core/wheel.ts';
import { DayDial, freeLine, VIEW } from './DayDial.tsx';
import { outsideNames, paint, readColors, type Colors, type Fades, type Scene } from './wheelPaint.ts';

/** Days before and after the one in sight that are loaded. */
const AROUND = 3;
/** How far a finger may move and still tap. */
const SLOP = 4;
const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Finger {
  x: number;
  y: number;
}
type Motion =
  | { kind: 'glide'; glide: Glide; began: number }
  | { kind: 'turn'; from: View; to: View; ms: number; began: number; home: boolean };

/** Everything that changes while the wheel moves. React only hears about it when buttons change. */
interface State extends View {
  /** From 0, the untouched dial, to 1. */
  live: number;
  awake: boolean;
  motion?: Motion;
  fingers: Map<number, Finger>;
  drag?: { id: number; angle: number; from: Finger; moved: boolean; began: number; samples: { at: number; time: number }[] };
  pinch?: { distance: number; zoom: number; time: number; aim: number };
  /** The last tap on the ring, to notice a second one. */
  tap?: { at: number; x: number; y: number; time: number; zoom: number };
  /** The last press was on the ring, which answers to it by itself. */
  pressedRing: boolean;
  frame: number;
  last: number;
  colors?: Colors;
  fades: Fades;
}

/** What the buttons need to know. */
interface Shown {
  awake: boolean;
  /** The wheel shows part of the day, or is on its way there. */
  close: boolean;
  /** The words stand above the arc already. */
  above: boolean;
  away: boolean;
  action?: { kind: 'add' } | { kind: 'open'; eventId: string; date: string; title: string };
  period: string;
  day: number;
}
const RESTING: Shown = { awake: false, close: false, above: false, away: false, period: '', day: 0 };

interface Props {
  date: string;
  plan: DayPlan;
  /** Minutes after midnight. */
  now: number;
}

/**
 * The day dial that turns. Untouched, it is the plain DayDial. A finger on the ring wakes it: it can be
 * dragged, thrown, pinched and tapped, and goes on into other days.
 */
export function Wheel({ date, plan, now }: Props) {
  const { agenda } = useApp();
  const nav = useNav();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const center = useRef<HTMLDivElement>(null);
  const [dayText, timeText, halfText, lineText] = [
    useRef<HTMLParagraphElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLParagraphElement>(null),
  ];
  const [anchor, setAnchor] = useState(0);
  const [shown, setShown] = useState<Shown>(RESTING);
  /** Where the wheel stands still, for VoiceOver. */
  const [stop, setStop] = useState<number>();

  const [all, reload] = useLoad(() => agenda.between(addDays(date, anchor - AROUND), addDays(date, anchor + AROUND)), [date, anchor, plan]);
  useOnReturn(reload);
  const content = useMemo(() => {
    const planned = all ?? [...plan.blocks, ...plan.allDay];
    const free = Array.from({ length: 2 * AROUND + 1 }, (_, i) => anchor - AROUND + i)
      .filter((day) => day >= 0)
      .flatMap((day) => {
        const span = freeLine(dayPlan(planned, addDays(date, day)), day === 0 ? now : 0);
        return span ? [{ start: span.start + day * DAY, end: span.end + day * DAY }] : [];
      });
    return { blocks: blocksOf(planned, (one) => daysBetween(date, one)), free };
  }, [all, plan, date, anchor, now]);

  const latest = useRef({ date, now, ...content });
  latest.current = { date, now, ...content };
  const state = useRef<State>({
    time: now, zoom: 0, home: now, live: 0, awake: false, fingers: new Map(), pressedRing: false, frame: 0, last: 0, fades: new Map(),
  });

  /* Drawing */

  const scene = (): Scene => {
    const { time, zoom, home, live } = state.current;
    const { blocks, free } = latest.current;
    const moment = momentAt(blocks, time, latest.current.now);
    const accent = isNow() ? 'text' : moment.block ? (moment.block.event.kind === 'phone' ? 'text' : moment.block.event.kind) : moment.open ? 'life' : 'muted';
    return {
      view: { time, zoom, home }, now: latest.current.now, live, blocks, free, accent,
      words: { clock: clockOf(time), line: moment.text },
      dayName: (day) => formatDate(addDays(latest.current.date, day), { weekday: 'short' }),
    };
  };
  const isNow = () => Math.abs(state.current.time - latest.current.now) < 0.5;

  function draw(elapsed: number): boolean {
    const [face, wheel] = [canvas.current, root.current];
    const s = state.current;
    if (!face || !wheel || !s.awake) return false;
    const { clientWidth: width, clientHeight: height } = face;
    if (!width) return false;
    const sharp = Math.min(devicePixelRatio, 3);
    if (face.width !== Math.round(width * sharp) || face.height !== Math.round(height * sharp)) {
      face.width = Math.round(width * sharp);
      face.height = Math.round(height * sharp);
    }
    const unit = wheel.clientWidth / VIEW.width;
    const pen = face.getContext('2d')!;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, face.width, face.height);
    pen.setTransform(unit * sharp, 0, 0, unit * sharp, face.width / 2, face.height / 2);
    const now = scene();
    const moving = paint(pen, now, (s.colors ??= readColors(wheel)), s.fades, elapsed);
    write(now, unit);
    return moving;
  }

  /** The words in the middle, or above the arc close up. */
  function write({ view: { time, zoom }, live, blocks, accent }: Scene, unit: number) {
    const { now, date } = latest.current;
    const [clock, half] = formatTime(inDay(Math.round(time))).split(' ') as [string, string];
    const set = (element: HTMLElement | null, text: string) => element && element.textContent !== text && (element.textContent = text);
    set(timeText.current, clock);
    set(halfText.current, half);
    set(lineText.current, momentAt(blocks, time, now).text);
    const group = center.current!;
    const above = zoom > 0.36;
    set(dayText.current, isNow() ? 'Now' : dayLabel(date, dayOf(Math.round(time)), !above));
    group.dataset.tone = accent;
    group.dataset.place = above ? 'above' : 'middle';
    group.style.opacity = String(above ? smooth(zoom, 0.4, 0.55) : 1 - smooth(zoom, 0.12, 0.32));
    group.style.transform = `translateY(${(above ? -96 : -9 * live) * unit}px)`;
  }

  /* Moving */

  function frame() {
    const s = state.current;
    s.frame = 0;
    const at = performance.now();
    const elapsed = clamp(at - s.last, 1, 50);
    s.last = at;
    if (s.motion) move(s.motion, at);
    const leaving = s.motion?.kind === 'turn' && s.motion.home && at - s.motion.began > s.motion.ms - 200;
    const goal = leaving || (!s.motion && atHome() && !s.drag && !s.pinch) ? 0 : 1;
    s.live = clamp(s.live + (goal ? 1 : -1) * (elapsed / 180), 0, 1);
    const fading = draw(elapsed);
    tell();
    if (!s.motion && s.live === 0 && goal === 0) return sleep();
    if (s.motion || fading || s.live !== goal) request();
  }
  function request() {
    if (state.current.frame || document.hidden) return;
    state.current.frame = requestAnimationFrame(frame);
  }
  const atHome = () => state.current.zoom === 0 && state.current.time === latest.current.now;

  function move(motion: Motion, at: number) {
    const s = state.current;
    if (motion.kind === 'glide') {
      const { time, done } = glideAt(motion.glide, at - motion.began);
      s.time = time;
      if (done) stand();
      return;
    }
    const part = motion.ms ? clamp((at - motion.began) / motion.ms, 0, 1) : 1;
    const eased = ease(part);
    s.time = mix(motion.from.time, motion.to.time, eased);
    s.zoom = mix(motion.from.zoom, motion.to.zoom, eased);
    s.home = mix(motion.from.home, motion.to.home, eased);
    if (part === 1) stand();
  }
  function stand() {
    state.current.motion = undefined;
    setStop(state.current.time);
  }

  /** Leaves the untouched dial. */
  function wake() {
    const s = state.current;
    s.motion = undefined;
    if (!s.awake) {
      const { now } = latest.current;
      Object.assign(s, { awake: true, time: now, home: now, zoom: 0, live: 0, colors: undefined, last: performance.now() });
      s.fades.clear();
      draw(0);
      root.current!.dataset.awake = '';
    }
    request();
  }
  function sleep() {
    const s = state.current;
    s.awake = false;
    delete root.current?.dataset.awake;
    setStop(undefined);
    tell();
  }

  function turnTo(to: Partial<View>, { home = false, ms }: { home?: boolean; ms?: number } = {}) {
    wake();
    const s = state.current;
    const from = { time: s.time, zoom: s.zoom, home: s.home };
    const goal = { ...from, ...to };
    const time = calm() ? 0 : (ms ?? turnTime(goal.time - from.time, goal.zoom - from.zoom));
    s.last = performance.now();
    s.motion = { kind: 'turn', from, to: goal, ms: time, began: performance.now(), home };
    request();
  }
  const goHome = () => state.current.awake && turnTo({ time: latest.current.now, zoom: 0, home: latest.current.now }, { home: true });
  /** Where the wheel is going, so that quick presses add up. */
  function heading(): View {
    const { motion, time, zoom, home } = state.current;
    return motion?.kind === 'turn' ? motion.to : motion ? { time: motion.glide.to, zoom, home } : { time, zoom, home };
  }
  function nudge(steps: number) {
    const time = heading().time;
    // From 9:41, one step on is 9:45.
    const next = steps > 0 ? Math.floor(time / 15 + 1e-6) + steps : Math.ceil(time / 15 - 1e-6) + steps;
    turnTo({ time: next * 15, zoom: heading().zoom }, { ms: 200 });
  }
  function zoomBy(direction: 1 | -1, time = heading().time) {
    const { zoom } = heading();
    turnTo({ time, zoom: direction > 0 ? (zoom < PERIOD_ZOOM ? PERIOD_ZOOM : 1) : zoom > PERIOD_ZOOM ? PERIOD_ZOOM : 0 });
  }
  function showPeriod(name: string) {
    const { at } = PERIODS.find((one) => one.name === name)!;
    const { time, zoom } = heading();
    // In the small hours, the night that is going on is meant.
    const day = dayOf(time) - (name === 'Night' && inDay(time) < 5 * 60 ? 1 : 0);
    turnTo({ time: day * DAY + at, zoom: Math.max(zoom, PERIOD_ZOOM) });
  }
  function showBlock({ start, end }: Block) {
    const middle = Math.round((start + end) / 10) * 5;
    turnTo({ time: middle, zoom: end - start > 150 ? PERIOD_ZOOM : 1 });
  }

  /** Tells React what the buttons should offer, only when that changes. */
  const told = useRef(JSON.stringify(RESTING));
  function tell() {
    const s = state.current;
    let next = RESTING;
    if (s.awake) {
      const { blocks, now } = latest.current;
      const { block, open } = momentAt(blocks, s.time, now);
      const { zoom } = heading();
      const above = s.zoom >= 0.5;
      const day = dayOf(Math.round(s.time));
      const event = block && block.event.kind !== 'phone' ? block.event : undefined;
      next = {
        awake: true,
        close: zoom >= 0.5,
        above,
        // Halfway through a zoom there is no good place for the button.
        away: (above || s.zoom < 0.12) && !isNow() && !(s.motion?.kind === 'turn' && s.motion.home),
        action: !above ? undefined : event ? { kind: 'open', eventId: event.eventId, date: event.date, title: event.title } : open ? { kind: 'add' } : undefined,
        period: zoom >= 0.5 ? periodAt(s.time) : '',
        day,
      };
      if (Math.abs(day - anchor) >= AROUND - 1) setAnchor(day);
    }
    const text = JSON.stringify(next);
    if (text === told.current) return;
    told.current = text;
    setShown(next);
  }

  /* Fingers */

  /** A place on the screen, in the units of the dial. */
  function place({ clientX, clientY }: { clientX: number; clientY: number }): Finger {
    const box = canvas.current!.getBoundingClientRect();
    const unit = root.current!.clientWidth / VIEW.width;
    return { x: (clientX - box.left - box.width / 2) / unit, y: (clientY - box.top - box.height / 2) / unit };
  }
  const angleOf = ({ x, y }: Finger) => polar(ringAt(state.current.zoom), x, y).angle;
  const timeUnder = (finger: Finger) => {
    const s = state.current;
    const { now } = latest.current;
    return timeAt(s.awake ? s : { time: now, home: now, zoom: 0 }, now, angleOf(finger));
  };
  const hitsRing = ({ x, y }: Finger) => onRing(state.current.zoom, x, y);

  function onPointerDown(event: PointerEvent) {
    const s = state.current;
    const finger = place(event);
    s.pressedRing = false;
    if ((event.target as Element).closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (event.isPrimary) s.fingers.clear();
    s.fingers.set(event.pointerId, finger);
    if (s.fingers.size === 2) return startPinch();
    if (s.fingers.size > 2 || !hitsRing(finger)) return;
    s.pressedRing = true;
    root.current!.setPointerCapture(event.pointerId);
    // A finger stops a wheel that turns, like a hand on a real one.
    const moving = !!s.motion && s.motion.kind === 'glide';
    if (moving) s.motion = undefined;
    s.drag = { id: event.pointerId, angle: angleOf(finger), from: finger, moved: moving, began: performance.now(), samples: [] };
  }

  function startPinch() {
    const s = state.current;
    const [a, b] = [...s.fingers.values()] as [Finger, Finger];
    s.drag = undefined;
    s.pressedRing = true;
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const time = s.awake ? s.time : latest.current.now;
    // On the whole day, the fingers point at the time they want to see. Around the middle of the dial they point at none.
    const points = s.zoom < 0.3 && polar(ringAt(s.zoom), middle.x, middle.y).distance > 55;
    const aim = points ? Math.round(timeUnder(middle) / 5) * 5 : time;
    wake();
    s.pinch = { distance: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), zoom: s.zoom, time, aim };
  }

  function onPointerMove(event: PointerEvent) {
    const s = state.current;
    if (!s.fingers.has(event.pointerId)) return;
    const finger = place(event);
    s.fingers.set(event.pointerId, finger);
    if (s.pinch) {
      const [a, b] = [...s.fingers.values()] as [Finger, Finger];
      const { distance, zoom, time, aim } = s.pinch;
      s.zoom = pinchZoom(zoom, Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) / distance);
      s.time = mix(time, aim, smooth(s.zoom, zoom, zoom + 0.5));
      return request();
    }
    const { drag } = s;
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      if (Math.hypot(finger.x - drag.from.x, finger.y - drag.from.y) < SLOP) return;
      // The first little bit counts too, so that the ring stays right under the finger.
      drag.moved = true;
      wake();
    }
    const angle = angleOf(finger);
    // Close to the middle, a small move would be a large turn.
    const grip = Math.min(1, polar(ringAt(s.zoom), finger.x, finger.y).distance / 50);
    s.time -= wrap(angle - drag.angle) * MINUTES_PER_RADIAN * grip;
    drag.angle = angle;
    const at = performance.now();
    drag.samples = [...drag.samples.slice(-7), { at, time: s.time }];
    request();
  }

  function onPointerUp(event: PointerEvent) {
    const s = state.current;
    if (!s.fingers.delete(event.pointerId)) return;
    const lost = event.type === 'pointercancel';
    if (s.pinch) {
      if (s.fingers.size >= 2) return;
      const closing = s.pinch.zoom > s.zoom;
      s.pinch = undefined;
      const zoom = closing && s.zoom < PERIOD_ZOOM - 0.1 ? 0 : restingZoom(s.zoom);
      turnTo({ zoom, time: Math.abs(s.time - latest.current.now) < 5 ? latest.current.now : Math.round(s.time / 5) * 5 }, { ms: 260 });
      // The finger that is left does not turn the wheel. It would start with a jump.
      return;
    }
    const { drag } = s;
    if (drag?.id !== event.pointerId) return;
    s.drag = undefined;
    const at = performance.now();
    if (drag.moved) return release(lost ? 0 : speedOf(drag.samples, at));
    if (!lost && at - drag.began < 500) tapRing(drag.from, at);
  }
  function release(speed: number) {
    const s = state.current;
    const glide = letGo(s.time, calm() ? 0 : speed, s.zoom, latest.current.now);
    if (calm()) return turnTo({ time: glide.to });
    s.motion = { kind: 'glide', glide, began: performance.now() };
    request();
  }

  function tapRing(finger: Finger, at: number) {
    const s = state.current;
    const before = s.tap;
    if (before && at - before.at < 350 && Math.hypot(before.x - finger.x, before.y - finger.y) < 30) {
      s.tap = undefined;
      // The first tap may already have started a turn, so the second one counts for the same time.
      if (before.zoom < 0.3) turnTo({ time: before.time, zoom: 1 });
      else turnTo({ zoom: 0, time: before.time });
      return;
    }
    const exact = timeUnder(finger);
    const time = Math.round(exact / 15) * 15;
    s.tap = { at, ...finger, time, zoom: s.zoom };
    const block = latest.current.blocks.findLast(({ start, end }) => start <= exact && exact < end);
    if (!block) return turnTo({ time });
    if (s.zoom > 0.3 && block.event.kind !== 'phone') return open(block.event);
    showBlock(block);
  }

  /** Taps beside the ring: on a name, or on the middle to go back. */
  function onClick(event: MouseEvent) {
    const s = state.current;
    if (s.pressedRing || (event.target as Element).closest('button')) return;
    if (s.zoom > 0.1) return;
    const { x, y } = place(event);
    const now = latest.current.now;
    const names = outsideNames(s.awake ? scene() : { ...scene(), view: { time: now, home: now, zoom: 0 }, live: 0 });
    const name = names.find((one) => x > one.left - 6 && x < one.left + one.width + 6 && Math.abs(y - one.y) < 14);
    const block = name && latest.current.blocks.find(({ key }) => key === name.key);
    if (block) showBlock(block);
    else if (name) {
      const span = latest.current.free.find(({ start }) => name.key === `free ${dayOf(start)}`)!;
      turnTo({ time: Math.round((span.start + span.end) / 30) * 15, zoom: PERIOD_ZOOM });
    } else if (Math.hypot(x, y) < ringAt(0).inner) goHome();
  }

  const open = ({ eventId, date }: { eventId: string; date: string }) => nav.open({ name: 'event', eventId, date });
  function act() {
    const { action } = shown;
    if (action?.kind === 'open') return open(action);
    const time = Math.round(heading().time / 5) * 5;
    const at = inDay(time);
    const startTime = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
    nav.open({ name: 'new-event', date: addDays(date, dayOf(time)), startTime });
  }

  function onKeyDown(event: KeyboardEvent) {
    const steps = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 }[event.key];
    if (steps) nudge(steps);
    else if (event.key === '+' || event.key === '=') zoomBy(1);
    else if (event.key === '-') zoomBy(-1);
    else if (event.key === 'Escape' || event.key === 'Home') goHome();
    else return;
    event.preventDefault();
  }

  useEffect(() => {
    const wheel = root.current!;
    const s = state.current;
    // A touch on the ring turns it, and a touch anywhere else scrolls the page. Only this event can still decide that.
    const keep = (event: TouchEvent) => {
      if ((event.target as Element).closest('button')) return;
      if (event.touches.length > 1 || hitsRing(place(event.touches[0]!))) event.preventDefault();
    };
    const size = new ResizeObserver(() => draw(0));
    /** Nothing moves while it cannot be seen. What was on its way has arrived when the user comes back. */
    const hide = () => {
      cancelAnimationFrame(s.frame);
      Object.assign(s, { frame: 0, drag: undefined, pinch: undefined });
      s.fingers.clear();
      if (!s.awake) return;
      Object.assign(s, heading());
      if (!s.motion) s.time = Math.abs(s.time - latest.current.now) < 5 ? latest.current.now : Math.round(s.time / 5) * 5;
      s.zoom = restingZoom(s.zoom);
      stand();
    };
    const onVisible = () => (document.hidden ? hide() : s.awake && request());
    wheel.addEventListener('touchstart', keep, { passive: false });
    document.addEventListener('visibilitychange', onVisible);
    size.observe(wheel);
    if (s.awake) {
      s.colors = undefined;
      request();
    }
    return () => {
      hide();
      size.disconnect();
      wheel.removeEventListener('touchstart', keep);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  // What was loaded, and the clock, change the picture too.
  const today = useRef(date);
  useLayoutEffect(() => {
    const passed = daysBetween(today.current, date);
    today.current = date;
    const s = state.current;
    if (!s.awake) return;
    if (passed) {
      s.time -= passed * DAY;
      s.motion = undefined;
      setAnchor(dayOf(s.time));
      setStop(s.time);
    }
    request();
  }, [date, now, content]);

  const spoken = stop ?? now;
  const said = momentAt(content.blocks, spoken, now);
  const which = spoken === now ? 'Now' : dayLabel(date, dayOf(spoken));
  const { awake, close, above, away, action, period } = shown;
  return (
    <>
      <div
        ref={root}
        className="wheel"
        data-above={above || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
      >
        <DayDial plan={plan} now={now} />
        <canvas ref={canvas} aria-hidden="true" />
        {/* VoiceOver and the keyboard turn the wheel with this. Any change is one step, in that direction. */}
        <input
          type="range"
          className="wheel-slider"
          aria-label="Turn the day"
          aria-valuetext={`${which}, ${formatTime(inDay(spoken))}. ${said.text}.`}
          min={-10}
          max={10}
          value={0}
          onChange={(event) => nudge(Math.sign(Number(event.target.value)))}
          onKeyDown={onKeyDown}
        />
        <div ref={center} className="wheel-center" aria-hidden="true">
          <p ref={dayText} className="wheel-day" />
          <p className="dial-now">
            <span ref={timeText} />
            <span ref={halfText} className="wheel-half" />
          </p>
          <p ref={lineText} className="dial-next" />
        </div>
        {away && (
          <button className="wheel-back" onClick={goHome}>
            <span>Back to now</span>
          </button>
        )}
        {action && (
          <button className={`button wheel-act ${action.kind === 'open' ? 'quiet' : ''}`} onClick={act}>
            {action.kind === 'open' ? `Open ${action.title}` : 'Add something here'}
          </button>
        )}
      </div>
      <div className="wheel-periods" role="group" aria-label="Look closer">
        {PERIODS.map(({ name }) => (
          <button key={name} aria-pressed={period === name} onClick={() => showPeriod(name)}>
            {name}
          </button>
        ))}
        <button className="wheel-zoom" aria-label={close ? 'Show the whole day' : 'Zoom in'} onClick={() => (close ? turnTo({ zoom: 0, time: heading().time }) : zoomBy(1))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d={close ? 'M15.4 15.4L20 20M7.8 10.5h5.4' : 'M15.4 15.4L20 20M7.8 10.5h5.4M10.5 7.8v5.4'} />
          </svg>
        </button>
      </div>
      <p className="hidden" role="status">
        {awake && stop !== undefined ? `${which}, ${clockOf(stop)}` : ''}
      </p>
    </>
  );
}

/** "Tomorrow · Dec 28", or "Wed · Dec 30". Inside the ring there is only room for the short one. */
function dayLabel(today: string, day: number, short = false): string {
  if (day === 0) return 'Today';
  const date = addDays(today, day);
  const name = (!short && { '-1': 'Yesterday', 1: 'Tomorrow' }[day]) || formatDate(date, { weekday: 'short' });
  return `${name} · ${formatDate(date, { month: 'short', day: 'numeric' })}`;
}
