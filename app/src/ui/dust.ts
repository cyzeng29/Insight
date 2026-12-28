import { airTime, cloudAt, DUST, flight, gustAt, letsGo, wrapLines, type Gust, type Point } from '../core/dust.ts';
import { chance, DISTANCE, makeGrains, onDisc, smoothstep } from '../core/grains.ts';
import { ink as css, isLight, themeColors, type Color } from './colors.ts';
import { plainPainter, webglPainter, type Frame, type GrainPainter } from './grainPainter.ts';
import { waveOn } from './waveEngine.ts';

/** The entry that is still on its way to the wave, and the one that has just landed. */
let state: { coming?: string; landed?: string } = {};
const watchers = new Set<() => void>();
export const dustState = () => state;
export function watchDust(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}
function tell(next: typeof state): void {
  state = next;
  for (const watcher of watchers) watcher();
}

let running: { stop: () => void } | null = null;
/** Ends it at once. The new part of the wave is then simply there. */
export const stopDust = () => running?.stop();

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const visible = (element: Element | null | undefined) => !!element?.getClientRects().length;
const seen = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find(visible);

/**
 * Takes a picture of the page that is being written on, and puts it over the screen. Call it after the entry was saved
 * and before leaving the page. Returns what lets it crumble, or null when nothing should move.
 */
export function liftPage(entryId: string): (() => void) | null {
  stopDust();
  const paper = seen('.writing .notebook');
  if (!paper || still() || document.hidden) return null;
  const veil = document.createElement('div');
  const sheet = document.createElement('canvas');
  const grains = document.createElement('canvas');
  const all = [veil, sheet, grains];
  try {
    all.forEach((element, i) => {
      element.className = ['dust-veil', 'dust', 'dust'][i]!;
      element.setAttribute('aria-hidden', 'true');
      document.body.append(element);
    });
    // The same light as behind every page, or it would jump.
    const [light, page] = [getComputedStyle(document.body, '::before').backgroundImage, getComputedStyle(document.documentElement).backgroundColor];
    Object.assign(veil.style, { backgroundImage: light, backgroundColor: page });
    const crumble = new Dust(entryId, paper, veil, sheet, grains);
    return () => crumble.start();
  } catch (error) {
    // Only decoration. The entry is saved.
    console.error('The page could not turn to dust', error);
    for (const element of all) element.remove();
    return null;
  }
}

const HERE: Point = { x: 0, y: 0 };
/** About how large the bits are that the paper falls into. */
const BIT = 2.4;
const MOST = { ink: 4000, paper: 5000 };

class Dust {
  private readonly pen: CanvasRenderingContext2D;
  private painter: GrainPainter | null = null;
  private readonly size: Frame;
  private readonly origin: Point;
  private plain: CanvasRenderingContext2D | null = null;
  private count = 0;
  private grains = makeGrains(0);
  /** For each grain: where it starts, its place at the goal, and when it goes. */
  private from = new Float32Array(0);
  private place = new Float32Array(0);
  private leaves = new Float32Array(0);
  private tint = new Float32Array(0);
  private gusts: Gust[] = [];
  /** The bits of paper that are left, the last to go first. */
  private readonly bits: { x: number; y: number; at: number }[] = [];
  private readonly colors: { lit: Color; spark: Color };
  private readonly quit = new AbortController();

  private time = 0;
  private last = 0;
  private frame = 0;
  /** The newest part of the wave, or else the Journal in the dock. */
  private goal: { element: Element; wave: boolean } | null = null;
  private center: Point;
  /** Its colors and how visible it is on the wave, four numbers for each grain. */
  private arrives: Float32Array | null = null;

  constructor(
    private readonly entryId: string,
    paper: HTMLElement,
    private readonly veil: HTMLElement,
    private readonly sheet: HTMLCanvasElement,
    private readonly canvas: HTMLCanvasElement,
  ) {
    const box = sheet.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 3);
    this.origin = { x: box.left, y: box.top };
    this.size = { width: box.width, height: box.height, ratio, x: 0, y: 0 };
    this.center = { x: box.width * 0.55, y: box.height * 0.8 };
    const color = themeColors();
    this.colors = {
      lit: color('text'),
      spark: color('work'),
    };

