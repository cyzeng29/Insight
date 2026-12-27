import { makeRope, pathOf, pushRope, settleRope, speedOf, STEP, stepRope, stepSpring, type Point, type Rope, type Spring } from '../core/rope.ts';

/**
 * Moves the slips and the thread that ties them. Everything it needs is in the page:
 * each `.thread-pin` is a knot, in this order, and the `.thread-slip` next to it hangs from it.
 * It draws only while something moves, and only what is near the screen.
 */

interface Knot {
  pin: HTMLElement;
  slip: HTMLElement | null;
  /** Where it belongs. */
  home: Point;
  x: Spring;
  y: Spring;
  turn: Spring;
}

interface Tie {
  rope: Rope;
  lines: SVGPathElement[];
  drawn: boolean;
}

/** How much longer the thread is than the way from pin to pin. */
const lengthFor = (a: Knot, b: Knot): number => {
  const [x, y] = [b.home.x - a.home.x, b.home.y - a.home.y];
  const far = Math.hypot(x, y);
  // On its way across its own slip, it is long enough to fall down beside it first, and not to cover the words.
  const over = a.slip && x !== 0 && x > 0 === (a.slip.dataset.side === 'right');
  return Math.max(far * 1.12, over ? (Math.abs(x) + y) * 0.92 : 0) + 10;
};
const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));
/** A slip gives way less and less, as if on a rubber band. */
const pulled = (distance: number) => 96 * Math.tanh(distance / 130);
/** Pixels from the screen where things still move. */
const NEAR = 240;

export class ThreadEngine {
  private readonly root: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly stop = new AbortController();
  private readonly watch: ResizeObserver;
  private knots: Knot[] = [];
  private ties: Tie[] = [];
  private frame = 0;
  private last = 0;
  private rest = 0;
  private scrolled = window.scrollY;
  private top = 0;
  private drag: { knot: Knot; id: number; x: number; y: number; moving: boolean } | null = null;

