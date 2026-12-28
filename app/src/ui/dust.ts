import { airTime, DUST, flight, gustAt, letsGo, moonAt, moonPlace, wrapLines, type Gust, type Point } from '../core/dust.ts';
import { chance, makeGrains, smoothstep } from '../core/sky.ts';
import { ink as css, isLight, mix, themeColors, type Color } from './skyEngine.ts';
import { plainPainter, webglPainter, type GrainPainter } from './skyPainter.ts';

/** The entry whose moon is still on its way, and the one that has just landed. */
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
/** Ends it at once. The new moon is then simply there. */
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
    const crumble = new Dust(entryId, paper, veil, sheet, grains);
    return () => crumble.start();
  } catch (error) {
    // Only decoration. The entry is saved.
    console.error('The page could not turn to dust', error);
    for (const element of all) element.remove();
    return null;
  }
}

/** About how large the bits are that the paper falls into. */
const BIT = 2.4;
const MOST = { ink: 4000, paper: 5000 };

class Dust {
  private readonly pen: CanvasRenderingContext2D;
  private painter: GrainPainter | null = null;
  private readonly size: { width: number; height: number; ratio: number; x: number; y: number };
  private readonly origin: Point;
  private plain: CanvasRenderingContext2D | null = null;
  private count = 0;
  private grains = makeGrains(0);
  /** For each grain: where it starts, its place in the moon, how bright it is there, and when it goes. */
  private from = new Float32Array(0);
  private place = new Float32Array(0);
  private light = new Float32Array(0);
  private leaves = new Float32Array(0);
  private tint = new Float32Array(0);
  private gusts: Gust[] = [];
  /** The bits of paper that are left, the last to go first. */
  private readonly bits: { x: number; y: number; at: number }[] = [];
  private readonly colors: { lit: Color; dark: Color; spark: Color };
  private readonly quit = new AbortController();