    sheet.width = Math.round(box.width * ratio);
    sheet.height = Math.round(box.height * ratio);
    this.pen = sheet.getContext('2d')!;
    this.pen.scale(ratio, ratio);
    drawPage(this.pen, paper, this.origin);
  }

  /** Breaks the picture into grains. This takes a moment, so the screen below is shown first. */
  private prepare(): void {
    const { width, height } = this.size;
    // A small copy to read the ink from.
    const copy = document.createElement('canvas');
    copy.width = Math.round(width);
    copy.height = Math.round(height);
    const reader = copy.getContext('2d', { willReadFrequently: true })!;
    reader.drawImage(this.sheet, 0, 0, copy.width, copy.height);
    const pixels = reader.getImageData(0, 0, copy.width, copy.height).data;

    const painter = webglPainter(this.canvas);
    this.painter = painter ?? plainPainter(this.plainPen());
    const starts = this.pick(pixels, copy.width, copy.height, painter ? 1 : 0.35);
    this.count = starts.length;
    this.grains = makeGrains(this.count);
    this.from = new Float32Array(this.count * 2);
    this.place = new Float32Array(this.count * 2);
    this.tint = new Float32Array(this.count * 3);
    this.leaves = new Float32Array(this.count);
    this.gusts = starts.map(gustAt);
    starts.forEach(({ x, y, at }, i) => {
      this.from.set([x, y], i * 2);
      this.tint.set([pixels[at]! / 255, pixels[at + 1]! / 255, pixels[at + 2]! / 255], i * 3);
      this.leaves[i] = letsGo(x / width, y / height, i);
    });
    // Mixed, so that ink and paper end up everywhere.
    for (let i = 0; i < this.count; i++) {
      const { x, y } = onDisc((i * 7919) % this.count, this.count);
      this.place.set([x, y], i * 2);
    }
    this.pen.globalCompositeOperation = 'destination-out';
    this.pen.fillStyle = '#000';
    // Every pixel under a bit counts, so that nothing of a letter or an edge stays behind.
    const filled = (left: number, top: number) => {
      for (let y = Math.floor(top); y <= Math.min(copy.height - 1, top + BIT); y++) {
        for (let x = Math.floor(left); x <= Math.min(copy.width - 1, left + BIT); x++) if (pixels[(y * copy.width + x) * 4 + 3]! > 0) return true;
      }
      return false;
    };
    for (let i = 0, y = 0; y < height; y += BIT) {
      for (let x = 0; x < width; x += BIT, i++) {
        if (!filled(x, y)) continue;
        this.bits.push({ x, y, at: letsGo(x / width, y / height, i) });
      }
    }
    this.bits.sort((a, b) => b.at - a.at);
  }

  /** Without WebGL. */
  private plainPen(): CanvasRenderingContext2D {
    const pen = this.canvas.getContext('2d');
    if (!pen) throw new Error('There is nothing to draw with');
    this.plain = pen;
    this.canvas.width = this.size.width * this.size.ratio;
    this.canvas.height = this.size.height * this.size.ratio;
    pen.scale(this.size.ratio, this.size.ratio);
    return pen;
  }

  /** Chooses the grains: most of the ink, and some of the glass, which is what can be seen through. */
  private pick(pixels: Uint8ClampedArray, width: number, height: number, part: number) {
    // White glass is less clear than dark glass, so it takes more to be a letter there.
    const letter = isLight() ? 225 : 150;
    const [ink, blank]: { x: number; y: number; at: number }[][] = [[], []];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        if (pixels[at + 3]! >= letter) ink!.push({ x: x + 0.5, y: y + 0.5, at });
        else if (pixels[at + 3]! > 0 && chance(at) < 0.12) blank!.push({ x: x + chance(at + 1), y: y + chance(at + 2), at });
      }
    }
    const some = (all: typeof ink, most: number) => {
      const step = Math.max(1, all!.length / (most * part));
      return Array.from({ length: Math.floor(all!.length / step) }, (_, i) => all![Math.floor(i * step)]!);
    };
    return [...some(blank!, MOST.paper), ...some(ink!, MOST.ink)];
  }

  start(): void {
    running = { stop: () => this.end(true) };
    tell({ coming: this.entryId });
    const { signal } = this.quit;
    // Any touch goes to the screen below, and ends this.
    for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, stopDust, { capture: true, passive: true, signal });
    document.addEventListener('visibilitychange', stopDust, { signal });
    // A phone that is turned has another screen below. A keyboard that closes only changes the height.
    const wide = innerWidth;
    window.addEventListener('resize', () => innerWidth !== wide && stopDust(), { signal });
    this.canvas.addEventListener('webglcontextlost', stopDust, { signal });
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (now: number) => {
    if (!this.painter) {
      try {
        this.prepare();
      } catch (error) {
        console.error('The page could not turn to dust', error);
        return this.end(true);
      }
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.step);
      return;
    }
    // A phone that was busy for a moment goes on where it was.
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    try {
      this.aim(dt);
      this.draw();
    } catch (error) {
      console.error('The dust stopped', error);
      return this.end(true);
    }
    if (this.time >= DUST.ends) this.end(false);
    else this.frame = requestAnimationFrame(this.step);
  };

  /** Finds out where to go. The screen below may still be loading. */
  private aim(dt: number): void {
    if (!this.goal && this.time < 0.7) {
      const stage = seen(`[data-newest~="${this.entryId}"]`);
      if (stage) this.useWave(stage);
    }
    if (!this.goal && this.time >= 0.7) {
      const icon = seen('.dock [aria-label="Journal"] svg');
      if (icon) this.goal = { element: icon, wave: false };
    }
    const { width, height } = this.size;
    let to = this.center;
    if (this.goal && visible(this.goal.element)) {
      const box = this.goal.element.getBoundingClientRect();
      // The wave has a place for each grain, seen from its corner.
      const half = this.goal.wave ? 0 : box.width / 2;
      to = { x: box.left + half - this.origin.x, y: box.top + half - this.origin.y };
    } else if (this.time > 0.7) {
      // Nowhere to go on this screen: down, to where the journal is.
      to = { x: width * 0.6, y: height + 60 };
    }
    const near = this.goal && (this.goal.wave || this.time > 1.2) ? 1 : 1 - Math.exp(-dt * 9);
    this.center = { x: this.center.x + (to.x - this.center.x) * near, y: this.center.y + (to.y - this.center.y) * near };
  }

  /** The wave may be below the edge or behind the dock. The page moves to it while nobody can see that. */
  private useWave(stage: HTMLElement): void {
    const places = waveOn(stage)?.landing(this.count) ?? [];
    if (places.length === 0) return;
    const dock = seen('.dock')?.getBoundingClientRect().top ?? innerHeight;
    const hidden = stage.closest('.wave')!.getBoundingClientRect().bottom + 12 - dock;
    if (hidden > 0) window.scrollTo(0, window.scrollY + hidden);
    const box = stage.getBoundingClientRect();
    if (box.bottom > dock + 40 || box.top < 0) return;
    this.goal = { element: stage, wave: true };
    this.arrives = new Float32Array(this.count * 4);
    places.forEach(({ x, y, color }, i) => {
      this.place.set([x, y], i * 2);
      this.arrives!.set(color, i * 4);
    });
  }

  private draw(): void {
    const { time, grains, colors } = this;
    // Round holes of different sizes, each large enough for its place in the grid.
    this.pen.beginPath();
    while (this.bits.length > 0 && this.bits.at(-1)!.at <= time) {
      const { x, y } = this.bits.pop()!;
      const radius = BIT * (0.72 + 0.5 * chance(x * 3 + y) ** 2);
      this.pen.moveTo(x + BIT / 2 + radius, y + BIT / 2);
      this.pen.arc(x + BIT / 2, y + BIT / 2, radius, 0, 7);
    }
    this.pen.fill();
    this.veil.style.opacity = String(1 - smoothstep(...DUST.clears, time));

    const onWave = this.arrives;
    const radius = onWave ? 1 : cloudAt(time, 5);
    const leaving = !this.goal ? 1 - smoothstep(1.2, 1.7, time) : onWave ? 1 : 1 - smoothstep(DUST.ends - 0.1, DUST.ends, time);
    for (let i = 0; i < this.count; i++) {
      const part = (time - this.leaves[i]!) / airTime(i);
      if (part <= 0) continue;
      const own = { x: this.place[i * 2]! * radius, y: this.place[i * 2 + 1]! * radius };
      const start = { x: this.from[i * 2]!, y: this.from[i * 2 + 1]! };
      // Into the wave each grain goes straight to its place, and into the dock all of them together.
      const goal = onWave ? { x: this.center.x + own.x, y: this.center.y + own.y } : this.center;
      const { x, y } = flight(start, this.gusts[i]!, goal, onWave ? HERE : own, part);
      // Loose flakes are larger. The painter makes what is nearer larger, so they come nearer.
      const scale = 1 + (1 - smoothstep(0.3, 0.95, part)) * 0.38 * chance(i + 0.3);
      grains.at.set([x / scale, y / scale, DISTANCE - DISTANCE / scale], i * 3);
      const glow = smoothstep(0, 0.35, part);
      const done = smoothstep(0.45, 1, part);
      for (let c = 0; c < 3; c++) {
        const air = this.tint[i * 3 + c]! + ((i % 3 === 0 ? colors.spark : colors.lit)[c]! - this.tint[i * 3 + c]!) * glow;
        grains.color[i * 4 + c] = onWave ? air + (onWave[i * 4 + c]! - air) * done : air;
      }
      const air = 0.9 - 0.25 * Math.sin(Math.PI * Math.min(1, part));
      // Many more grains arrive than the wave has there, so most of them go out as they land.
      const stays = onWave ? (i < 700 ? onWave[i * 4 + 3]! : 0) : air;
      grains.color[i * 4 + 3] = leaving * (air + (stays - air) * done);
    }
    this.plain?.clearRect(0, 0, this.size.width, this.size.height);
    this.painter!.draw(grains, { yaw: 0, pitch: 0 }, this.size);
  }

  private end(early: boolean): void {
    if (this.quit.signal.aborted) return;
    this.quit.abort();
    running = null;
    cancelAnimationFrame(this.frame);
    tell({ landed: early ? undefined : this.entryId });
    if (!early && this.goal && !this.goal.wave) this.goal.element.classList.add('has-caught');
    const caught = this.goal?.element;
    setTimeout(() => {
      caught?.classList.remove('has-caught');
      if (state.landed === this.entryId) tell({});
    }, 1000);
    this.veil.remove();
    for (const canvas of [this.sheet, this.canvas]) canvas.classList.add('is-over');
    setTimeout(() => {
      this.painter?.end();
      this.canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
      this.sheet.remove();
      this.canvas.remove();
    }, 160);
  }
}