  constructor(root: HTMLElement, svg: SVGSVGElement) {
    this.root = root;
    this.svg = svg;
    const { signal } = this.stop;
    window.addEventListener('scroll', this.onScroll, { passive: true, signal });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.pause() : this.wake()), { signal });
    if (!this.still) {
      root.addEventListener('pointerdown', this.onDown, { signal });
      root.addEventListener('pointermove', this.onMove, { signal });
      for (const end of ['pointerup', 'pointercancel'] as const) root.addEventListener(end, this.onUp, { signal });
    }
    // A slip that was pulled was not tapped.
    root.addEventListener('click', this.onClick, { capture: true, signal });
    this.watch = new ResizeObserver(() => this.measure());
    this.watch.observe(root);
  }

  end(): void {
    this.stop.abort();
    this.watch.disconnect();
    this.pause();
  }

  /** Reads where everything belongs. What moved goes there on its spring. */
  measure(): void {
    const pins = [...this.root.querySelectorAll<HTMLElement>('.thread-pin')];
    const before = new Map(this.knots.map((knot) => [knot.pin, knot]));
    this.knots = pins.map((pin): Knot => {
      const home = { x: pin.offsetLeft + pin.offsetWidth / 2, y: pin.offsetTop + pin.offsetHeight / 2 };
      const known = before.get(pin);
      if (!known) {
        const slip = pin.parentElement!.querySelector<HTMLElement>('.thread-slip');
        return { pin, slip, home, x: { at: 0, speed: 0 }, y: { at: 0, speed: 0 }, turn: { at: 0, speed: 0 } };
      }
      if (!this.still) known.x.at += known.home.x - home.x;
      known.home = home;
      return known;
    });
    const same = this.ties.length === pins.length - 1 && pins.every((pin) => before.has(pin));
    if (!same) this.tie();
    else {
      this.ties.forEach(({ rope }, i) => {
        rope.bend = this.bendOf(i);
        rope.length = lengthFor(this.knots[i]!, this.knots[i + 1]!);
      });
    }
    if (this.still) this.settle();
    this.look();
    this.draw(true);
    this.wake();
  }

  /** Away from the slip that hangs there, or else to either side in turn. */
  private bendOf(i: number): number {
    const [{ slip, home }, next] = [this.knots[i]!, this.knots[i + 1]!];
    const side = slip?.dataset.side;
    const way = side === 'left' ? 1 : side === 'right' ? -1 : i % 2 ? -1 : 1;
    // A thread that goes the way it is pushed would be straight, so it is pushed harder.
    const along = (way * (next.home.x - home.x)) / Math.max(1, next.home.y - home.y);
    // Next to the edge of the screen there is less room to bend.
    const room = way > 0 ? this.root.offsetWidth - Math.max(home.x, next.home.x) : Math.min(home.x, next.home.x);
    return way * (1 + Math.min(1.5, Math.max(0, along * 2.5))) * Math.max(0.35, Math.min(1, room / 60));
  }

  private tie(): void {
    this.svg.replaceChildren();
    this.ties = this.knots.slice(1).map((knot, i) => {
      const before = this.knots[i]!;
      const lines = ['shade', 'line'].map((name) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('class', name);
        return path;
      });
      this.svg.append(...lines);
      return { rope: makeRope(before.home, knot.home, lengthFor(before, knot), this.bendOf(i)), lines, drawn: false };
    });
    this.look();
    // What is on the screen falls into place while the user looks. The rest already has.
    for (const [i, { rope }] of this.ties.entries()) {
      const [a, b] = [this.knots[i]!, this.knots[i + 1]!];
      if (!this.isNear(a, b)) settleRope(rope, a.home, b.home);
    }
  }

  private settle(): void {
    for (const [i, { rope }] of this.ties.entries()) settleRope(rope, this.knots[i]!.home, this.knots[i + 1]!.home);
  }

  private look(): void {
    this.top = this.root.getBoundingClientRect().top;
  }
  private isNear(a: Knot, b: Knot): boolean {
    return this.top + b.home.y > -NEAR && this.top + a.home.y < innerHeight + NEAR;
  }

  private readonly onScroll = () => {
    const moved = window.scrollY - this.scrolled;
    this.scrolled = window.scrollY;
    this.look();
    if (this.still || !moved) return;
    // The page moves, and the thread comes after it.
    const push = clamp(moved, 40);
    for (const [i, { rope }] of this.ties.entries()) {
      if (this.isNear(this.knots[i]!, this.knots[i + 1]!)) pushRope(rope, Math.sign(rope.bend) * -push * 0.018, push * 0.045);
    }
    this.knots.forEach((knot, i) => (knot.turn.speed += push * (i % 2 ? 0.16 : -0.16)));
    this.wake();
  };

  private readonly onDown = (event: PointerEvent) => {
    const slip = (event.target as Element).closest?.('.thread-slip');
    const knot = this.knots.find((one) => one.slip === slip);
    if (slip && knot && event.isPrimary) this.drag = { knot, id: event.pointerId, x: event.clientX, y: event.clientY, moving: false };
  };
  private readonly onMove = (event: PointerEvent) => {
    const { drag } = this;
    if (!drag || drag.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (!drag.moving) {
      // Straight up or down is for the page. See `touch-action`.
      if (Math.hypot(dx, dy) < 8) return;
      drag.moving = true;
      drag.knot.slip!.setPointerCapture(event.pointerId);
      drag.knot.slip!.classList.add('held');
    }
    const { x, y, turn } = drag.knot;
    x.at = pulled(dx);
    y.at = pulled(dy);
    turn.speed = 0;
    turn.at += (clamp(dx * -0.05, 6) - turn.at) * 0.3;
    this.wake();
  };
  private pulledAt = 0;
  private readonly onUp = (event: PointerEvent) => {
    const { drag } = this;
    if (!drag || drag.id !== event.pointerId) return;
    drag.knot.slip!.classList.remove('held');
    if (drag.moving && event.type === 'pointerup') this.pulledAt = performance.now();
    this.drag = null;
    this.wake();
  };
  private readonly onClick = (event: MouseEvent) => {
    if (!this.pulledAt || performance.now() - this.pulledAt > 300) return;
    this.pulledAt = 0;
    event.preventDefault();
    event.stopPropagation();
  };

  private wake(): void {
    this.rest = 0;
    if (this.still || this.frame || document.hidden) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }
  private pause(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private readonly tick = (now: number) => {
    const steps = Math.min(6, Math.round((now - this.last) / 1000 / STEP));
    if (steps > 0) this.last = now;
    let most = 0;
    for (let i = 0; i < steps; i++) most = Math.max(most, this.step());
    if (steps > 0) this.draw();
    // Still for half a second.
    this.rest = most < 0.012 && !this.drag?.moving ? this.rest + steps : 0;
    this.frame = this.rest < 60 ? requestAnimationFrame(this.tick) : 0;
  };

  /** One step for everything near the screen. Returns the most that anything moved. */
  private step(): number {
    let most = 0;
    for (const knot of this.knots) {
      if (this.drag?.moving && this.drag.knot === knot) continue;
      const { x, y, turn } = knot;
      if (!x.at && !x.speed && !y.at && !y.speed && !turn.at && !turn.speed) continue;
      stepSpring(x, 0, 130, 13);
      stepSpring(y, 0, 130, 13);
      stepSpring(turn, 0, 90, 5);
      const speed = Math.max(Math.abs(x.speed), Math.abs(y.speed), Math.abs(turn.speed)) * STEP;
      if (speed < 0.002 && Math.abs(x.at) + Math.abs(y.at) + Math.abs(turn.at) < 0.05) for (const one of [x, y, turn]) one.at = one.speed = 0;
      most = Math.max(most, speed);
    }
    for (const [i, { rope }] of this.ties.entries()) {
      const [a, b] = [this.knots[i]!, this.knots[i + 1]!];
      if (!this.isNear(a, b)) continue;
      stepRope(rope, at(a), at(b));
      most = Math.max(most, speedOf(rope));
    }
    return most;
  }

  private draw(all = false): void {
    for (const { pin, slip, x, y, turn } of this.knots) {
      const move = `translate3d(${x.at.toFixed(2)}px, ${y.at.toFixed(2)}px, 0)`;
      if (pin.style.transform !== move) pin.style.transform = move;
      if (slip) slip.style.transform = `${move} rotate(calc(var(--tilt) + ${turn.at.toFixed(2)}deg))`;
    }
    for (const [i, tie] of this.ties.entries()) {
      if (!all && tie.drawn && !this.isNear(this.knots[i]!, this.knots[i + 1]!)) continue;
      tie.drawn = true;
      const d = pathOf(tie.rope);
      for (const line of tie.lines) line.setAttribute('d', d);
    }
  }
}

const at = ({ home, x, y }: Knot): Point => ({ x: home.x + x.at, y: home.y + y.at });
