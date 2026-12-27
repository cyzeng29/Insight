import {
  DRIFT, chance, drift, entryAt, fullness, makeGrains, moonGrain, moonlight, project, settle, shareGrains, smoothstep, stir,
  type Arrangement, type Camera, type SkyLine, type Speck,
} from '../core/sky.ts';
import { plainPainter, webglPainter, type GrainPainter } from './skyPainter.ts';

export type Color = [number, number, number];

/** The colors of the theme that is on, from its CSS variables. */
export function themeColors(): (name: string) => Color {
  const css = getComputedStyle(document.documentElement);
  const known = new Map<string, Color>();
  return (name) => {
    let color = known.get(name);
    if (!color) {
      const hex = css.getPropertyValue(`--${name}`).trim();
      known.set(name, (color = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Color));
    }
    return color;
  };
}
export const isLight = () => getComputedStyle(document.documentElement).colorScheme === 'light';
export const mix = (a: Color, b: Color, part: number) => a.map((n, i) => n + (b[i]! - n) * part) as Color;
export const ink = ([r, g, b]: Color, alpha: number) => `rgb(${r * 255} ${g * 255} ${b * 255} / ${alpha})`;

interface Parts {
  /** The whole page. The dust may fly over all of it. */
  page: HTMLElement;
  /** Where the arrangements go. */
  stage: HTMLElement;
  /** Lines behind the grains. */
  lines: HTMLCanvasElement;
  grains: HTMLCanvasElement;
  /** One element for each label of the arrangement. */
  labels: HTMLElement;
  /** The small sheet of paper that entries rise from. */
  sheet: HTMLElement;
  onChoose: (entry: number | null) => void;
  /** A word was tapped, by its position in the list of themes. */
  onTheme: (theme: number) => void;
  /** While it plays: the day it has come to, and then null. */
  onDay: (day: number | null) => void;
}

/** After this many seconds without a touch, the picture stands still. */
const CALM = 14;

/** Moves and draws the grains. It sleeps when nothing moves and when nobody can see it. */
export class SkyEngine {
  private readonly parts: Parts;
  private readonly pen: CanvasRenderingContext2D;
  private painter: GrainPainter;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly stop = new AbortController();
  private readonly seen: IntersectionObserver;
  private onScreen = true;

  private specks: Speck[] = [];
  private grains = makeGrains(0);
  private entryOf = new Uint32Array(0);
  /** Where the grains of each entry begin. */
  private firsts: number[] = [0];
  private born: boolean[] = [];
  private now: Arrangement = { spots: [], labels: [], lines: [] };
  private before: SkyLine[] = [];
  private tints: Color[] = [];
  private day = Infinity;
  /** The thread follows the grains, which take a moment to arrive. */
  private threadDay = Infinity;
  private playing: { from: number; to: number; seconds: number; at: number } | null = null;
  private chosen: number | null = null;
  /** The entries of the chosen theme. */
  private lit: Set<number> | null = null;
  private litTheme: number | undefined;
  private pin: { x: number; y: number } | null = null;

  private frame = 0;
  private last = 0;
  private time = 0;
  private changedAt = -10;
  private touchedAt = 0;
  private skipped = false;
  private moving = true;
  private turned = { yaw: 0, pitch: 0, speed: 0, held: false };
  private sway = 0;
  private lift = 0;
  private liftGoal = 0;
  private box = { width: 0, height: 0, x: 0, y: 0, stage: { width: 0, height: 0 } };
  private colors = themeColors();