  private time = 0;
  private last = 0;
  private frame = 0;
  private goal: { element: Element; strand: boolean } | null = null;
  private moon: Point;
  private radius = 7;
  private full = 1;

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
    this.moon = { x: box.width * 0.55, y: box.height * 0.8 };
    const color = themeColors();
    this.colors = {
      lit: color(isLight() ? 'ink' : 'paper'),
      dark: mix(color('bg'), color('text'), 0.13),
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
    const starts = this.pick(pixels, copy.width, copy.height, themeColors()('paper'), painter ? 1 : 0.35);
    this.count = starts.length;
    this.grains = makeGrains(this.count);
    this.from = new Float32Array(this.count * 2);
    this.place = new Float32Array(this.count * 2);
    this.tint = new Float32Array(this.count * 3);
    this.light = new Float32Array(this.count);
    this.leaves = new Float32Array(this.count);
    this.gusts = starts.map(gustAt);
    starts.forEach(({ x, y, at }, i) => {
      this.from.set([x, y], i * 2);
      this.tint.set([pixels[at]! / 255, pixels[at + 1]! / 255, pixels[at + 2]! / 255], i * 3);
      this.leaves[i] = letsGo(x / width, y / height, i);
    });
    this.shape(this.full);
    this.pen.globalCompositeOperation = 'destination-out';
    this.pen.fillStyle = '#000';
    const filled = (x: number, y: number) => pixels[(Math.min(copy.height - 1, Math.floor(y)) * copy.width + Math.min(copy.width - 1, Math.floor(x))) * 4 + 3]! > 0;
    for (let i = 0, y = 0; y < height; y += BIT) {
      for (let x = 0; x < width; x += BIT, i++) {
        // The corners and the middle, so that nothing of a letter or an edge stays behind.
        if (!(filled(x, y) || filled(x + BIT, y) || filled(x, y + BIT) || filled(x + BIT, y + BIT) || filled(x + BIT / 2, y + BIT / 2))) continue;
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

  /** Chooses the grains: most of the ink, and some of the paper. */
  private pick(pixels: Uint8ClampedArray, width: number, height: number, paper: Color, part: number) {
    const [ink, blank]: { x: number; y: number; at: number }[][] = [[], []];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        if (pixels[at + 3]! < 150) continue;
        const away = Math.abs(pixels[at]! / 255 - paper[0]) + Math.abs(pixels[at + 1]! / 255 - paper[1]) + Math.abs(pixels[at + 2]! / 255 - paper[2]);
        if (away > 0.75) ink!.push({ x: x + 0.5, y: y + 0.5, at });
        else if (chance(at) < 0.12) blank!.push({ x: x + chance(at + 1), y: y + chance(at + 2), at });
      }
    }
    const some = (all: typeof ink, most: number) => {
      const step = Math.max(1, all!.length / (most * part));
      return Array.from({ length: Math.floor(all!.length / step) }, (_, i) => all![Math.floor(i * step)]!);
    };
    return [...some(blank!, MOST.paper), ...some(ink!, MOST.ink)];
  }

  /** Gives every grain its place in the moon. */
  private shape(full: number): void {
    for (let i = 0; i < this.count; i++) {
      // Mixed, so that ink and paper end up everywhere.
      const { x, y, light } = moonPlace((i * 7919) % this.count, this.count, 2, full);
      this.place.set([x, y], i * 2);
      this.light[i] = light;
    }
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
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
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

  /** Finds out where the moon belongs. The screen below may still be loading. */
  private aim(dt: number): void {
    if (!this.goal && this.time < 0.6) {
      const strand = seen(`[data-moon="${this.entryId}"]`);
      if (strand) this.useStrand(strand);
    }
    if (!this.goal && this.time >= 0.6) {
      const icon = seen('.dock [aria-label="Journal"] svg');
      if (icon) {
        this.goal = { element: icon, strand: false };
        this.radius = 5;
      }
    }
    const { width, height } = this.size;
    let to: Point = { x: this.moon.x, y: this.moon.y };
    if (this.goal && visible(this.goal.element)) {
      const box = this.goal.element.getBoundingClientRect();
      to = { x: box.left + box.width / 2 - this.origin.x, y: box.top + box.height / 2 - this.origin.y };
    } else if (this.time > 0.6) {
      // Nowhere to go on this screen: down, to where the journal is.
      to = { x: width * 0.6, y: height + 60 };
    }
    const near = this.time > 1.2 && this.goal ? 1 : 1 - Math.exp(-dt * 9);
    this.moon = { x: this.moon.x + (to.x - this.moon.x) * near, y: this.moon.y + (to.y - this.moon.y) * near };
  }

  /** The strand hangs below the slips, often behind the dock. The page moves up to it while nobody can see that. */
  private useStrand(moon: HTMLElement): void {
    const dock = seen('.dock')?.getBoundingClientRect().top ?? innerHeight;
    const strand = moon.closest('.sky-link')!;
    const after = strand.nextElementSibling ?? strand;
    const hidden = after.getBoundingClientRect().bottom + 12 - dock;
    if (hidden > 0) window.scrollTo(0, window.scrollY + hidden);
    const y = moon.getBoundingClientRect().bottom;
    if (y > dock || y < 0) return;
    this.goal = { element: moon.querySelector('circle')!, strand: true };
    const scale = strand.querySelector('svg')!.getBoundingClientRect().width / 236;
    this.radius = Number(moon.dataset.radius) * scale;
    this.full = Number(moon.dataset.full);
    this.shape(this.full);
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

    const { radius, above } = moonAt(time, this.radius);
    const middle = { x: this.moon.x, y: this.moon.y - above };
    const leaving = this.goal ? 1 - smoothstep(DUST.ends - 0.1, DUST.ends, time) : 1 - smoothstep(1.2, 1.7, time);
    for (let i = 0; i < this.count; i++) {
      const part = (time - this.leaves[i]!) / airTime(i);
      if (part <= 0) continue;
      const place = { x: this.place[i * 2]! * radius, y: this.place[i * 2 + 1]! * radius };
      const { x, y } = flight({ x: this.from[i * 2]!, y: this.from[i * 2 + 1]! }, this.gusts[i]!, middle, place, part);
      // Loose flakes are larger. The painter makes what is nearer larger, so they come nearer.
      const scale = 1 + (1 - smoothstep(0.3, 0.95, part)) * 0.38 * chance(i + 0.3);
      grains.at.set([x / scale, y / scale, 760 - 760 / scale], i * 3);
      const light = this.light[i]!;
      const glow = smoothstep(0, 0.35, part);
      const done = smoothstep(0.45, 1, part);
      for (let c = 0; c < 3; c++) {
        const air = this.tint[i * 3 + c]! + ((i % 3 === 0 ? colors.spark : colors.lit)[c]! - this.tint[i * 3 + c]!) * glow;
        const end = colors.dark[c]! + (colors.lit[c]! - colors.dark[c]!) * light;
        grains.color[i * 4 + c] = air + (end - air) * done;
      }
      grains.color[i * 4 + 3] = leaving * (0.9 - 0.25 * Math.sin(Math.PI * Math.min(1, part)));
    }
    this.plain?.clearRect(0, 0, this.size.width, this.size.height);
    this.painter!.draw(grains, { yaw: 0, pitch: 0, lift: 0 }, this.size, true);
  }

  private end(early: boolean): void {
    if (this.quit.signal.aborted) return;
    this.quit.abort();
    running = null;
    cancelAnimationFrame(this.frame);
    tell({ landed: early ? undefined : this.entryId });
    if (!early && this.goal && !this.goal.strand) this.goal.element.classList.add('has-caught');
    const caught = this.goal?.element;
    setTimeout(() => {
      caught?.classList.remove('has-caught');
      // The thread does not sway again when the Journal is opened later.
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

/** Draws the title and the page with its lines and all its words, where they are on the screen. */
function drawPage(pen: CanvasRenderingContext2D, paper: HTMLElement, origin: Point): void {
  const color = themeColors();
  const box = paper.getBoundingClientRect();
  const [left, top] = [box.left - origin.x, box.top - origin.y];
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  pen.fillStyle = css(color('paper'), 1);
  pen.beginPath();
  pen.roundRect(left, top, box.width, box.height, 0.25 * rem);
  pen.fill();

  const area = paper.querySelector('textarea')!;
  const style = getComputedStyle(area);
  const row = parseFloat(style.lineHeight);
  const field = area.getBoundingClientRect();
  const ruled = paper.querySelector('.ruled')!.getBoundingClientRect();
  pen.fillStyle = 'rgb(100 135 165 / 0.2)';
  const above = paper.querySelector('.question') ? -1 : 1;
  for (let y = ruled.top + above * row; y <= field.top; y += row) if (y > ruled.top - 2 * row) pen.fillRect(left, y - origin.y - 1, box.width, 1);
  for (let y = field.top + row - (area.scrollTop % row); y <= field.bottom; y += row) pen.fillRect(left, y - origin.y - 1, box.width, 1);
  pen.fillStyle = css(color('alert'), 0.6);
  pen.fillRect(left + 1.9375 * rem, top, 1, box.height);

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