/** Draws the title and the page with all its words, where they are on the screen. */
function drawPage(pen: CanvasRenderingContext2D, paper: HTMLElement, origin: Point): void {
  const box = paper.getBoundingClientRect();
  const [left, top] = [box.left - origin.x, box.top - origin.y];
  // The same glass as in glass.css.
  const sheen: Color = isLight() ? [1, 1, 1] : themeColors()('text');
  const [wide, tall] = [box.width / 2 + box.height * 0.29, box.height / 2 + box.width * 0.29];
  const glass = pen.createLinearGradient(left + box.width / 2 - wide * 0.5, top + box.height / 2 - tall, left + box.width / 2 + wide * 0.5, top + box.height / 2 + tall);
  const styles = getComputedStyle(document.documentElement);
  for (const [at, name] of [[0, '--lit'], [0.42, '--dim'], [1, '--low']] as const) glass.addColorStop(at, css(sheen, parseFloat(styles.getPropertyValue(name)) / 100));
  pen.fillStyle = glass;
  pen.beginPath();
  pen.roundRect(left, top, box.width, box.height, parseFloat(getComputedStyle(paper).borderTopLeftRadius) || 0);
  pen.fill();
  pen.strokeStyle = css(sheen, 0.13);
  pen.stroke();

  const area = paper.querySelector('textarea')!;
  const style = getComputedStyle(area);
  const row = parseFloat(style.lineHeight);
  const field = area.getBoundingClientRect();
  for (const element of [...(paper.closest('main')?.querySelectorAll('h1') ?? []), ...paper.querySelectorAll('.eyebrow, .question, .sources')]) drawWords(pen, element, origin);

  // What is typed has no place in the document, so its lines are found again.
  pen.save();
  pen.beginPath();
  pen.rect(field.left - origin.x, field.top - origin.y, field.width, field.height);
  pen.clip();
  pen.font = fontOf(style);
  pen.fillStyle = style.color;
  const [before, after] = [parseFloat(style.paddingLeft), parseFloat(style.paddingRight)];
  const { fontBoundingBoxAscent, fontBoundingBoxDescent } = pen.measureText('x');
  // Whole pixels, as browsers do it.
  const [up, down] = [Math.round(fontBoundingBoxAscent), Math.round(fontBoundingBoxDescent)];
  const widths = new Map<string, number>();
  const measure = (text: string) => {
    const known = widths.get(text) ?? pen.measureText(text).width;
    widths.set(text, known);
    return known;
  };
  const first = field.top - origin.y - area.scrollTop + Math.floor((row - up - down) / 2) + up;
  wrapLines(area.value.slice(0, 20_000), area.clientWidth - before - after, measure).forEach((line, i) => {
    const y = first + i * row;
    if (y > -row && y < field.bottom - origin.y + row) pen.fillText(line.trimEnd(), field.left - origin.x + before, y);
  });
  pen.restore();
}

const fontOf = ({ fontStyle, fontWeight, fontSize, fontFamily }: CSSStyleDeclaration) => `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;

/** Draws the words of an element, each where the browser put it. */
function drawWords(pen: CanvasRenderingContext2D, element: Element, origin: Point): void {
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    const node = texts.currentNode as Text;
    const style = getComputedStyle(node.parentElement!);
    pen.font = fontOf(style);
    pen.fillStyle = style.color;
    if ('letterSpacing' in pen) pen.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const up = Math.round(pen.measureText('x').fontBoundingBoxAscent);
    for (const word of node.data.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const box = range.getBoundingClientRect();
      pen.fillText(style.textTransform === 'uppercase' ? word[0].toUpperCase() : word[0], box.left - origin.x, box.top - origin.y + up);
    }
  }
  if ('letterSpacing' in pen) pen.letterSpacing = '0px';
}