  constructor(parts: Parts) {
    this.parts = parts;
    this.pen = parts.lines.getContext('2d')!;
    this.painter = webglPainter(parts.grains) ?? plainPainter(this.pen);
    const { signal } = this.stop;
    // An iPhone can take the context away, mostly while the app is in the background, and give it back later.
    parts.grains.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.painter = plainPainter(this.pen);
      this.touch();
    }, { signal });
    parts.grains.addEventListener('webglcontextrestored', () => {
      this.painter = webglPainter(parts.grains) ?? this.painter;
      this.touch();
    }, { signal });
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    this.seen = new IntersectionObserver(([entry]) => {
      this.onScreen = entry!.isIntersecting;
      this.wake();
    });
    this.seen.observe(parts.stage);
    this.listen(signal);
    this.measure();
  }

  end(): void {
    cancelAnimationFrame(this.frame);
    this.stop.abort();
    this.seen.disconnect();
    this.painter.end();
    // Two layers of the whole screen are over 10 MB, and Safari frees them late. The next engine sets the size again.
    for (const canvas of [this.parts.lines, this.parts.grains]) canvas.width = canvas.height = 1;
  }

  /** Call when the size of the page or the stage changed. */
  measure(): void {
    const page = this.parts.page.getBoundingClientRect();
    const stage = this.parts.stage.getBoundingClientRect();
    const before = this.box;
    this.box = {
      width: page.width,
      height: page.height,
      x: stage.left - page.left + stage.width / 2,
      y: stage.top - page.top + stage.height / 2,
      stage: { width: stage.width, height: stage.height },
    };
    // The middle moved, for example because the title got longer. The dust stays where it is on the screen.
    const down = this.box.y - before.y;
    if (before.width > 0 && down !== 0) for (let i = 1; i < this.grains.at.length; i += 3) this.grains.at[i] = this.grains.at[i]! - down;
    this.wake();
  }

  /** Takes a new arrangement, and lets the grains drift there. `fit`: the same one, for another size of the screen. */
  show(specks: Speck[], next: Arrangement, tints: Color[], how: 'drift' | 'fit'): void {
    let atOnce = how === 'fit' && this.time - this.changedAt > DRIFT + 1;
    this.colors = themeColors();
    if (specks !== this.specks) {
      this.specks = specks;
      const shares = shareGrains(specks);
      this.firsts = [0];
      for (const share of shares) this.firsts.push(this.firsts.at(-1)! + share);
      this.grains = makeGrains(this.firsts.at(-1)!);
      this.entryOf = new Uint32Array(this.grains.count);
      shares.forEach((_, i) => this.entryOf.fill(i, this.firsts[i], this.firsts[i + 1]));
      this.born = specks.map(({ day }) => day <= this.day);
      this.chosen = null;
      atOnce = true;
    }
    if (how === 'drift') this.before = this.now.lines;
    this.now = next;
    this.tints = tints;
    this.aim();
    this.color();
    if (atOnce || this.still.matches) {
      settle(this.grains);
      this.changedAt = -10;
    } else if (how === 'drift') {
      // The dust leaves in a wave from one side, and each moon crumbles over a moment.
      const { at, leaves } = this.grains;
      const side = this.time * 2.4;
      const [sx, sy] = [Math.cos(side), Math.sin(side)];
      for (let i = 0; i < this.grains.count; i++) {
        const along = (at[i * 3]! * sx + at[i * 3 + 1]! * sy) / (this.box.stage.width || 1) + 0.5;
        leaves[i] = this.time + Math.max(0, along) * 0.45 + chance(i) ** 2 * 0.5;
      }
      this.changedAt = this.time;
    }
    this.touch();
  }

  /** Shows the journal as it was on a day. */
  setDay(day: number): void {
    this.day = day;
    if (this.still.matches || day < this.threadDay) this.threadDay = day;
    const { at, speed, leaves, goal, color } = this.grains;
    const sheet = this.sheetPlace();
    let changed = false;
    this.specks.forEach((speck, entry) => {
      const born = speck.day <= day;
      if (born === this.born[entry]) return;
      this.born[entry] = born;
      changed = true;
      for (let i = this.firsts[entry]!; i < this.firsts[entry + 1]!; i++) {
        leaves[i] = this.time + chance(i + 2) ** 2 * (born ? 0.5 : 0.2);
        if (!born) continue;
        // Up and out of the sheet, like breath on a cold day.
        const a = i * 3;
        at[a] = sheet.x + (chance(i) - 0.5) * 12;
        at[a + 1] = sheet.y;
        at[a + 2] = 0;
        const angle = (chance(i + 0.5) - 0.5) * 1.5;
        const force = 160 + 420 * chance(i + 0.7);
        speed[a] = Math.sin(angle) * force;
        speed[a + 1] = -Math.cos(angle) * force;
        speed[a + 2] = (chance(i + 0.9) - 0.5) * 200;
        color[i * 4 + 3] = 0;
      }
    });
    if (changed) {
      this.aim();
      this.color();
      if (this.still.matches) settle(this.grains);
      else if (goal.length > 0) this.moving = true;
    }
    this.touch();
  }

  /** Lets the journal grow from one day to another. */
  play(from: number, to: number, seconds: number): void {
    this.playing = { from, to, seconds, at: this.time };
    this.setDay(from);
  }
  pause(): void {
    this.playing = null;
  }

  /** Points out an entry, with a thread to the pin of its slip. */
  choose(entry: number | null, slip: HTMLElement | null): void {
    this.chosen = entry;
    this.pin = null;
    this.liftGoal = 0;
    if (entry !== null && slip) {
      const page = this.parts.page.getBoundingClientRect();
      const paper = slip.getBoundingClientRect();
      const top = paper.top - page.top - this.box.y;
      this.pin = { x: paper.left - page.left + paper.width - 26 - this.box.x, y: top + 14 };
      const lowest = Math.max(...this.now.spots.filter((spot) => spot.entry === entry).map((spot) => spot.y + spot.r));
      this.liftGoal = Math.max(0, lowest - top + 26);
    }
    if (this.still.matches) this.lift = this.liftGoal;
    this.color();
    this.touch();
  }

  /** Lets the entries of one theme stand out. It stays so in every arrangement. */
  light(theme: number | null, entries: number[]): void {
    this.lit = theme === null ? null : new Set(entries);
    this.litTheme = theme ?? undefined;
    this.color();
    this.touch();
  }

  private sheetPlace() {
    const page = this.parts.page.getBoundingClientRect();
    const sheet = this.parts.sheet.getBoundingClientRect();
    return { x: sheet.left + sheet.width / 2 - page.left - this.box.x, y: sheet.top + sheet.height / 2 - page.top - this.box.y };
  }

  /** Tells every grain where to go. The grains of an entry are shared by its spots. */
  private aim(): void {
    const { goal } = this.grains;
    const spots = new Map<number, Arrangement['spots']>();
    for (const spot of this.now.spots) spots.set(spot.entry, [...(spots.get(spot.entry) ?? []), spot]);
    const sheet = this.sheetPlace();
    for (const [entry, first] of this.firsts.slice(0, -1).entries()) {
      const mine = spots.get(entry) ?? [];
      const count = this.firsts[entry + 1]! - first;
      for (let i = 0; i < count; i++) {
        const spot = mine[i % mine.length];
        const a = (first + i) * 3;
        if (!spot || !this.born[entry]) {
          goal[a] = sheet.x;
          goal[a + 1] = sheet.y;
          goal[a + 2] = 0;
          continue;
        }
        const grain = moonGrain(Math.floor(i / mine.length), Math.ceil(count / mine.length), entry);
        goal[a] = spot.x + grain.x * spot.r;
        goal[a + 1] = spot.y + grain.y * spot.r;
        goal[a + 2] = spot.z + grain.z * spot.r;
      }
    }
  }

  private color(): void {
    const { colorGoal } = this.grains;
    const full = fullness(this.specks);
    const bright = this.colors('paper');
    const dark = !isLight();
    const share = new Map<number, number>();
    for (const { entry } of this.now.spots) share.set(entry, (share.get(entry) ?? 0) + 1);
    for (let i = 0; i < this.grains.count; i++) {
      const entry = this.entryOf[i]!;
      const parts = share.get(entry) ?? 1;
      const grain = moonGrain(Math.floor((i - this.firsts[entry]!) / parts), Math.ceil((this.firsts[entry + 1]! - this.firsts[entry]!) / parts), entry);
      const light = grain.dust ? 0.25 + 0.3 * chance(i) : 0.16 + 0.84 * moonlight(grain, full[entry]!);
      const picked = this.chosen === entry;
      const tint = picked && dark ? mix(this.tints[entry]!, bright, 0.5) : this.tints[entry]!;
      const seen = !this.born[entry] ? 0 : this.chosen !== null ? (picked ? 1.15 : 0.3) : !this.lit || this.lit.has(entry) ? 1 : 0.22;
      colorGoal.set(tint, i * 4);
      colorGoal[i * 4 + 3] = Math.min(1, light * seen * (0.8 + 0.2 * chance(i + 0.3)));
    }
    this.moving = true;
  }

  private touch(): void {
    this.touchedAt = this.time;
    this.moving = true;
    this.wake();
  }

  private wake(): void {
    if (this.frame || this.stop.signal.aborted || document.hidden || !this.onScreen) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (at: number): void => {
    this.frame = 0;
    if (document.hidden || !this.onScreen) return;
    const dt = Math.min(0.034, this.last ? (at - this.last) / 1000 : 0.016);
    const calm = this.time + dt - this.touchedAt;
    // The slow sway at rest needs only every other frame.
    const quiet = !this.moving && !this.turned.held && Math.abs(this.turned.speed) < 0.01 && !this.playing;
    this.frame = requestAnimationFrame(this.step);
    if (quiet && !this.skipped && !this.still.matches) {
      this.skipped = true;
      return;
    }
    this.skipped = false;
    this.last = at;
    this.time += dt;

    if (this.playing) {
      const { from, to, seconds, at: start } = this.playing;
      const part = Math.min(1, (this.time - start) / seconds);
      const day = Math.floor(from + (to - from) * part);
      if (day !== this.day) {
        this.setDay(day);
        this.parts.onDay(day);
      }
      if (part === 1) {
        this.playing = null;
        this.parts.onDay(null);
      }
    }
    if (this.threadDay < this.day) {
      const end = Math.min(this.day, this.now.lines[0]?.days?.at(-1) ?? this.day);
      this.threadDay += (end - this.threadDay) * Math.min(1, dt * 0.9) + dt;
      if (this.threadDay >= end) this.threadDay = this.day;
    }
    const moved = this.moving;
    this.moving = drift(this.grains, this.time, dt);
    const turning = this.steer(dt);
    if (!this.still.matches) this.sway += dt * 0.32 * (1 - smoothstep(CALM - 5, CALM, calm));
    this.draw(moved);
    const linesDone = this.time - this.changedAt > DRIFT * 1.2 && this.threadDay === this.day;
    if (!this.moving && !turning && !this.playing && linesDone && (this.still.matches || calm > CALM)) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  };

  /** Turns with the finger, and slowly back when it lets go. */
  private steer(dt: number): boolean {
    const { turned } = this;
    this.lift += (this.liftGoal - this.lift) * Math.min(1, dt * 5);
    if (Math.abs(this.liftGoal - this.lift) < 0.2) this.lift = this.liftGoal;
    if (turned.held) return true;
    if (this.still.matches) turned.yaw = turned.pitch = turned.speed = 0;
    turned.speed *= Math.exp(-dt * 2.5);
    turned.yaw += turned.speed * dt;
    if (Math.abs(turned.speed) < 0.4) {
      turned.yaw *= Math.exp(-dt * 1.4);
      turned.pitch *= Math.exp(-dt * 1.4);
    }
    if (Math.abs(turned.yaw) + Math.abs(turned.pitch) < 0.002) turned.yaw = turned.pitch = 0;
    return turned.yaw !== 0 || turned.pitch !== 0 || this.lift !== this.liftGoal;
  }

  private camera(): Camera {
    return {
      yaw: Math.tanh(this.turned.yaw) * 0.75 + Math.sin(this.sway) * 0.09,
      pitch: Math.tanh(this.turned.pitch) * 0.5 + Math.sin(this.sway * 0.73) * 0.05,
      lift: this.lift,
    };
  }

  private draw(moved: boolean): void {
    const { pen, box } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const canvas = this.parts.lines;
    const [width, height] = [Math.round(box.width * ratio), Math.round(box.height * ratio)];
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, box.width, box.height);
    const camera = this.camera();
    const age = this.time - this.changedAt;
    const dim = this.chosen === null ? 1 : 0.45;
    if (age < 0.4) for (const line of this.before) this.line(line, camera, (1 - age / 0.4) * dim);
    const come = smoothstep(DRIFT * 0.65, DRIFT * 1.15, age);
    if (come > 0) for (const line of this.now.lines) this.line(line, camera, come * dim);
    this.painter.draw(this.grains, camera, { width: box.width, height: box.height, ratio, x: box.x, y: box.y }, moved);
    this.tie(camera);

    for (const [i, label] of this.now.labels.entries()) {
      const element = this.parts.labels.children[i] as HTMLElement | undefined;
      if (!element) continue;
      const { x, y } = project(label.x, label.y, label.z ?? 0, camera);
      const across = { left: '0', center: '-50%', right: '-100%' }[label.align];
      element.style.transform = `translate(${(x + box.stage.width / 2).toFixed(1)}px, ${(y + box.stage.height / 2).toFixed(1)}px) translate(${across}, -50%)`;
      const quiet = this.chosen !== null || (this.lit && label.theme !== undefined && label.theme !== this.litTheme);
      element.style.opacity = come > 0.3 && label.day <= this.day ? (quiet ? '0.4' : '1') : '0';
    }
  }

  private line({ kind, points, days }: SkyLine, camera: Camera, seen: number): void {
    const { pen, box } = this;
    const day = kind === 'ring' ? this.day : this.threadDay;
    if (days && days[0]! > day) return;
    pen.beginPath();
    for (let i = 0; i < points.length; i += 3) {
      if (days && days.length > 1 && days[i / 3]! > day) break;
      const { x, y } = project(points[i]!, points[i + 1]!, points[i + 2]!, camera);
      pen.lineTo(box.x + x, box.y + y);
    }
    const [name, alpha, dash]: [string, number, number[]] = {
      thread: ['alert', 0.5, []] as [string, number, number[]],
      ring: ['text', 0.13, []] as [string, number, number[]],
      rule: ['text', 0.13, []] as [string, number, number[]],
      average: ['text', 0.4, [2, 4]] as [string, number, number[]],
      lead: ['text', 0.4, []] as [string, number, number[]],
      tonight: ['work', 0.75, [2, 3]] as [string, number, number[]],
    }[kind];
    pen.setLineDash(dash);
    pen.lineWidth = 1;
    pen.strokeStyle = ink(this.colors(name), alpha * seen);
    pen.stroke();
    pen.setLineDash([]);
  }

  /** The red thread from the chosen entry to its slip. */
  private tie(camera: Camera): void {
    const { pen, box, pin } = this;
    if (this.chosen === null || !pin) return;
    pen.strokeStyle = pen.fillStyle = ink(this.colors('alert'), 0.95);
    pen.lineWidth = 1.25;
    const spots = this.now.spots.filter(({ entry }) => entry === this.chosen);
    for (const spot of spots) {
      const at = project(spot.x, spot.y, spot.z, camera);
      const r = spot.r * at.scale + 4;
      const [x, y] = [box.x + at.x, box.y + at.y];
      const [px, py] = [box.x + pin.x, box.y + pin.y];
      pen.beginPath();
      pen.arc(x, y, r, 0, 2 * Math.PI);
      pen.stroke();
      const side = Math.atan2(py - y, px - x);
      pen.beginPath();
      pen.moveTo(x + Math.cos(side) * r, y + Math.sin(side) * r);
      pen.bezierCurveTo(x + (px - x) * 0.1, y + (py - y) * 0.7, px + 14, py - 60, px, py);
      pen.stroke();
    }
  }

  /** The theme whose word is under a finger. */
  private wordAt(x: number, y: number): number | undefined {
    return this.now.labels.find(({ theme, day }, i) => {
      const box = this.parts.labels.children[i]?.getBoundingClientRect();
      if (theme === undefined || day > this.day || !box) return false;
      return x > box.left - 14 && x < box.right + 14 && Math.abs(y - (box.top + box.height / 2)) < Math.max(11, box.height / 2);
    })?.theme;
  }

  private listen(signal: AbortSignal): void {
    const { stage } = this.parts;
    let from: { x: number; y: number; id: number; far: boolean; at: number } | null = null;
    const place = ({ clientX, clientY }: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
    };
    const on = (name: string, action: (event: PointerEvent) => void) => stage.addEventListener(name, action as EventListener, { signal });
    on('pointerdown', (event) => {
      if (from) return;
      from = { ...place(event), id: event.pointerId, far: false, at: event.timeStamp };
      // Also hears about a mouse that lets go beside the picture.
      stage.setPointerCapture(event.pointerId);
      this.turned.speed = 0;
    });
    on('pointermove', (event) => {
      if (event.pointerId !== from?.id) return;
      const { x, y } = place(event);
      const [dx, dy] = [x - from.x, y - from.y];
      if (!from.far && Math.hypot(dx, dy) < 7) return;
      const seconds = Math.max(0.004, (event.timeStamp - from.at) / 1000);
      this.turned.held = true;
      this.turned.yaw += dx * 0.0035;
      this.turned.pitch -= dy * 0.0035;
      this.turned.speed = this.turned.speed * 0.6 + ((dx * 0.0035) / seconds) * 0.4;
      if (!this.still.matches) stir(this.grains, x, y + this.lift, dx * 13, dy * 13);
      from = { ...from, x, y, far: true, at: event.timeStamp };
      this.touch();
    });
    const release = (event: PointerEvent) => {
      if (event.pointerId !== from?.id) return;
      const tap = !from.far && event.type === 'pointerup';
      if (event.timeStamp - from.at > 80) this.turned.speed = 0;
      this.turned.held = false;
      from = null;
      this.touch();
      if (!tap) return;
      const { x, y } = place(event);
      const near = (reach: number) => entryAt(this.now.spots, this.camera(), x, y, (entry) => this.born[entry]!, reach);
      const word = near(4) === null ? this.wordAt(event.clientX, event.clientY) : undefined;
      if (word !== undefined) this.parts.onTheme(word);
      else this.parts.onChoose(near(26));
    };
    on('pointerup', release);
    on('pointercancel', release);
  }
}
