import { chance, makeGrains, makeLoose, project, scatter, smoothstep, type Camera, type Finger } from '../core/grains.ts';
import { seats, shapeOf, slope, valueAt, type Seat, type Shape, type Wave } from '../core/wave.ts';
import { isLight, mix, onLook, themeColors } from './colors.ts';
import { plainPainter, webglPainter, type Frame, type GrainPainter } from './grainPainter.ts';

interface Parts {
  /** Where the wave is. A finger or a mouse moves over it. */
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  /** The fine line at the chosen day. */
  mark: HTMLElement;
  /** One element for the name of each peak. */
  names: HTMLElement;
  onChoose: (moment: number) => void;
  onOpen: (moment: number) => void;
}

const ROWS = 19;
const COUNT = 7000;
/** How high the highest peak is, as a part of the stage. */
const HIGH = 0.52;
/** Without WebGL, every grain costs more. */
const FEW = { rows: 11, count: 1500 };
/** After this many seconds without a touch, the breathing comes to rest. */
const CALM = 13;
/** At rest, at most this many pictures a second. */
const SLOW = 1 / 30;

const engines = new WeakMap<Element, WaveEngine>();
/** The engine that draws on this stage. */
export const waveOn = (stage: Element): WaveEngine | undefined => engines.get(stage);

/** Moves and draws the wave. It sleeps when nobody can see it. */
export class WaveEngine {
  private readonly parts: Parts;
  private painter: GrainPainter | null = null;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly stop = new AbortController();
  private readonly seen: IntersectionObserver;
  private readonly sized: ResizeObserver;
  private onScreen = true;

  private wave: Wave = { moments: [], span: 0, peaks: [], calm: true };
  private shape: Shape = shapeOf(this.wave);
  private seats: Seat[] = [];
  private grains = makeGrains(0);
  private loose = makeLoose(0);
  /** For each grain: the place of its row, how high it stands there, and how far it strays. */
  private home = new Float32Array(0);
  /** How visible each grain is, before the light of the chosen day. */
  private light = new Float32Array(0);
  private chosen = 0;
  /** Where the light is. It glides to the chosen day. */
  private lit = 0.5;

  private frame = 0;
  private last = 0;
  private time = 0;
  private touchedAt = 0;
  /** Goes on more slowly before it stands still. */
  private breath = 0;
  private moving = false;
  private grown = 1;
  /** The newest day is still on its way as dust, and then it lands. */
  private waiting = false;
  private landed = -10;
  private readonly finger: Finger & { on: boolean } = { x: 0, y: 0, vx: 0, vy: 0, force: 0, on: false };
  private readonly camera: Camera = { yaw: 0, pitch: 0 };
  private lean = 0;
  /** How wide each name is. Asking the browser every time would be slow. */
  private widths: number[] = [];
  private size: Frame = { width: 0, height: 0, ratio: 1, x: 0, y: 0 };

  constructor(parts: Parts) {
    this.parts = parts;
    engines.set(parts.stage, this);
    this.prepare();
    const { signal } = this.stop;
    signal.addEventListener('abort', onLook(() => {
      this.color();
      this.touch();
    }));
    // An iPhone can take the graphics away while the app is in the background, and give them back later.
    parts.canvas.addEventListener('webglcontextlost', () => (this.painter = null), { signal });
    parts.canvas.addEventListener('webglcontextrestored', () => {
      this.prepare();
      this.touch();
    }, { signal });
    document.addEventListener('visibilitychange', () => this.touch(), { signal });
    // It breathes again when the page moves.
    window.addEventListener('scroll', () => this.touch(), { passive: true, signal });
    this.seen = new IntersectionObserver(([entry]) => {
      this.onScreen = entry!.isIntersecting;
      this.touch();
    });
    this.seen.observe(parts.stage);
    this.sized = new ResizeObserver(() => this.measure());
    this.sized.observe(parts.stage);
    this.listen(signal);
  }

  end(): void {
    cancelAnimationFrame(this.frame);
    this.stop.abort();
    this.seen.disconnect();
    this.sized.disconnect();
    this.painter?.end();
    engines.delete(this.parts.stage);
  }

