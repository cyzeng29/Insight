import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { addDays, daysBetween, formatDate } from '../core/dates.ts';
import type { Measure, Rating } from '../core/ratings.ts';
import {
  cellUnder, grown, levelOf, mondayOf, opened, SEASON, SEASON_ZOOM, seasonEdges, seasonOf, WEEK, WEEK_ZOOM, weekOf, type DayMemory, type Level,
} from '../core/record.ts';
import { snap } from '../core/carry.ts';
import { fitNear, freeParts, partsIn, slotAt } from '../core/rail.ts';
import { DAY, dayPlan, sumOf, timeOf, weekdayOf, type DayPlan, type Occurrence, type Span } from '../core/schedule.ts';
import { isHard } from '../core/story.ts';
import { energyFirst, stripsOf, type Strip } from '../core/strips.ts';
import { formatSpan, formatTime, shortTime, splitLine } from '../core/words.ts';
import { WEEKDAYS } from '../../../shared/contracts.ts';
import {
  angleAt, blocksOf, clamp, clockOf, dayOf, ease, glideAt, inDay, leapOf, letGo, letGoDays, detent, mix, momentAt, onRing, periodAt, PERIOD_ZOOM, PERIODS, pinchZoom, pointAt, polar,
  restingZoom, ringAt, smooth, speedOf, timeAt, turnAt, turnTime, MINUTES_PER_RADIAN, wrap, type Block, type Glide, type View,
} from '../core/wheel.ts';
import { tapHand } from '../platform/device.ts';
import { DayDial, freeLine, VIEW } from './DayDial.tsx';
import { BackIcon } from './icons.tsx';
import { moveOne, Rail, type Dial, type Slot } from './Rail.tsx';
import { Strips } from './Strips.tsx';
import { useSwipe } from './useSwipe.ts';
import { onLook } from './colors.ts';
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
  drag?: { id: number; angle: number; from: Finger; moved: boolean; began: number; samples: { at: number; time: number }[]; raw: number; piece?: { block: Block; grab: number } };
  pinch?: { distance: number; zoom: number; time: number; aim: number; lowest: number; highest: number };
  /** The last tap on the ring, to notice a second one. */
  tap?: { at: number; x: number; y: number; time: number; zoom: number };
  /** The last press was on the ring, which answers to it by itself. */
  pressedRing: boolean;
  frame: number;
  last: number;
  colors?: Colors;
  /** Pieces that are coming down onto the ring. */
  landing: Map<string, number>;
  /** The piece in the hand. Once it was let go, it waits there until it is saved. */
  held?: Scene['held'] & { title?: string; saved?: string };
  /** How much the free time that is being filled glows, and the free time under a mouse. */
  glow: number;
  hover: number;
  over: boolean;
  /** The hour that was last felt. */
  notch?: number;
  felt: number;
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
  /** The rows of the week can be seen, or are about to be. */
  week: boolean;
  /** The words stand above the arc already. */
  above: boolean;
  away: boolean;
  action?: { kind: 'add' } | { kind: 'open'; eventId: string; date: string; title: string } | { kind: 'read'; entryId: string };
  period: string;
  day: number;
}
const RESTING: Shown = { awake: false, level: 'day', week: false, above: false, away: false, period: '', day: 0 };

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
  /** Lets free time be filled from Life, and is called after a change. Without it, that is not offered. */
  onFill?: () => Promise<void>;
  /** Goes up when the user leaves Today for another tab. The next time, the wheel stands on now again. */
  turns?: number;
  /** Events that were just planned elsewhere. They come down onto the ring once. */
  newEvents?: string[];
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

interface WeekRows {
  /** 0 is this week, -1 the last. */
  week: number;
  dates: string[];
  strips: Strip[];
  all: Occurrence[];
  quiet: boolean;
}

const LEVELS: Level[] = ['hours', 'day', 'week', 'season'];
const LEVEL_NAMES: Record<Level, string> = { hours: 'Hours', day: 'Day', week: 'Week', season: 'Season' };
const LEVEL_ZOOMS: Record<Level, number> = { hours: PERIOD_ZOOM, day: 0, week: WEEK_ZOOM, season: SEASON_ZOOM };

/**
 * The day dial that turns. Untouched, it is the plain DayDial. A finger on the ring wakes it: it can be
 * dragged, thrown, pinched and tapped, and goes on into other days. Farther out, the seven days of the week lie
 * in rows, and then comes a season.
 */
