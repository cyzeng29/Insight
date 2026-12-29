import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { addDays, daysBetween, formatDate } from '../core/dates.ts';
import type { Measure, Rating } from '../core/ratings.ts';
import {
  cellUnder, grooveUnder, grown, levelOf, mondayOf, opened, RECORD, recordTotals, SEASON, SEASON_ZOOM, seasonEdges, seasonOf, spokeOf, WEEK, WEEK_ZOOM,
  weekOf, type DayMemory, type Level,
} from '../core/record.ts';
import { DAY, dayPlan, weekdayOf, type DayPlan } from '../core/schedule.ts';
import { formatSpan, formatTime, shortSpan, splitLine } from '../core/words.ts';
import { WEEKDAYS } from '../../../shared/contracts.ts';
import {
  blocksOf, clamp, clockOf, dayOf, ease, glideAt, inDay, leapOf, letGo, letGoDays, mix, momentAt, onRing, periodAt, PERIOD_ZOOM, PERIODS, pinchZoom, polar,
  restingZoom, ringAt, smooth, speedOf, timeAt, turnAt, turnTime, MINUTES_PER_RADIAN, wrap, type Block, type Glide, type View,
} from '../core/wheel.ts';
import { DayDial, freeLine, VIEW } from './DayDial.tsx';
import { ringPainter, type RingPainter } from './ringGl.ts';
import { bodyOf, materialOf, type Material } from './wheelBody.ts';
import { outsideNames, paint, readColors, type Colors, type Fades, type Scene } from './wheelPaint.ts';
import { freshSoft, seasonTurn, type Season, type Soft } from './wheelRecord.ts';

/** Days before and after the one in sight that are loaded. */
const AROUND = 10;
/** How far a finger may move and still tap. */
const SLOP = 4;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Finger {
  x: number;
  y: number;
}
type Motion =
  | { kind: 'glide'; glide: Glide; began: number }
  | { kind: 'turn'; from: View; to: View; ms: number; began: number; home: boolean; leap: number; leapAt: number };

/** Everything that changes while the wheel moves. React only hears about it when buttons change. */
interface State extends View {
  /** From 0, the untouched dial, to 1. */
  live: number;
  awake: boolean;
  /** It stands on the present, or is on its way there, and stays with it as the minutes pass. */
  follows: boolean;
  motion?: Motion;
  fingers: Map<number, Finger>;
  drag?: { id: number; angle: number; from: Finger; moved: boolean; began: number; samples: { at: number; time: number }[] };
  pinch?: { distance: number; zoom: number; time: number; aim: number; lowest: number; highest: number };
  /** The last tap on the ring, to notice a second one. */
  tap?: { at: number; x: number; y: number; time: number; zoom: number };
  /** The last press was on the ring, which answers to it by itself. */
  pressedRing: boolean;
  frame: number;
  last: number;
  colors?: Colors;
  material?: Material;
  /** Where the light is, and where it goes: it follows the pointer a little. */
  light: Finger;
  aim: Finger;
  /** Pieces that are coming down onto the ring. */
  landing: Map<string, number>;
  fades: Fades;
  soft: Soft;
  /** How much lower the time stands on the untouched dial. */
  lower: number;
}

function fitTo(face: HTMLCanvasElement, width: number, height: number, sharp: number): void {
  const [wide, high] = [Math.round(width * sharp), Math.round(height * sharp)];
  if (face.width !== wide || face.height !== high) [face.width, face.height] = [wide, high];
}

/** What the buttons need to know. */
interface Shown {
  awake: boolean;
  /** What the wheel shows, or is on its way to. */
  level: Level;
  /** The words stand above the arc already. */
  above: boolean;
  away: boolean;
  action?: { kind: 'add' } | { kind: 'open'; eventId: string; date: string; title: string } | { kind: 'read'; entryId: string };
  period: string;
  day: number;
}
const RESTING: Shown = { awake: false, level: 'day', above: false, away: false, period: '', day: 0 };

interface Props {
  date: string;
  plan: DayPlan;
  /** Minutes after midnight. */
  now: number;
  /** What was written and rated. Without it, the wheel only knows what is planned. */
  memory?: Memory;
  /** The rating that the season shows. */
  measure?: Measure;
  onVisit?: (visit: Visit) => void;
  /** Goes up when the user leaves Today for another tab. The next time, the wheel stands on now again. */
  turns?: number;
}
export interface Memory {
  days: Map<string, DayMemory>;
  ratings: Rating[];
  measures: Measure[];
}
/** Where the wheel is: how many days after today, and how much it shows. */
export interface Visit {
  day: number;
  level: Level;
  /** It is being turned, or was left somewhere else than now. */
  awake: boolean;
}