  private prepare(): void {
    const { canvas } = this.parts;
    this.painter = webglPainter(canvas, () => (isLight() ? 0 : 0.55));
    if (this.painter) return;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    const plain = plainPainter(pen);
    this.painter = {
      draw: (grains, camera, size) => {
        [canvas.width, canvas.height] = [Math.round(size.width * size.ratio), Math.round(size.height * size.ratio)];
        pen.scale(size.ratio, size.ratio);
        plain.draw(grains, camera, size);
      },
      end: plain.end,
    };
  }

  /** `grow`: it rises from a flat line once. */
  show(wave: Wave, chosen: number, { grow = false, waiting = false } = {}): void {
    this.wave = wave;
    this.shape = shapeOf(wave);
    this.chosen = chosen;
    this.lit = this.shape.places[chosen] ?? 0.5;
    this.waiting = waiting;
    this.grown = grow && !this.still.matches ? 0 : 1;
    const plain = !this.parts.canvas.getContext('webgl');
    const count = plain ? FEW.count : COUNT;
    this.seats = seats(this.shape, count, plain ? FEW.rows : ROWS);
    this.grains = makeGrains(count);
    this.loose = makeLoose(count);
    this.home = new Float32Array(count * 4);
    this.light = new Float32Array(count);
    this.measure();
  }

  choose(moment: number): void {
    this.chosen = moment;
    if (this.still.matches) this.lit = this.shape.places[moment] ?? 0.5;
    this.touch();
  }

  /** The dust of a saved page has come. */
  land(): void {
    if (!this.waiting) return;
    this.waiting = false;
    this.landed = this.time;
    this.color();
    this.touch();
  }

  /** Where the newest day is on the stage, one place for each grain of dust. */
  landing(count: number): { x: number; y: number; color: number[] }[] {
    const mine = this.seats.flatMap((seat, i) => (this.isNewest(seat.place) ? [i] : []));
    if (mine.length === 0) return [];
    this.place();
    return Array.from({ length: count }, (_, n) => {
      const i = mine[n % mine.length]!;
      const a = i * 3;
      const { at, color } = this.grains;
      const { x, y } = project(at[a]!, at[a + 1]!, at[a + 2]!, this.camera);
      return { x: this.size.x + x, y: this.size.y + y, color: [...color.slice(i * 4, i * 4 + 3), this.light[i]!] };
    });
  }

  private isNewest(place: number): boolean {
    return Math.abs(place - (this.shape.places.at(-1) ?? 0.5)) < 0.055;
  }

  private measure(): void {
    const { width, height } = this.parts.stage.getBoundingClientRect();
    if (width === 0) return;
    this.widths = [];
    this.size = { width, height, ratio: Math.min(2, devicePixelRatio || 1), x: width / 2, y: height * 0.73 };
    const long = width - 34;
    const deep = Math.min(82, height * 0.27);
    const high = height * HIGH;
    this.seats.forEach(({ place, row }, i) => {
      // A few fly loose around it.
      const stray = chance(i + 0.17) > 0.965 ? 1 : 0;
      const rises = valueAt(this.shape.height, place);
      this.home[i * 4] = (place - 0.5) * long + (chance(i + 0.4) - 0.5) * (1 + stray * 16);
      this.home[i * 4 + 1] = rises * high * slope(row) + stray * chance(i + 0.9) ** 2 * 60 * (0.3 + rises);
      this.home[i * 4 + 2] = row * deep + (chance(i + 0.6) - 0.5) * (3 + stray * 50);
      this.home[i * 4 + 3] = (chance(i + 0.3) - 0.5) * 1.6;
      this.light[i] = (0.4 + 0.2 * (row + 1) * 0.5 + 0.55 * rises * slope(row)) * (0.62 + 0.38 * chance(i + 0.5)) * (stray ? 0.7 : 1);
    });
    this.color();
    this.touch();
    // At once, so that nothing flashes.
    this.draw();
  }

  /** Heavier to one color, lighter to the other, and where little changed neither. */
  private color(): void {
    const css = themeColors();
    const light = isLight();
    const none = mix(css('bg'), css('text'), light ? 0.5 : 0.82);
    const [heavy, bright] = [css('m1'), css('m4')].map((one) => (light ? one : mix(one, css('text'), 0.12)));
    const { color } = this.grains;
    this.seats.forEach(({ place }, i) => {
      const way = valueAt(this.shape.lean, place);
      const tint = mix(none, way < 0 ? heavy! : bright!, Math.min(1, Math.abs(way) * 1.7));
      color.set(tint, i * 4);
    });
    this.shine();
  }