export function Wheel({ date, plan, now, memory, measure, onVisit, onFill, turns = 0, newEvents }: Props) {
  const { agenda, events, lived } = useApp();
  const { run } = useAction();
  const nav = useNav();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const center = useRef<HTMLDivElement>(null);
  /** The rows of the week, and the part of them that a swipe turns. */
  const weekBox = useRef<HTMLDivElement>(null);
  const weekPage = useRef<HTMLDivElement>(null);
  const dayText = useRef<HTMLParagraphElement>(null);
  const heldText = useRef<HTMLDivElement>(null);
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
  const [loaded, reloadAll] = useLoad(async () => {
    const [from, to] = [addDays(date, anchor - AROUND), addDays(date, anchor + AROUND)];
    return { from, to, all: await agenda.between(from, to), answers: await lived.between(from, to) };
  }, [date, anchor, plan]);
  const all = loaded?.all;
  const content = useMemo(() => {
    const planned = all ?? [...plan.blocks, ...plan.allDay];
    const free = Array.from({ length: 2 * AROUND + 1 }, (_, i) => anchor - AROUND + i)
      .filter((day) => day >= 0)
      .flatMap((day) => {
        const span = freeLine(dayPlan(planned, addDays(date, day)), day === 0 ? now : 0);
        return span ? [{ start: span.start + day * DAY, end: span.end + day * DAY }] : [];
      });
    const blocks = blocksOf(planned, (one) => daysBetween(date, one));
    return { blocks, free };
  }, [all, plan, date, anchor, now, weekday]);
  /** The rows of the week in sight. Until another week was read, the one before it stays. */
  const inSight = weekOf(shown.day, weekday);
  const lastWeek = useRef<WeekRows>(undefined);
  const rows = useMemo((): WeekRows | undefined => {
    if (!shown.week || !loaded) return undefined;
    const monday = mondayOf(inSight, weekday);
    const dates = Array.from({ length: 7 }, (_, i) => addDays(date, monday + i));
    if (dates[0]! < loaded.from || dates[6]! > loaded.to) return lastWeek.current;
    const { days, ratings = [], measures = [] } = memory ?? {};
    return {
      week: inSight, dates, all: loaded.all,
      // Without a memory it is a hard day, and nothing is brought back.
      strips: stripsOf(dates, loaded.all, { answers: memory && loaded.answers, ratings }),
      quiet: dates.some((one) => days?.get(one)?.kept) || isHard([], measures, ratings, dates[0]!),
    };
  }, [shown.week, loaded, inSight, weekday, date, memory]);
  if (rows) lastWeek.current = rows;
  const [ratingId, setRatingId] = useState<string>();
  const rated = useMemo(() => energyFirst(memory?.measures.filter(({ id }) => memory.ratings.some((one) => one.measureId === id)) ?? []), [memory]);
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

  /** The free time that is being filled, and the piece on the ring that was tapped. */
  const [slot, setSlot] = useState<Slot>();
  const [chosenId, setChosenId] = useState<string>();
  const filling = useMemo(() => {
    if (!slot || !onFill) return undefined;
    const day = dayOf(slot.start);
    const parts = freeParts(content.blocks, day, now);
    const room = partsIn(slot, parts);
    // Where something was just planned, the next free time after it comes next.
    const at = room.some(({ start, end }) => slot.at >= start && slot.at < end) ? slot.at : (room.find(({ start }) => start >= slot.at)?.start ?? room.at(-1)?.start ?? slot.at);
    const chosen = content.blocks.find(({ event }) => event.eventId === chosenId && event.date === addDays(date, day));
    return { day, parts, room, slot: { ...slot, at }, chosen };
  }, [slot, chosenId, content, now, date, !onFill]);
  /** Ends when the ring has what was changed. */
  async function changed() {
    await onFill?.();
    await reloadAll();
  }
  const latest = useRef({ filling, fills: !!onFill, date, now, weekday, memory, measure, season, ...content, ...written });
  latest.current = { filling, fills: !!onFill, date, now, weekday, memory, measure, season, ...content, ...written };
  const state = useRef<State>({
    time: now, zoom: 0, home: now, live: 0, awake: false, follows: true, fingers: new Map(), pressedRing: false, frame: 0, last: 0, landing: new Map(), glow: 0, hover: 0, over: false, felt: 0, fades: new Map(), soft: freshSoft(), lower: 0,
  });

  /* Drawing */

  const scene = (): Scene => {
    const { time, zoom, home, live } = state.current;
    const { date, blocks, free, memory, pages, written, season, weekday } = latest.current;
    const moment = momentAt(blocks, time, latest.current.now);
    const values = memory?.days.get(addDays(date, dayOf(time)))?.values;
    const accent = isNow() ? 'text' : moment.block ? (moment.block.event.kind === 'phone' ? 'text' : moment.block.event.kind) : moment.open ? 'life' : 'muted';
    return {
      view: { time, zoom, home }, now: latest.current.now, live, blocks, free, accent,
      words: { clock: clockOf(time), line: lineAt(time) },
      weekday, pages, written, season,
      rated: memory?.measures.map(({ id }) => ({ id, value: values?.get(id) })) ?? [],
      landing: state.current.landing,
      // A piece that is moved leaves its own place free.
      slots: latest.current.filling ? [...latest.current.filling.room, ...blocks.filter(({ key }) => key === state.current.held?.key)] : [],
      peg: latest.current.filling && !latest.current.filling.chosen && !state.current.held && latest.current.filling.room.length > 0 && Math.abs(latest.current.filling.slot.at - heading().time) > 7 ? latest.current.filling.slot.at : undefined,
      chosen: latest.current.filling?.chosen?.key,
      glow: state.current.glow,
      fills: !!latest.current.fills,
      hover: state.current.hover,
      held: state.current.held,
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
    const [face, wheel] = [canvas.current, root.current];
    const s = state.current;
    if (!face || !wheel) return false;
    const { clientWidth: width, clientHeight: height } = face;
    if (!width) return false;
    const sharp = Math.min(devicePixelRatio, 3);
    const unit = wheel.clientWidth / VIEW.width;
    const now = scene();
    // The ring makes way for the rows of the week, and they for the season.
    const open = opened(now.view.zoom);
    const deep = grown(now.view.zoom);
    const whole = open === 0 || deep > 0;
    face.style.opacity = whole ? '' : String(1 - smooth(open, 0, 0.6));
    face.style.transform = whole ? '' : `scale(${mix(1, 0.86, open)})`;
    if (weekBox.current) {
      weekBox.current.style.opacity = String(smooth(open, 0.35, 1) * (1 - smooth(deep, 0, 0.5)));
      weekBox.current.style.transform = open === 1 && deep === 0 ? '' : `scale(${mix(1.05, 1, open) - 0.05 * deep})`;
    }
    s.colors ??= readColors(wheel);
    sayHeld();
    fitTo(face, width, height, sharp);
    const pen = face.getContext('2d')!;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, face.width, face.height);
    pen.setTransform(unit * sharp, 0, 0, unit * sharp, face.width / 2, face.height / 2);
    const moving = paint(pen, now, s.colors, s.fades, s.soft, unit * sharp, elapsed);
    if (s.awake) write(now, unit);
    return moving;
  }

  /** While a piece is in the hand, the middle says when it would start. */
  function sayHeld() {
    const { held } = state.current;
    const words = heldText.current!;
    root.current!.toggleAttribute('data-held', !!held?.title);
    if (!held?.title) return;
    const [clock, half] = formatTime(inDay(held.start)).split(' ') as [string, string];
    words.children[0]!.textContent = held.alpha === 1 ? `${clock} ${half}` : 'No room here';
    words.children[1]!.textContent = held.title;
  }
  /** The words in the middle, or above the arc close up. */
  function write({ view: { time, zoom }, live, accent }: Scene, unit: number) {
    const { date } = latest.current;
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
    // Every hour can be felt as it goes by.
    const notch = Math.floor(s.time / 60);
    if (notch !== s.notch && s.notch !== undefined && (s.drag?.moved || s.motion?.kind === 'glide') && at - s.felt > 45) {
      tapHand();
      s.felt = at;
    }
    s.notch = notch;
    const fading = draw(elapsed);
    tell();
    if (!s.motion && s.live === 0 && goal === 0) return sleep();
    if (s.motion || fading || settling || s.live !== goal) request();
  }
  /** Glows and landings. Says if anything has not arrived yet. */
  function settle(elapsed: number): boolean {
    const s = state.current;
    const step = (from: number, to: number, ms: number) => (calm() ? to : clamp(from + Math.sign(to - from) * (elapsed / ms), Math.min(from, to), Math.max(from, to)));
    const [glow, hover] = [Number(!!latest.current.filling), Number(s.over)];
    [s.glow, s.hover] = [step(s.glow, glow, 240), step(s.hover, hover, 180)];
    for (const [key, high] of s.landing) {
      if (high <= 0 || calm()) s.landing.delete(key);
      else s.landing.set(key, high - elapsed / 260);
    }
    return s.glow !== glow || s.hover !== hover || s.landing.size > 0;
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
    if (part === 1) {
      // Exactly there: a hair beside the present, it would never come to rest on it.
      Object.assign(s, motion.to);
      stand();
    }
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
      Object.assign(s, { awake: true, follows: true, time: now, home: now, zoom: 0, live: 0, colors: undefined, last: performance.now() });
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
    // The words are those of the DayDial again.
    draw(0);
    setStop(undefined);
    tell();
  }

  /** `wait` lets something else end first, in milliseconds. */
  function turnTo(to: Partial<View>, { home = false, ms, wait = 0 }: { home?: boolean; ms?: number; wait?: number } = {}) {
    const s = state.current;
    // What is not said stays as it was going to be, also in the middle of another turn.
    const going = s.awake ? heading() : undefined;
    wake();
    const from = { time: s.time, zoom: s.zoom, home: s.home };
    const goal = { ...from, ...going, ...to };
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
    s.motion = { kind: 'turn', from, to: goal, ms: time, began: performance.now() + (calm() ? 0 : wait), home, leap, leapAt: fromSeason || fromWeek ? 0 : 0.5 };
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
      return turnTo({ time: level === 'season' ? clamp(day, seasonStart(), now) : day, zoom }, { ms: level === 'week' ? 0 : 260 });
    }
    // From 9:41, one step on is 9:45.
    const next = steps > 0 ? Math.floor(time / 15 + 1e-6) + steps : Math.ceil(time / 15 - 1e-6) + steps;
    aimAt(next * 15);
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
        week: levelOf(zoom) === 'week' || (s.zoom < 0 && s.zoom > SEASON_ZOOM),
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
    // The rows are for tapping, swiping and scrolling.
    if (level === 'week') return false;
    if (level === 'season') return distanceOf(finger) < SEASON.outer + 13;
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
    if (onButton(event) || (event.pointerType === 'mouse' && event.button !== 0)) return;
    s.fingers.set(event.pointerId, finger);
    if (s.fingers.size === 2) return startPinch();
    if (s.fingers.size > 2 || !hitsRing(finger)) return;
    s.pressedRing = true;
    root.current!.setPointerCapture(event.pointerId);
    // A finger stops a wheel that turns, like a hand on a real one.
    const moving = !!s.motion && s.motion.kind === 'glide';
    if (moving) s.motion = undefined;
    s.drag = { id: event.pointerId, angle: angleOf(finger), from: finger, moved: moving, began: performance.now(), samples: [], raw: s.time };
    if (moving || !onFill) return;
    // While the rail is open, what came from it can be moved. Otherwise a drag on it turns the wheel.
    const time = timeUnder(finger);
    const block = latest.current.filling && blockAt(time);
    if (block && movable(block)) s.drag.piece = { block, grab: time - block.start };
  }

  /** What is planned at a time. A short piece is a little larger under a finger. */
  const blockAt = (time: number) => {
    const { blocks } = latest.current;
    return blocks.findLast(({ start, end }) => start <= time && time < end) ?? (latest.current.filling && blocks.find(({ start, end }) => time > start - 8 && time < end + 8 && end - start < 45));
  };
  /** Something from Life that was planned for one day, and is still to come. */
  const movable = ({ event, start }: Block) => event.kind === 'life' && !!event.lifeItemId && !event.repeats && !event.openEnded && start >= latest.current.now;

  /** Shows a piece at the free time closest to a wish. */
  function hold(key: string, wish: number, minutes: number, title: string, parts: Span[]): number | undefined {
    const s = state.current;
    const start = fitNear(parts, snap(wish), minutes);
    const good = start !== null && Math.abs(start - wish) < 90;
    const at = good ? start : snap(wish);
    if (good && s.held?.start !== at) tapHand();
    s.held = { key, start: at, end: at + minutes, lift: 0.8, alpha: good ? 1 : 0.4, title };
    request();
    return good ? at : undefined;
  }
  function letDown() {
    state.current.held = undefined;
    request();
  }
  /** What the rail may ask of the ring. */
  const dial: Dial = {
    carry(at, minutes, title) {
      const finger = place(at);
      const ring = ringAt(Math.max(0, state.current.zoom));
      const { distance } = polar(ring, finger.x, finger.y);
      if (distance < ring.inner - 45 || distance > ring.outer + 45) return void letDown();
      const time = timeUnder(finger);
      const { blocks, now } = latest.current;
      return hold('new', time - minutes / 2, minutes, title, freeParts(blocks, dayOf(time), now));
    },
    hint(start, minutes = 0) {
      if (start === undefined) return letDown();
      state.current.held = { key: 'hint', start, end: start + minutes, lift: 0.15, alpha: 0.5 };
      request();
    },
    spot(time) {
      const s = state.current;
      const view = s.awake ? s : { time: latest.current.now, home: latest.current.now, zoom: 0 };
      const ring = ringAt(Math.max(0, view.zoom));
      const angle = wrap(angleAt(view, time));
      const { x, y } = pointAt(ring, angle, ring.radius);
      const box = canvas.current!.getBoundingClientRect();
      const unit = root.current!.clientWidth / VIEW.width;
      return { x: box.left + box.width / 2 + x * unit, y: box.top + box.height / 2 + y * unit, angle };
    },
    land(key) {
      // Until the ticket is there, the piece is not seen.
      state.current.landing.set(key, calm() ? 0 : 2.2);
      state.current.held = undefined;
      // A tap on the new piece is a first tap, however soon it comes.
      state.current.tap = undefined;
      request();
    },
  };
  /** Where the wheel was before it went into free time. */
  const cameFrom = useRef<View>(undefined);
  /** Goes into free time: the ring turns and zooms to it, and what could be done there hangs below. */
  function fill(time: number, step = 30): boolean {
    const { blocks, now, free } = latest.current;
    if (!onFill) return false;
    // The free time that is named beside the ring is meant as a whole.
    const named = free.find(({ start, end }) => time >= start && time < end);
    const found = named ?? slotAt(blocks, time, now);
    if (!found) return false;
    const from = heading();
    if (!latest.current.filling) cameFrom.current = state.current.awake ? from : undefined;
    const slot = slotOf(found, Math.round(time / step) * step);
    setChosenId(undefined);
    setSlot(slot);
    turnTo({ time: slot.at, zoom: from.zoom >= 0.5 ? from.zoom : slot.end - slot.start > 150 ? PERIOD_ZOOM : 1 });
    return true;
  }
  const slotOf = ({ start, end }: Span, at: number): Slot => {
    // A short gap between two odd times is used from its very start.
    const quarter = Math.ceil(start / 15) * 15;
    const first = end - quarter >= 15 ? quarter : start;
    return { start: first, end, at: Math.max(first, at) };
  };
  /** While tickets hang below, the next one goes to the time at the pointer. What was tapped is let go. */
  function aimAt(time: number) {
    const { filling, blocks, now } = latest.current;
    if (!filling) return;
    const at = snap(time);
    const day = Math.max(0, dayOf(at));
    // Where something is planned already, or in the past, the next free time is meant.
    const found = slotAt(blocks, at, now) ?? freeParts(blocks, day, now).find(({ end }) => end > at);
    setChosenId(undefined);
    if (found) setSlot((one) => (one?.at === Math.max(found.start, at) ? one : slotOf(found, at)));
  }
  function choose(block: Block) {
    const { blocks, now } = latest.current;
    const around = slotAt(blocks.filter((one) => one !== block), block.start, now);
    if (!around) return;
    if (!latest.current.filling) cameFrom.current = state.current.awake ? heading() : undefined;
    setSlot({ ...around, at: block.end });
    setChosenId(block.event.eventId);
    turnTo({ time: block.start, zoom: Math.max(PERIOD_ZOOM, heading().zoom) });
  }
  const closeRail = () => {
    setSlot(undefined);
    setChosenId(undefined);
    letDown();
  };
  /** Back out, to where the wheel was. */
  function leave() {
    const { filling, now } = latest.current;
    const back = filling && cameFrom.current;
    closeRail();
    if (filling && !back) return goHome();
    if (back) return turnTo(back);
    const { time } = heading();
    if (time === now) goHome();
    else turnTo({ zoom: 0 });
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
    if (event.pointerType === 'mouse' && s.fingers.size === 0) point(event, finger);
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
      if (!drag.piece) {
        wake();
        s.follows = false;
        drag.raw = s.time;
      }
    }
    if (drag.piece) {
      const { block, grab } = drag.piece;
      const free = freeParts(latest.current.blocks.filter((one) => one !== block), dayOf(block.start), latest.current.now);
      hold(block.key, timeUnder(finger) - grab, block.end - block.start, block.event.title, free);
      return;
    }
    const angle = angleOf(finger);
    // Close to the middle, a small move would be a large turn.
    const grip = Math.min(1, polar(ringAt(s.zoom), finger.x, finger.y).distance / 50);
    const season = levelOf(s.zoom) === 'season';
    drag.raw -= wrap(angle - drag.angle) * MINUTES_PER_RADIAN * grip * (season ? 7 : 1);
    if (season) drag.raw = clamp(drag.raw, seasonStart(), latest.current.now);
    // The hours hold the ring back a little.
    s.time = levelOf(s.zoom) === 'day' || levelOf(s.zoom) === 'hours' ? detent(drag.raw, s.zoom) : drag.raw;
    aimAt(s.time);
    drag.angle = angle;
    // When the finger was there, not when a busy phone gets to it.
    drag.samples = [...drag.samples.slice(-7), { at: event.timeStamp, time: drag.raw }];
    request();
  }

  /** The mouse shows what the ring does here: free time and events can be pressed, the rest can be turned. */
  function point(event: PointerEvent, finger: Finger) {
    const s = state.current;
    const level = levelOf(s.zoom);
    const one = (level === 'day' || level === 'hours') && hitsRing(finger);
    const time = one ? timeUnder(finger) : 0;
    const block = one ? blockAt(time) : undefined;
    const over = one && !!onFill && !block && latest.current.free.some(({ start, end }) => time >= start && time < end);
    if (over !== s.over) (s.over = over), request();
    root.current!.style.cursor = onButton(event) ? '' : block && latest.current.filling && movable(block) ? 'grab' : s.over || block || (one && slotAt(latest.current.blocks, time, latest.current.now)) ? 'pointer' : hitsRing(finger) ? 'grab' : '';
  }
  function onPointerUp(event: PointerEvent) {
    const s = state.current;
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
    if (drag.piece && drag.moved) return void putDown(drag.piece.block, lost);
    if (drag.moved) return release(lost ? 0 : speedOf(drag.samples, event.timeStamp));
    if (lost || at - drag.began > 500) return;
    if (s.zoom < -0.5) tapSeason(drag.from);
    else tapRing(drag.from, at);
  }
  /** Saves the new time of a piece. It stays where it was let go until the day is read again. */
  function putDown(block: Block, lost: boolean) {
    const { held } = state.current;
    if (!held || lost || held.alpha < 1 || held.start === block.start) return letDown();
    held.title = undefined;
    const own = held.start - dayOf(block.start) * DAY;
    held.saved = `${block.event.eventId} ${block.event.date} ${own}`;
    let began = false;
    void run(async () => {
      began = true;
      try {
        await moveOne(events, block.event, own);
      } catch (error) {
        letDown();
        throw error;
      }
      const back = { ...block.event, start: own, end: own + block.end - block.start, realEnd: undefined };
      nav.say(`${block.event.title}, ${shortTime(own)}`, () => moveOne(events, back, block.event.start), true);
      await changed();
    });
    // Something else is still being saved.
    if (!began) return letDown();
    request();
  }
  function release(speed: number) {
    const s = state.current;
    const { now, pages } = latest.current;
    const pace = calm() ? 0 : speed;
    const season = levelOf(s.zoom) === 'season';
    const glide = season ? letGoDays(s.time, pace, now, seasonStart()) : letGo(s.time, pace, s.zoom, now, pages.map(({ time }) => time));
    aimAt(glide.to);
    // A finger can also stop a zoom that was on its way. It ends on a whole step too.
    const rest = restingZoom(s.zoom);
    if (calm() || Math.abs(rest - s.zoom) > 1e-6) return turnTo({ time: glide.to, zoom: rest });
    s.follows = glide.to === now;
    s.motion = { kind: 'glide', glide, began: performance.now() };
    request();
  }

  /** A tap on a row of the week goes into its day. */
  function openDay(one: string) {
    const day = daysBetween(date, one);
    turnTo({ time: day === 0 ? now : day * DAY + inDay(state.current.time), zoom: 0 });
    // The row is gone soon. The keyboard goes on with the wheel.
    root.current!.querySelector<HTMLElement>('.wheel-slider')?.focus({ preventScroll: true });
  }
  const turnWeek = (by: 1 | -1) => nudge(7 * by);
  const { onPointerDown: onSwipe, enter } = useSwipe(weekPage, () => !!state.current.pinch || level !== 'week', turnWeek);
  const entered = useRef(rows?.week);
  useLayoutEffect(() => {
    const before = entered.current;
    entered.current = rows?.week;
    if (before !== undefined && rows && rows.week !== before) enter(rows.week > before ? 1 : -1);
  }, [rows?.week]);

  /** A tap on one of the many rings goes into it. */
  function tapSeason(finger: Finger) {
    const s = state.current;
    const { now, season, weekday } = latest.current;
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
      else leave();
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
    if (block && onFill && movable(block) && (latest.current.filling || s.zoom < 0.3)) return choose(block);
    if (!block) {
      if (!latest.current.filling && fill(exact)) return;
      aimAt(time);
      return turnTo({ time });
    }
    if (s.zoom > 0.3 && block.event.kind !== 'phone') return open(block.event);
    showBlock(block);
  }

  const showFree = ({ start, end }: Span) => turnTo({ time: Math.round((start + end) / 30) * 15, zoom: PERIOD_ZOOM });

  /** Taps beside the ring: on a name, or on the middle to go back. */
  function onClick(event: MouseEvent) {
    const s = state.current;
    if (s.pressedRing || (event.target as Element).closest('button')) return;
    // Close up, everything beside the ring leads back out.
    if (s.zoom > 0.5) return leave();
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
      if (!fill(span.start)) showFree(span);
    } else if (Math.hypot(x, y) < ringAt(0).inner) goHome();
  }

  const open = ({ eventId, date }: { eventId: string; date: string }) => nav.open({ name: 'event', eventId, date });
  const read = (entryId: string) => nav.open({ name: 'entry', entryId });
  function act() {
    const { action } = shown;
    if (action?.kind === 'open') return open(action);
    if (action?.kind === 'read') return read(action.entryId);
    const time = Math.round(heading().time / 5) * 5;
    // Exactly here: the ring stands on the time that is meant.
    if (fill(time, 5)) return;
    nav.open({ name: 'new-event', date: addDays(date, dayOf(time)), startTime: timeOf(time) });
  }

  function onKeyDown(event: KeyboardEvent) {
    const steps = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 }[event.key];
    if (steps) nudge(steps);
    else if (event.key === '+' || event.key === '=') zoomBy(1);
    else if (event.key === '-') zoomBy(-1);
    else if (event.key === 'Enter') fill(heading().time, 5) || (action && act());
    else if (event.key === 'Escape' && slot) leave();
    else if (event.key === 'Escape' || event.key === 'Home') goHome();
    else return;
    event.preventDefault();
  }

  useEffect(() => {
    const wheel = root.current!;
    const s = state.current;
    // A touch on the ring turns it, and a touch anywhere else scrolls the page. Only this event can still decide that.
    const keep = (event: TouchEvent) => {
      if (onButton(event)) return;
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
    const repaint = () => {
      s.colors = undefined;
      request();
    };
    repaint();
    const offLook = onLook(repaint);
    return () => {
      offLook();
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
    closeRail();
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
  const landed = useRef<string[]>(undefined);
  /** What was loaded before something was saved elsewhere. It may still have the old time. */
  const arrival = useRef<{ ids?: string[]; old: unknown }>({ ids: newEvents, old: undefined });
  if (arrival.current.ids !== newEvents) arrival.current = { ids: newEvents, old: all };
  useLayoutEffect(() => {
    const passed = daysBetween(today.current, date);
    today.current = date;
    // The times of the tickets would now be those of another day.
    if (passed) closeRail();
    const s = state.current;
    const then = before.current - passed * DAY;
    before.current = now;
    if (s.held?.saved && content.blocks.some(({ key }) => key === s.held!.saved)) {
      s.landing.set(s.held.saved, 0.9);
      s.held = undefined;
    }
    const old = !!all && all === arrival.current.old;
    const added = old || landed.current === newEvents ? [] : content.blocks.filter(({ event }) => newEvents?.includes(event.eventId));
    if (added.length > 0) {
      landed.current = newEvents;
      // Not before the screen has come in.
      for (const { key } of added) s.landing.set(key, 2.2);
      // It must be in sight: close up around the same time, or else on the whole day.
      const [{ start }, { time, zoom }] = [added[0]!, heading()];
      const near = zoom >= 0.5 ? Math.abs(start - time) < 100 : zoom === 0 && dayOf(time) === dayOf(start);
      if (s.awake && !near) goHome();
    }
    if (!s.awake) return void draw(0), request();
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
  const soon = content.free.find(({ start }) => dayOf(start) === 0);
  // The tickets are a part of being close.
  useEffect(() => {
    if (level !== 'hours') closeRail();
  }, [level]);
  useEffect(() => request(), [filling]);
  // The rows are taller than the ring. What is below glides to its new place, and nothing jumps.
  const height = useRef(0);
  useLayoutEffect(() => {
    const before = height.current;
    const wheel = root.current!;
    height.current = wheel.offsetHeight;
    const by = before - height.current;
    if (!before || Math.abs(by) < 1 || calm()) return;
    for (const one of [...siblingsAfter(wheel), ...siblingsAfter(wheel.closest('section'))]) {
      one.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' });
    }
  }, [level, rows?.week]);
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
    const { work, life } = rows ? sumOf(rows.all, rows.dates) : { work: 0, life: 0 };
    return `${day}.${wrote} ${weekLabel(date, weekOf(dayOf(time), weekday), weekday)}: ${formatSpan(work)} work, ${formatSpan(life)} life.`;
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
        onPointerLeave={() => ((state.current.over = false), request())}
        onClick={onClick}
      >
        <canvas ref={canvas} aria-hidden="true" />
        <DayDial plan={plan} now={now} fills={!!onFill} />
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
        {rows && (
          <div ref={weekBox} className="wheel-week" onPointerDown={onSwipe}>
            <div className="strips-week">
              <button className="icon-button" aria-label="Previous week" onClick={() => turnWeek(-1)}>
                <BackIcon />
              </button>
              <h2>{weekLabel(date, rows.week, weekday)}</h2>
              <button className="icon-button flip" aria-label="Next week" onClick={() => turnWeek(1)}>
                <BackIcon />
              </button>
            </div>
            <div ref={weekPage}>
              <Strips
                strips={rows.strips}
                measures={rated}
                chosen={ratingId}
                onChoose={setRatingId}
                today={date}
                now={now}
                here={shown.day === 0 ? undefined : addDays(date, shown.day)}
                onOpen={openDay}
                quiet={rows.quiet}
              />
            </div>
          </div>
        )}
        <div ref={heldText} className="wheel-held" aria-hidden="true">
          <p className="dial-now" />
          <p className="dial-next life" />
        </div>
        {/* For VoiceOver, where the dial is one picture. The keyboard has Enter on the wheel. */}
        {!shown.awake && soon && onFill && (
          <button className="hidden" tabIndex={-1} onClick={() => fill(soon.start)}>
            {`Go to free time, ${formatTime(soon.start)} to ${formatTime(soon.end)}`}
          </button>
        )}
        {away && !filling && (
          <button className="wheel-back" onClick={goHome}>
            <span>Back to now</span>
          </button>
        )}
        {action && !filling && (
          <button className={`button wheel-act ${action.kind !== 'add' ? 'quiet' : ''}`} onClick={act}>
            {action.kind === 'open' ? `Open ${action.title}` : action.kind === 'read' ? 'Read this page' : 'Add something here'}
          </button>
        )}
      </div>
      <div className="wheel-foot">
        <div ref={row} className="wheel-levels" inert={!!filling} role="group" aria-label="How much to see">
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
              <button key={one} aria-label={one === 'week' ? 'Week, as rows' : undefined} aria-pressed={level === one} onClick={() => (showLevel(one), setFollow(one === 'hours'))}>
                {LEVEL_NAMES[one]}
              </button>
            ))
          )}
        </div>
        {filling && (
          <Rail
            date={addDays(date, filling.day)}
            slot={filling.slot}
            parts={filling.parts}
            chosen={filling.chosen?.event}
            dial={dial}
            onAt={(at, wait) => {
              setSlot((one) => one && { ...one, at });
              turnTo({ time: at }, { wait });
            }}
            onTurn={(time) => turnTo({ time })}
            onDone={() => setChosenId(undefined)}
            onClose={() => {
              leave();
              root.current!.querySelector<HTMLElement>('.wheel-slider')?.focus({ preventScroll: true });
            }}
            onChange={changed}
          />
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
function siblingsAfter(one: Element | null): Element[] {
  const next = one?.nextElementSibling;
  return next ? [next, ...siblingsAfter(next)] : [];
}
/** A button of its own. The rows of the week are part of the picture: two fingers on them still zoom. */
const onButton = ({ target }: { target: EventTarget | null }) => !!(target as Element).closest('button:not(.strip-row)');
/** Where a pinch between two steps ends. A third of the way is enough to go on. */
const pinchRest = (zoom: number, closing: boolean) => (closing ? Math.floor(zoom + 0.3) : Math.ceil(zoom - 0.3)) + 0;
