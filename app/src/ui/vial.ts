import { flow, makeLiquid, NATURES, nudge, pour, settle, type Inside, type Liquid } from '../core/liquid.ts';
import { isLight, themeColors, type Color } from './colors.ts';
import { drawVial, insideOf } from './vialPainter.ts';

/** The glasses of the resolutions. They move only while something happens, all in one loop. */

/** The most a glass is tipped by a mouse beside its middle, in radians. */
const TIP = 0.085;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const awake = new Set<Vial>();
const vials = new Set<Vial>();
let frame = 0;
let last = 0;
/** How far the phone itself is turned to the side, as the slope of level water. 0 where that is not known. */
let turned = 0;

function wake(vial: Vial) {
  awake.add(vial);
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(run);
}
function run(now: number) {
  const seconds = Math.max(0, now - last) / 1000;
  last = now;
  for (const vial of awake) if (!vial.move(seconds)) awake.delete(vial);
  frame = awake.size > 0 ? requestAnimationFrame(run) : 0;
}

/** A phone in the hand is never quite still, so only a real turn counts. Nothing is asked for: some phones say it, some do not. */
function onTurn({ beta, gamma }: DeviceOrientationEvent) {
  if (beta === null || gamma === null || still.matches) return;
  const side = Math.cos((beta * Math.PI) / 180) * Math.sin((gamma * Math.PI) / 180);
  const next = Math.max(-0.4, Math.min(0.4, -side));
  if (Math.abs(next - turned) < 0.035) return;
  turned = next;
  for (const vial of vials) wake(vial);
}
const themes = new MutationObserver(() => vials.forEach((vial) => vial.paint()));

export interface VialParts {
  canvas: HTMLCanvasElement;
  /** Which of the six colors and liquids it has. */
  slot: number;
  /** How many times fill it, and in how many chambers. */
  count: number;
  parts: number;
}

export class Vial {
  private readonly parts: VialParts;
  private readonly pen: CanvasRenderingContext2D;
  private readonly sized: ResizeObserver;
  readonly liquid: Liquid;
  private inside: Inside;
  private width = 0;
  private height = 0;
  /** How far it is tipped, clockwise. */
  private angle = 0;
  private turning = 0;
  private wanted = 0;
  private glow: number;
  private held = false;
  private full = false;

  /** `before` is what was in it when it was last on the screen. */
  constructor(parts: VialParts, levels: number[], before?: Liquid) {
    this.parts = parts;
    this.pen = parts.canvas.getContext('2d')!;
    this.liquid = before?.chambers.length === levels.length ? before : makeLiquid(levels, NATURES[parts.slot - 1]!);
    this.width = parts.canvas.clientWidth;
    this.height = parts.canvas.clientHeight;
    this.inside = insideOf(this.width, this.height, parts.parts);
    this.full = this.liquid.chambers.every(({ goal }) => goal >= 1);
    this.glow = this.full ? 1 : 0;
    if (vials.size === 0) {
      window.addEventListener('deviceorientation', onTurn);
      themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    vials.add(this);
    this.sized = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = parts.canvas;
      if (clientWidth === this.width && clientHeight === this.height) return;
      [this.width, this.height] = [clientWidth, clientHeight];
      this.inside = insideOf(clientWidth, clientHeight, parts.parts);
      this.paint();
    });
    this.sized.observe(parts.canvas);
    this.paint();
    this.fill(levels, false, true);
  }

  end(): void {
    this.sized.disconnect();
    settle(this.liquid);
    awake.delete(this);
    vials.delete(this);
    if (vials.size > 0) return;
    window.removeEventListener('deviceorientation', onTurn);
    themes.disconnect();
  }

  /** `held` is a hand that moves the surface. `calm` is without drops and bubbles. */
  fill(levels: number[], held = false, calm = false): void {
    this.held = held;
    const { chambers } = this.liquid;
    if (levels.every((one, i) => one === chambers[i]!.goal)) return;
    this.full = levels.every((one) => one >= 1);
    if (still.matches) {
      levels.forEach((goal, i) => (chambers[i]!.goal = goal));
      settle(this.liquid);
      this.glow = this.full ? 1 : 0;
      return this.paint();
    }
    if (calm) levels.forEach((goal, i) => (chambers[i]!.goal = goal));
    else pour(this.liquid, levels, this.inside, held);
    wake(this);
  }

  /** A tap at `side`, from -1 on the left to 1 on the right, tips it for a moment. */
  poke(side: number): void {
    if (still.matches) return;
    this.turning += side * 1.6;
    nudge(this.liquid, side * 1.4 || 0.8, 0.35);
    wake(this);
  }

  /** A mouse over it tips it a little. */
  tip(side: number): void {
    if (still.matches) return;
    this.wanted = side * TIP;
    wake(this);
  }

  move(seconds: number): boolean {
    const dt = Math.min(1 / 30, seconds);
    for (let left = dt; left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.turning += ((this.wanted - this.angle) * 210 - this.turning * 13) * step;
      this.angle += this.turning * step;
    }
    const quiet = Math.abs(this.wanted - this.angle) < 0.0008 && Math.abs(this.turning) < 0.004;
    if (quiet) [this.angle, this.turning] = [this.wanted, 0];
    const lit = this.full ? 1 : 0;
    this.glow += (lit - this.glow) * Math.min(1, dt * 2.4);
    const steady = Math.abs(lit - this.glow) < 0.01;
    if (steady) this.glow = lit;
    // Water stays level while the glass turns around it.
    const moving = flow(this.liquid, seconds, this.inside, Math.tan(this.angle) + turned, this.held);
    this.parts.canvas.style.transform = this.angle ? `rotate(${this.angle.toFixed(4)}rad)` : '';
    this.paint();
    return moving || !quiet || !steady;
  }

  paint(): void {
    if (!this.width || !this.height) return;
    const { slot, count, parts, canvas } = this.parts;
    const drawn = drawVial(this.pen, this.liquid, {
      width: this.width,
      height: this.height,
      ratio: Math.min(3, window.devicePixelRatio || 1),
      color: colorOf(slot),
      light: isLight(),
      glow: this.glow,
      marks: parts === 1 && count <= 31 ? count : 0,
    });
    // The plain bar behind it is only for a phone that cannot draw this.
    canvas.parentElement!.toggleAttribute('data-plain', !drawn);
  }
}

const colors = new Map<string, Color>();
/** Asking the styles for every picture would be slow. */
function colorOf(slot: number): Color {
  const name = `${document.documentElement.dataset.theme} ${slot}`;
  let color = colors.get(name);
  if (!color) colors.set(name, (color = themeColors()(`m${slot}`)));
  return color;
}