  /** The chosen day is a little brighter. */
  private shine(): void {
    const { color } = this.grains;
    const base = isLight() ? 1.5 : 1.15;
    for (let i = 0; i < this.seats.length; i++) {
      const { place } = this.seats[i]!;
      const near = Math.exp(-(((place - this.lit) / 0.024) ** 2));
      const here = this.waiting && this.isNewest(place) ? 0 : 1;
      color[i * 4 + 3] = Math.min(1, this.light[i]! * base * (1 + near * 0.9)) * here;
    }
  }

  private touch(): void {
    this.touchedAt = this.time;
    this.wake();
  }

  private wake(): void {
    if (this.frame || this.stop.signal.aborted || document.hidden || !this.onScreen) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (now: number): void => {
    this.frame = 0;
    if (document.hidden || !this.onScreen) return;
    const { finger, still } = this;
    const quiet = !this.moving && !finger.on && finger.force < 0.01 && this.grown === 1 && this.time - this.landed > 1.5;
    const passed = this.last ? (now - this.last) / 1000 : 0.016;
    if (quiet && !still.matches && this.last && passed < SLOW - 0.004) {
      this.frame = requestAnimationFrame(this.step);
      return;
    }
    const dt = Math.min(0.04, passed);
    this.last = now;
    this.time += dt;
    const calm = this.time - this.touchedAt;
    if (!still.matches) this.breath += dt * (1 - smoothstep(CALM - 6, CALM, calm));
    this.grown = Math.min(1, this.grown + dt / 1.1);

    finger.force += ((finger.on && !still.matches ? 1 : 0) - finger.force) * Math.min(1, dt * (finger.on ? 14 : 7));
    finger.vx *= Math.exp(-dt * 9);
    finger.vy *= Math.exp(-dt * 9);
    const lean = finger.on && !still.matches ? finger.x / Math.max(1, this.size.width) : 0;
    this.lean += (lean - this.lean) * Math.min(1, dt * 3);

    const goal = this.shape.places[this.chosen] ?? 0.5;
    const away = goal - this.lit;
    if (away !== 0) {
      this.lit = Math.abs(away) < 0.001 ? goal : this.lit + away * Math.min(1, dt * 13);
      this.shine();
    }
    this.place();
    this.moving = scatter(this.grains, this.loose, finger, this.camera, dt);
    this.draw();
    const settled = !this.moving && !finger.on && finger.force < 0.01 && this.lit === goal && this.grown === 1;
    if (settled && (still.matches || calm > CALM)) return;
    this.frame = requestAnimationFrame(this.step);
  };

  /** Puts every grain where it belongs now. */
  private place(): void {
    const { grains, home, seats: all, breath } = this;
    this.camera.yaw = -0.2 + Math.sin(breath * 0.21) * 0.05 - this.lean * 0.16;
    this.camera.pitch = 0.5 + Math.sin(breath * 0.16 + 1) * 0.03;
    const since = this.time - this.landed;
    // The newest one rocks a little when it has landed.
    const rock = since < 1.5 ? 0.22 * Math.sin(since * 7) * Math.exp(-since * 3.2) : 0;
    const newest = this.shape.places.at(-1) ?? 0.5;
    for (let i = 0; i < all.length; i++) {
      const { place } = all[i]!;
      const [h, a] = [i * 4, i * 3];
      const x = home[h]!;
      const z = home[h + 2]!;
      const up = this.grown === 1 ? 1 : smoothstep(place * 0.45, place * 0.45 + 0.55, this.grown);
      const breathing = 1 + 0.045 * Math.sin(breath * 1.1 + place * 9) + (rock ? rock * Math.exp(-(((place - newest) / 0.04) ** 2)) : 0);
      const swell = 3.4 * Math.sin(x * 0.036 + z * 0.03 + breath * 0.62) + 2.6 * Math.sin(x * 0.017 - z * 0.045 - breath * 0.43);
      grains.at[a] = x;
      grains.at[a + 1] = -home[h + 1]! * up * breathing - swell + home[h + 3]!;
      grains.at[a + 2] = z;
    }
  }

  /** Draws it now, so that a copy can be made. The browser forgets a picture made with WebGL once it was shown. */
  redraw(): void {
    this.draw();
  }

  private draw(): void {
    const { grains, loose, size, camera } = this;
    if (size.width === 0) return;
    if (this.moving) for (let i = 0; i < grains.at.length; i++) grains.at[i] = grains.at[i]! + loose.off[i]!;
    else if (this.last === 0) this.place();
    this.painter?.draw(grains, camera, size);
    const { mark, names } = this.parts;
    const top = this.ridge(this.lit);
    mark.style.transform = `translate(${top.x.toFixed(1)}px, ${(top.y - 8).toFixed(1)}px)`;
    mark.style.height = `${(this.ridge(this.lit, 0).y - top.y + 16).toFixed(1)}px`;
    const shown = this.wave.peaks.flatMap((peak, i) => {
      const name = names.children[i] as HTMLElement | undefined;
      const at = this.ridge(this.shape.places[this.wave.moments.indexOf(peak)]!);
      return name ? [{ name, ...at, half: (this.widths[i] ??= name.offsetWidth) / 2 }] : [];
    }).sort((a, b) => a.x - b.x);
    // Names make room for each other, and stay inside.
    shown.forEach((one, i) => {
      const before = shown[i - 1];
      if (before) {
        const over = before.x + before.half + one.half + 4 - one.x;
        if (over > 0) [before.x, one.x] = [before.x - over / 2, one.x + over / 2];
      }
    });
    for (const { name, x, y, half } of shown) {
      const inside = Math.max(half + 6, Math.min(size.width - half - 6, x));
      name.style.transform = `translate(${(inside - half).toFixed(1)}px, ${(y - 46).toFixed(1)}px)`;
      name.style.opacity = String(smoothstep(0.75, 1, this.grown));
    }
  }

  /** The top of the wave at a place along it, on the stage. */
  private ridge(place: number, part = 1): { x: number; y: number } {
    const { size, camera } = this;
    const at = project((place - 0.5) * (size.width - 34), -valueAt(this.shape.height, place) * size.height * HIGH * part, 0, camera);
    return { x: size.x + at.x, y: size.y + at.y };
  }

  /** The day under a finger. A high one is easier to hit than a low one beside it. */
  private momentAt(x: number): number {
    let best = 0;
    let least = Infinity;
    this.shape.places.forEach((place, i) => {
      const away = Math.abs(this.ridge(place).x - x) - 7 * this.wave.moments[i]!.height;
      if (away < least) [best, least] = [i, away];
    });
    return best;
  }

  private listen(signal: AbortSignal): void {
    const { stage } = this.parts;
    const { finger } = this;
    let from: { x: number; y: number; at: number; far: boolean; before: number } | null = null;
    let at = 0;
    const on = (name: string, action: (event: PointerEvent) => void) => stage.addEventListener(name, action as EventListener, { signal });
    const move = (event: PointerEvent, fresh: boolean) => {
      const box = stage.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left - this.size.x, event.clientY - box.top - this.size.y];
      const seconds = Math.max(0.008, (event.timeStamp - at) / 1000);
      if (!fresh && seconds < 0.2) {
        finger.vx += ((x - finger.x) / seconds - finger.vx) * 0.5;
        finger.vy += ((y - finger.y) / seconds - finger.vy) * 0.5;
      }
      at = event.timeStamp;
      [finger.x, finger.y] = [x, y];
      finger.on = true;
      this.touch();
      const moment = this.momentAt(event.clientX - box.left);
      if (moment !== this.chosen && this.wave.moments.length > 0) this.parts.onChoose(moment);
    };
    const leave = () => {
      finger.on = false;
      from = null;
      this.touch();
    };
    on('pointerdown', (event) => {
      if (!event.isPrimary || (event.target as Element).closest('button')) return;
      from = { x: event.clientX, y: event.clientY, at: event.timeStamp, far: false, before: this.chosen };
      move(event, true);
    });
    on('pointermove', (event) => {
      if (!event.isPrimary) return;
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 8) from.far = true;
      move(event, !finger.on);
    });
    on('pointerup', (event) => {
      // A tap opens the day that is shown. A tap somewhere else shows that day first.
      const tap = from && !from.far && event.timeStamp - from.at < 500 && (event.pointerType === 'mouse' || from.before === this.chosen);
      if (event.pointerType !== 'mouse') leave();
      from = null;
      if (tap) this.parts.onOpen(this.chosen);
    });
    on('pointerleave', leave);
    on('pointercancel', leave);
  }
}