const LEVELS: Level[] = ['hours', 'day', 'week', 'season'];
const LEVEL_NAMES: Record<Level, string> = { hours: 'Hours', day: 'Day', week: 'Week', season: 'Season' };
const LEVEL_ZOOMS: Record<Level, number> = { hours: PERIOD_ZOOM, day: 0, week: WEEK_ZOOM, season: SEASON_ZOOM };

/**
 * The day dial that turns. Untouched, it is the plain DayDial. A finger on the ring wakes it: it can be
 * dragged, thrown, pinched and tapped, and goes on into other days. Farther out it is a record of seven days,
 * and then a season.
 */
export function Wheel({ date, plan, now, memory, measure, onVisit, turns = 0 }: Props) {
  const { agenda } = useApp();
  const nav = useNav();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  /** The solid ring lies on a canvas of its own, below the words. Null where the browser cannot draw it. */
  const body = useRef<HTMLCanvasElement>(null);
  const painter = useRef<RingPainter | null>(undefined);
  const center = useRef<HTMLDivElement>(null);
  const dayText = useRef<HTMLParagraphElement>(null);
  const [timeText, halfText, whatText, whenText] = [
    useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null),
  ];
  const weekday = WEEKDAYS.indexOf(weekdayOf(date));
  /** The day around which is loaded. A long motion runs through many days without a new render, so it reads the ref. */
  const [anchor, setAnchor] = useState(0);
  const anchored = useRef(0);
  const loadAround = (day: number) => setAnchor((anchored.current = day));
  const [shown, setShown] = useState<Shown>(RESTING);
  /** Where the wheel stands still, for VoiceOver. */
  const [stop, setStop] = useState<number>();

  // The plan is a new one whenever Today loads again, also when the user comes back.
  const [all] = useLoad(() => agenda.between(addDays(date, anchor - AROUND), addDays(date, anchor + AROUND)), [date, anchor, plan]);
  const content = useMemo(() => {
    const planned = all ?? [...plan.blocks, ...plan.allDay];
    const free = Array.from({ length: 2 * AROUND + 1 }, (_, i) => anchor - AROUND + i)
      .filter((day) => day >= 0)
      .flatMap((day) => {
        const span = freeLine(dayPlan(planned, addDays(date, day)), day === 0 ? now : 0);
        return span ? [{ start: span.start + day * DAY, end: span.end + day * DAY }] : [];
      });
    const blocks = blocksOf(planned, (one) => daysBetween(date, one));
    /** What the middle of a week says, by its number. */
    const weeks = new Map(
      [-1, 0, 1].map((near) => {
        const week = weekOf(anchor, weekday) + near;
        const monday = mondayOf(week, weekday);
        const dates = Array.from({ length: 7 }, (_, i) => addDays(date, monday + i));
        return [week, { ...recordTotals(planned, dates), spoke: spokeOf(blocks, monday) }];
      }),
    );
    return { blocks, free, weeks };
  }, [all, plan, date, anchor, now, weekday]);
  const written = useMemo(() => {
    const days = [...(memory?.days ?? [])].map(([one, { pages }]) => ({ day: daysBetween(date, one), pages })).filter(({ pages }) => pages.length > 0);
    return {
      pages: days.flatMap(({ day, pages }) => pages.flatMap(({ id, at }) => (at === undefined ? [] : [{ key: `page ${id}`, id, time: day * DAY + at }]))),
      written: days.flatMap(({ day, pages }) => pages.map(({ at }) => day * DAY + (at ?? DAY / 2))),
    };
  }, [memory, date]);
  const season = useMemo((): Season | undefined => {
    if (!memory || !measure) return undefined;
    const weeks = seasonOf(memory.ratings, measure.id, (one) => daysBetween(date, one), weekday);
    if (weeks.length === 0) return undefined;
    return { key: JSON.stringify([measure.id, weeks]), slot: measure.slot, weeks, edges: seasonEdges(weeks, 168) };
  }, [memory, measure, date, weekday]);

  const latest = useRef({ date, now, weekday, memory, measure, season, ...content, ...written });
  latest.current = { date, now, weekday, memory, measure, season, ...content, ...written };
  const state = useRef<State>({
    time: now, zoom: 0, home: now, live: 0, awake: false, follows: true, fingers: new Map(), pressedRing: false, frame: 0, last: 0, light: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, landing: new Map(), fades: new Map(), soft: freshSoft(), lower: 0,
  });

  /* Drawing */

  const scene = (): Scene => {
    const { time, zoom, home, live } = state.current;
    const { date, blocks, free, memory, pages, written, weeks, season, weekday } = latest.current;
    const moment = momentAt(blocks, time, latest.current.now);
    const values = memory?.days.get(addDays(date, dayOf(time)))?.values;
    const accent = isNow() ? 'text' : moment.block ? (moment.block.event.kind === 'phone' ? 'text' : moment.block.event.kind) : moment.open ? 'life' : 'muted';
    return {
      view: { time, zoom, home }, now: latest.current.now, live, blocks, free, accent,
      words: { clock: clockOf(time), line: lineAt(time) },
      weekday, pages, written, season,
      rated: memory?.measures.map(({ id }) => ({ id, value: values?.get(id) })) ?? [],
      spoke: weeks.get(weekOf(dayOf(time), weekday))?.spoke,
      landing: state.current.landing,
      solid: !!painter.current,
      bare: !state.current.awake,
      dayName: (day) => formatDate(addDays(date, day), { weekday: 'short' }),
    };
  };
  /** A page at this time, if there is one. The wheel stops on them. The present says what comes next, also right after writing. */
  const pageAt = (time: number) => (time === latest.current.now ? undefined : latest.current.pages.find((page) => Math.abs(page.time - time) < 0.5));
  /** What was written comes first, then what was or is planned. */
  const lineAt = (time: number) => (pageAt(time) ? 'You wrote here' : momentAt(latest.current.blocks, time, latest.current.now).text);
  const isNow = () => Math.abs(state.current.time - latest.current.now) < 0.5;

  /** Says if something is still changing. */
  function draw(elapsed: number): boolean {
    const [face, wheel, ring] = [canvas.current, root.current, body.current];
    const s = state.current;
    if (!face || !wheel || !ring) return false;
    const { clientWidth: width, clientHeight: height } = face;
    if (!width) return false;
    const sharp = Math.min(devicePixelRatio, 3);
    const unit = wheel.clientWidth / VIEW.width;
    painter.current ??= ringPainter(ring);
    if (!painter.current) wheel.dataset.flat = '';
    const now = { ...scene(), solid: !!painter.current };
    s.colors ??= readColors(wheel);
    if (painter.current) {
      fitTo(ring, width, height, sharp);
      s.material ??= materialOf(s.colors, wheel);
      // Turned, the ring catches the light a little differently.
      const turn = (now.view.time - now.now) / MINUTES_PER_RADIAN;
      const tilt = { x: s.light.x + 0.7 * Math.sin(turn), y: s.light.y + 0.35 * (1 - Math.cos(turn)) };
      painter.current.draw(bodyOf(now, s.material, tilt), width / unit, height / unit, unit * sharp);
      if (!s.awake) return false;
    }
    fitTo(face, width, height, sharp);
    const pen = face.getContext('2d')!;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, face.width, face.height);
    pen.setTransform(unit * sharp, 0, 0, unit * sharp, face.width / 2, face.height / 2);
    const moving = paint(pen, now, s.colors, s.fades, s.soft, unit * sharp, elapsed);
    if (s.awake) write(now, unit);
    return moving;
  }

  /** The words in the middle, or above the arc close up. */
  function write({ view: { time, zoom }, live, accent }: Scene, unit: number) {
    const { date, weekday, weeks } = latest.current;
    const [clock, half] = formatTime(inDay(Math.round(time))).split(' ') as [string, string];
    const set = (element: HTMLElement | null, text: string) => element && element.textContent !== text && (element.textContent = text);
    const group = center.current!;
    const open = opened(zoom);
    const deep = grown(zoom);
    if (deep > 0.5) {
      // The heart of the tree says how the day in sight was.
      const { memory, measure } = latest.current;
      const day = addDays(date, dayOf(time));
      const value = memory?.days.get(day)?.values.get(measure?.id ?? '');
      set(dayText.current, formatDate(day, { month: 'short', day: 'numeric' }));
      set(timeText.current, value === undefined ? '–' : String(value));
      set(halfText.current, '');
      set(whatText.current, value === undefined ? 'not rated' : 'of 10');
      set(whenText.current, '');
      group.dataset.tone = value === undefined ? 'muted' : 'text';
      group.dataset.place = 'heart';
      group.style.opacity = String(smooth(deep, 0.65, 1));
      group.style.transform = '';
      return;
    }
    if (open > 0.4) {
      // The hub of the record.
      const week = weekOf(dayOf(time), weekday);
      const { work = 0, life = 0 } = weeks.get(week) ?? {};
      set(dayText.current, weekLabel(date, week, weekday));
      set(timeText.current, wholeHours(work + life));
      set(halfText.current, '');
      set(whatText.current, work + life === 0 ? 'nothing planned' : `${wholeHours(work).replace('h', '')} work, ${wholeHours(life).replace('h', '')} life`);
      set(whenText.current, '');
      group.dataset.tone = 'text';
      group.dataset.place = 'hub';
      group.style.opacity = String(smooth(open, 0.6, 1) * (1 - smooth(deep, 0, 0.4)));
      group.style.transform = '';
      return;
    }
    const [what, when] = splitLine(lineAt(time));
    set(timeText.current, clock);
    set(halfText.current, half);
    set(whatText.current, what);
    set(whenText.current, when);
    const above = zoom > 0.36;
    set(dayText.current, isNow() ? 'Now' : dayLabel(date, dayOf(Math.round(time)), !above));
    group.dataset.tone = accent;
    group.dataset.place = above ? 'above' : 'middle';
    group.style.opacity = String(above ? smooth(zoom, 0.4, 0.55) : 1 - smooth(zoom, 0.12, 0.32) - smooth(open, 0, 0.35));
    group.style.transform = `translateY(${(above ? -96 : mix(state.current.lower, -9, live)) * unit}px)`;
  }

  /* Moving */

  function frame() {
    const s = state.current;
    s.frame = 0;
    const at = performance.now();
    const elapsed = clamp(at - s.last, 1, 50);
    s.last = at;
    const settling = settle(elapsed);
    if (!s.awake) {
      draw(elapsed);
      if (settling) request();
      return;
    }
    if (s.motion) move(s.motion, at);
    const leaving = s.motion?.kind === 'turn' && s.motion.home && at - s.motion.began > s.motion.ms - 200;
    const goal = leaving || (!s.motion && atHome() && !s.drag && !s.pinch) ? 0 : 1;
    s.live = clamp(s.live + (goal ? 1 : -1) * (elapsed / 180), 0, 1);
    const fading = draw(elapsed);
    tell();
    if (!s.motion && s.live === 0 && goal === 0) return sleep();
    if (s.motion || fading || settling || s.live !== goal) request();
  }
  /** The light glides after the pointer. Says if anything has not arrived yet. */
  function settle(elapsed: number): boolean {
    const { light, aim } = state.current;
    const part = calm() ? 1 : 1 - Math.exp(-elapsed / 140);
    for (const way of ['x', 'y'] as const) light[way] = Math.abs(aim[way] - light[way]) < 0.004 ? aim[way] : mix(light[way], aim[way], part);
    return light.x !== aim.x || light.y !== aim.y;
  }
  /** The light leans to where the pointer or the finger is, and back when it leaves. */
  function lean(finger?: Finger) {
    state.current.aim = finger ? { x: clamp(finger.x / 170, -1, 1), y: clamp(finger.y / 150, -1, 1) } : { x: 0, y: 0 };
    request();
  }
  function request() {
    if (state.current.frame || document.hidden) return;
    if (!state.current.awake) state.current.last = performance.now() - 16;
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
    s.time = turnAt(motion.from.time, motion.to.time, motion.leap, eased, motion.leapAt);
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
      Object.assign(s, { awake: true, follows: true, time: now, home: now, zoom: 0, live: 0, colors: undefined, material: undefined, last: performance.now() });
      s.fades.clear();
      s.soft = { ...freshSoft(), trunk: s.soft.trunk };
      s.lower = 0;
      root.current!.dataset.awake = '';
      draw(0);
      // Two lines below the time have moved it up a little. It starts from there.
      const top = (selector: string) => root.current!.querySelector(selector)!.getBoundingClientRect().top;
      s.lower = (top('.dial .dial-now') - top('.wheel-center .dial-now')) / (root.current!.clientWidth / VIEW.width);
      draw(0);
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
    s.follows = to.time === undefined ? s.follows : goal.time === latest.current.now;
    const far = goal.time - from.time;
    const [fromWeek, fromSeason] = [from.zoom <= -0.5 && goal.zoom > from.zoom, from.zoom <= -1.5];
    // A ring that opens or closes stays on one day. Far away, the days between are left out in the middle, where the turn is fastest.
    const leap = fromSeason
      ? leapOf(from.time, goal.time, WEEK, 0)
      : fromWeek
        ? (dayOf(goal.time) - dayOf(from.time)) * DAY
        : leapOf(from.time, goal.time, DAY, 2 * DAY);
    const time = calm() ? 0 : (ms ?? turnTime((far - leap) / (fromSeason ? 7 : 1), goal.zoom - from.zoom));
    s.last = performance.now();
    s.motion = { kind: 'turn', from, to: goal, ms: time, began: performance.now(), home, leap, leapAt: fromSeason || fromWeek ? 0 : 0.5 };
    request();
  }
  /** The first time that the season shows, at this time of the day. */
  const seasonStart = () => {
    const { now, season, weekday } = latest.current;
    return mondayOf(season?.weeks[0]?.week ?? 0, weekday) * DAY + now;
  };
  const goHome = () => state.current.awake && turnTo({ time: latest.current.now, zoom: 0, home: latest.current.now }, { home: true });
  /** Where the wheel is going, so that quick presses add up. */
  function heading(): View {
    const { motion, time, zoom, home } = state.current;
    return motion?.kind === 'turn' ? motion.to : motion ? { time: motion.glide.to, zoom, home } : { time, zoom, home };
  }
  function nudge(steps: number) {
    const { time, zoom } = heading();
    const { now } = latest.current;
    const level = levelOf(zoom);
    if (level === 'week' || level === 'season') {
      const day = time + (Math.abs(steps) > 1 ? 7 * Math.sign(steps) : steps) * DAY;
      return turnTo({ time: level === 'season' ? clamp(day, seasonStart(), now) : day, zoom }, { ms: 260 });
    }
    // From 9:41, one step on is 9:45.
    const next = steps > 0 ? Math.floor(time / 15 + 1e-6) + steps : Math.ceil(time / 15 - 1e-6) + steps;
    turnTo({ time: next * 15, zoom }, { ms: 200 });
  }
  /** The next step in or out. */
  function zoomBy(direction: 1 | -1) {
    const steps = [SEASON_ZOOM, WEEK_ZOOM, 0, PERIOD_ZOOM, 1].slice(latest.current.season ? 0 : 1);
    const { zoom } = heading();
    const next = direction > 0 ? steps.find((step) => step > zoom + 0.01) : steps.findLast((step) => step < zoom - 0.01);
    if (next !== undefined) goTo(next);
  }
  function goTo(zoom: number) {
    const { now } = latest.current;
    const { time } = heading();
    // A season has whole days, and ends today.
    turnTo({ zoom, time: zoom === SEASON_ZOOM ? clamp(dayOf(time) * DAY + now, seasonStart(), now) : time });
  }
  const showLevel = (level: Level) => level !== levelOf(heading().zoom) && goTo(LEVEL_ZOOMS[level]);
  /** The night that was chosen last: its midnight, and the day it belongs to. */
  const night = useRef({ time: NaN, day: 0 });
  function showPeriod(name: string) {
    const { at } = PERIODS.find((one) => one.name === name)!;
    const { time, zoom } = heading();
    // The night ends after midnight. From there, the evening before it is on the same day.
    const chosen = night.current.time === time;
    // In the small hours, the night that is going on is meant.
    const small = name === 'Night' && inDay(time) < 5 * 60;
    const day = chosen ? night.current.day : dayOf(time) - (small ? 1 : 0);
    if (name === 'Night' && !small) night.current = { time: day * DAY + at, day };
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
      const page = pageAt(s.time);
      const event = block && block.event.kind !== 'phone' ? block.event : undefined;
      next = {
        awake: true,
        level: levelOf(zoom),
        above,
        // Halfway through a zoom there is no good place for the button.
        away: (above || s.zoom < 0.12) && !isNow() && !(s.motion?.kind === 'turn' && s.motion.home),
        action: !above ? undefined : page ? { kind: 'read', entryId: page.id } : event ? { kind: 'open', eventId: event.eventId, date: event.date, title: event.title } : open ? { kind: 'add' } : undefined,
        period: zoom >= 0.5 ? periodAt(s.time) : '',
        day,
      };
      // The week around the day in sight is always loaded.
      if (Math.abs(day - anchored.current) >= AROUND - 6) loadAround(day);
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
  const distanceOf = ({ x, y }: Finger) => Math.hypot(x, y);
  const hitsRing = (finger: Finger) => {
    const level = levelOf(state.current.zoom);
    if (level === 'week') return distanceOf(finger) > RECORD.inner - 6 && distanceOf(finger) < RECORD.outer + 12;
    if (level === 'season') return distanceOf(finger) < RECORD.outer + 12;
    return onRing(state.current.zoom, finger.x, finger.y);
  };

  function onPointerDown(event: PointerEvent) {
    const s = state.current;
    const finger = place(event);
    s.pressedRing = false;
    // The first finger of a new touch: whatever is left of the one before was lost on the way.
    if (event.isPrimary) {
      const pinched = !!s.pinch;
      s.fingers.clear();
      Object.assign(s, { drag: undefined, pinch: undefined });
      if (pinched) turnTo({ zoom: restingZoom(s.zoom) }, { ms: 260 });
    }
    if ((event.target as Element).closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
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
    const points = levelOf(s.zoom) === 'day' && polar(ringAt(s.zoom), middle.x, middle.y).distance > 55;
    const aim = points ? Math.round(timeUnder(middle) / 5) * 5 : time;
    wake();
    const level = levelOf(s.zoom);
    s.pinch = {
      distance: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
      zoom: s.zoom,
      time,
      aim,
      // From a whole day it goes both ways. From anywhere else, one pinch is one step out.
      lowest: level === 'hours' ? 0 : level !== 'day' && latest.current.season ? SEASON_ZOOM : WEEK_ZOOM,
      highest: level === 'season' ? WEEK_ZOOM : level === 'week' ? 0 : 1,
    };
  }

  function onPointerMove(event: PointerEvent) {
    const s = state.current;
    const finger = place(event);
    lean(finger);
    if (!s.fingers.has(event.pointerId)) return;
    s.fingers.set(event.pointerId, finger);
    if (s.pinch) {
      const [a, b] = [...s.fingers.values()] as [Finger, Finger];
      const { distance, zoom, time, aim, lowest, highest } = s.pinch;
      s.zoom = pinchZoom(zoom, Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) / distance, lowest, highest);
      if (aim !== time) {
        s.follows = false;
        s.time = mix(time, aim, smooth(s.zoom, zoom, zoom + 0.5));
      }
      return request();
    }
    const { drag } = s;
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      if (Math.hypot(finger.x - drag.from.x, finger.y - drag.from.y) < SLOP) return;
      // The first little bit counts too, so that the ring stays right under the finger.
      drag.moved = true;
      wake();
      s.follows = false;
    }
    const angle = angleOf(finger);
    // Close to the middle, a small move would be a large turn.
    const grip = Math.min(1, polar(ringAt(s.zoom), finger.x, finger.y).distance / 50);
    const season = levelOf(s.zoom) === 'season';
    s.time -= wrap(angle - drag.angle) * MINUTES_PER_RADIAN * grip * (season ? 7 : 1);
    if (season) s.time = clamp(s.time, seasonStart(), latest.current.now);
    drag.angle = angle;
    const at = performance.now();
    drag.samples = [...drag.samples.slice(-7), { at, time: s.time }];
    request();
  }

  function onPointerUp(event: PointerEvent) {
    const s = state.current;
    if (event.pointerType !== 'mouse') lean();
    if (!s.fingers.delete(event.pointerId)) return;
    const lost = event.type === 'pointercancel';
    if (s.pinch) {
      if (s.fingers.size >= 2) return;
      const closing = s.pinch.zoom > s.zoom;
      s.pinch = undefined;
      if (s.zoom < 0) return goTo(pinchRest(s.zoom, closing));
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
    if (lost || at - drag.began > 500) return;
    if (s.zoom < -0.5) tapDisc(drag.from);
    else tapRing(drag.from, at);
  }
  function release(speed: number) {
    const s = state.current;
    const { now, pages } = latest.current;
    const pace = calm() ? 0 : speed;
    const season = levelOf(s.zoom) === 'season';
    const glide = season ? letGoDays(s.time, pace, now, seasonStart()) : letGo(s.time, pace, s.zoom, now, pages.map(({ time }) => time));
    // A finger can also stop a zoom that was on its way. It ends on a whole step too.
    const rest = restingZoom(s.zoom);
    if (calm() || Math.abs(rest - s.zoom) > 1e-6) return turnTo({ time: glide.to, zoom: rest });
    s.follows = glide.to === now;
    s.motion = { kind: 'glide', glide, began: performance.now() };
    request();
  }

  /** A tap on one of many rings goes into it. */
  function tapDisc(finger: Finger) {
    const s = state.current;
    const { now, season, weekday } = latest.current;
    if (levelOf(s.zoom) === 'week') {
      const day = mondayOf(weekOf(dayOf(s.time), weekday), weekday) + grooveUnder(distanceOf(finger));
      return turnTo({ time: day === 0 ? now : day * DAY + inDay(s.time), zoom: 0 });
    }
    if (!season) return;
    // The heart shows one day, and leads into its week.
    if (distanceOf(finger) < SEASON.inner - 4) return turnTo({ zoom: WEEK_ZOOM });
    const { ring, place } = cellUnder(season.edges, angleOf(finger) - seasonTurn(s, weekday), distanceOf(finger));
    const day = Math.min(0, mondayOf(season.weeks[ring]!.week, weekday) + place);
    // The first tap brings the day to the pointer and its number to the heart. The next one goes in.
    turnTo({ time: day * DAY + now, zoom: dayOf(s.time) === day ? WEEK_ZOOM : SEASON_ZOOM });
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
    // A page is thin, so a finger may land beside it. The first tap brings it here, and the next one opens it.
    const reach = s.zoom > 0.3 ? 8 : block ? 14 : 28;
    const page = s.awake ? latest.current.pages.find((one) => Math.abs(one.time - exact) < reach) : undefined;
    if (page) return Math.abs(s.time - page.time) < 1 ? read(page.id) : turnTo({ time: page.time });
    if (!block) return turnTo({ time });
    if (s.zoom > 0.3 && block.event.kind !== 'phone') return open(block.event);
    showBlock(block);
  }

  /** Taps beside the ring: on a name, or on the middle to go back. */
  function onClick(event: MouseEvent) {
    const s = state.current;
    if (s.pressedRing || (event.target as Element).closest('button')) return;
    if (Math.abs(s.zoom) > 0.1) return;
    const { x, y } = place(event);
    const now = latest.current.now;
    const names = outsideNames(s.awake ? scene() : { ...scene(), view: { time: now, home: now, zoom: 0 }, live: 0 });
    const name = names.find((one) => x > one.left - 6 && x < one.left + one.width + 6 && Math.abs(y - one.y) < 14);
    const block = name && latest.current.blocks.find(({ key }) => key === name.key);
    const page = latest.current.pages.find(({ key }) => key === name?.key);
    if (block) showBlock(block);
    else if (page) read(page.id);
    else if (name) {
      const span = latest.current.free.find(({ start }) => name.key === `free ${dayOf(start)}`)!;
      turnTo({ time: Math.round((span.start + span.end) / 30) * 15, zoom: PERIOD_ZOOM });
    } else if (Math.hypot(x, y) < ringAt(0).inner) goHome();
  }

  const open = ({ eventId, date }: { eventId: string; date: string }) => nav.open({ name: 'event', eventId, date });
  const read = (entryId: string) => nav.open({ name: 'entry', entryId });
  function act() {
    const { action } = shown;
    if (action?.kind === 'open') return open(action);
    if (action?.kind === 'read') return read(action.entryId);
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
    // Back from Settings, the theme may be another one.
    s.colors = s.material = undefined;
    request();
    return () => {
      hide();
      size.disconnect();
      wheel.removeEventListener('touchstart', keep);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  // Before anything of it can be seen again.
  const seen = useRef(turns);
  useLayoutEffect(() => {
    if (seen.current === turns) return;
    seen.current = turns;
    const s = state.current;
    if (!s.awake) return;
    cancelAnimationFrame(s.frame);
    Object.assign(s, { frame: 0, motion: undefined, time: now, home: now, zoom: 0, live: 0, follows: true });
    loadAround(0);
    sleep();
    draw(0);
  }, [turns]);
  // What was loaded, and the clock, change the picture too.
  const today = useRef(date);
  const before = useRef(now);
  useLayoutEffect(() => {
    const passed = daysBetween(today.current, date);
    today.current = date;
    const s = state.current;
    const then = before.current - passed * DAY;
    before.current = now;
    if (!s.awake) return void draw(0);
    if (passed) {
      s.time -= passed * DAY;
      if (s.motion && !s.follows) s.motion = undefined;
      loadAround(dayOf(s.time));
      setStop(s.time);
    }
    // A wheel on the present stays there as the minutes pass, and one on its way there arrives at the latest one.
    if (s.follows && now !== then) {
      if (s.motion?.kind === 'turn') s.motion.to = { ...s.motion.to, time: now, home: s.motion.home ? now : s.motion.to.home };
      else if (s.motion) s.motion.glide = { ...s.motion.glide, to: now };
      else if (s.pinch) Object.assign(s.pinch, { time: now, aim: now }), (s.time = now);
      else if (!s.drag?.moved) {
        Object.assign(s, { time: now, home: now });
        setStop(now);
      }
    }
    request();
  }, [date, now, content, written, season]);
  useEffect(() => onVisit?.({ day: shown.day, level: shown.level, awake: shown.awake }), [shown.day, shown.level, shown.awake]);

  const { level, above, away, action, period } = shown;
  /** The names of the periods take the place of the button that shows them, so the focus goes there. */
  const row = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(false);
  useEffect(() => {
    if (!follow) return;
    setFollow(false);
    row.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
  }, [follow, level]);

  /** What the wheel says in words, where it stands. */
  function spokenLine(): string {
    const time = stop ?? now;
    if (level === 'hours' || level === 'day') return `${time === now ? 'Now' : dayLabel(date, dayOf(time))}, ${formatTime(inDay(time))}. ${lineAt(time)}.`;
    const day = dayLabel(date, dayOf(time));
    const about = memory?.days.get(addDays(date, dayOf(time)));
    const wrote = about?.pages.length ? ' You wrote.' : '';
    if (level === 'season') return `${day}. ${measure?.name}: ${about?.values.get(measure?.id ?? '') ?? 'not rated'}.${wrote}`;
    const week = weekOf(dayOf(time), weekday);
    const { work = 0, life = 0 } = content.weeks.get(week) ?? {};
    return `${day}.${wrote} ${weekLabel(date, week, weekday)}: ${formatSpan(work)} work, ${formatSpan(life)} life.`;
  }
  return (
    <>
      <div
        ref={root}
        className="wheel"
        data-above={above || undefined}
        data-level={level}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => lean()}
        onClick={onClick}
      >
        <canvas ref={body} className="wheel-body" aria-hidden="true" />
        <DayDial plan={plan} now={now} />
        <canvas ref={canvas} aria-hidden="true" />
        {/* VoiceOver and the keyboard turn the wheel with this. Any change is one step, in that direction. */}
        <input
          type="range"
          className="wheel-slider"
          aria-label="Turn the day"
          aria-valuetext={spokenLine()}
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
          <p className="dial-next">
            <span ref={whatText} /> <span ref={whenText} />
          </p>
        </div>
        {away && (
          <button className="wheel-back" onClick={goHome}>
            <span>Back to now</span>
          </button>
        )}
        {action && (
          <button className={`button wheel-act ${action.kind !== 'add' ? 'quiet' : ''}`} onClick={act}>
            {action.kind === 'open' ? `Open ${action.title}` : action.kind === 'read' ? 'Read this page' : 'Add something here'}
          </button>
        )}
      </div>
      <div ref={row} className="wheel-levels" role="group" aria-label="How much to see">
        {level === 'hours' ? (
          <>
            <button className="wheel-out" onClick={() => showLevel('day')}>
              <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7.5 2.5L4 6l3.5 3.5" />
              </svg>
              Day
            </button>
            {PERIODS.map(({ name }) => (
              <button key={name} aria-pressed={period === name} onClick={() => showPeriod(name)}>
                {name}
              </button>
            ))}
          </>
        ) : (
          LEVELS.filter((one) => one !== 'season' || season).map((one) => (
            // The dock has a Week too.
            <button key={one} aria-label={one === 'week' ? 'Week, as rings' : undefined} aria-pressed={level === one} onClick={() => (showLevel(one), setFollow(one === 'hours'))}>
              {LEVEL_NAMES[one]}
            </button>
          ))
        )}
      </div>
      <p className="hidden" role="status">
        {shown.awake && stop !== undefined ? spokenLine() : ''}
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

/** "This week", or "Dec 14–20". */
function weekLabel(today: string, week: number, weekday: number): string {
  const near = { '-1': 'Last week', 0: 'This week', 1: 'Next week' }[week];
  if (near) return near;
  const monday = addDays(today, mondayOf(week, weekday));
  const sunday = addDays(monday, 6);
  const month = monday.slice(5, 7) === sunday.slice(5, 7) ? undefined : 'short';
  return `${formatDate(monday, { month: 'short', day: 'numeric' })}–${formatDate(sunday, { month, day: 'numeric' })}`;
}
const wholeHours = (minutes: number) => (minutes > 0 && minutes < 60 ? shortSpan(minutes) : `${Math.round(minutes / 60)}h`);
/** Where a pinch between two steps ends. A third of the way is enough to go on. */
const pinchRest = (zoom: number, closing: boolean) => (closing ? Math.floor(zoom + 0.3) : Math.ceil(zoom - 0.3)) + 0;
