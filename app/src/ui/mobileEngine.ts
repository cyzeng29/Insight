import { bow, centerOf, isArm, startsOf, STEP, stepMobile, still, turn, unrest, type Link, type Mobile, type Motion, type Pull, type Push } from '../core/mobile.ts';

/**
 * Moves the mobile. Every link is in the page already: `[data-wire]` for its wire and `[data-disc]` for its disc.
 * It draws only while something moves.
 */

interface Point {
  x: number;
  y: number;
}
/** How long it takes to become the mobile of another week, in seconds. */
const CHANGE = 0.8;
/** A finger on the empty wall moves the air this far around it. */
const BREEZE = 120;
const soft = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Point, b: Point, t: number): Point => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });

export class MobileEngine {
  private readonly svg: SVGSVGElement;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly stop = new AbortController();
  /** What it becomes, and what it was before. */
  private goal: Mobile | null = null;
  private from = new Map<string, Link>();
  private fromHook: Point | null = null;
  private part = 1;
  /** What hangs right now. */
  private now: Mobile | null = null;
  private motion: Motion = still([]);
  private drag: { id: number; key: string; grip: Point; start: Point; at: Point; moving: boolean } | null = null;
  private breeze: { id: number; at: Point; time: number } | null = null;
  private pushes: Push[] = [];
  private pulledAt = 0;
  private frame = 0;
  private last = 0;
  private quiet = 0;

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    const { signal } = this.stop;
    document.addEventListener('visibilitychange', () => (document.hidden ? this.pause() : this.wake()), { signal });
    // A disc that was pulled was not tapped.
    svg.addEventListener('click', this.onClick, { capture: true, signal });
    if (this.calm) return;
    svg.addEventListener('pointerdown', this.onDown, { signal });
    svg.addEventListener('pointermove', this.onMove, { signal });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) svg.addEventListener(end, this.onUp, { signal });
    svg.addEventListener('keydown', this.onKey, { signal });
  }

  end(): void {
    this.stop.abort();
    this.pause();
  }

  /** Hangs up what the page now holds. What was there before keeps its swing, and the arms find their new place. */
  show(next: Mobile): void {
    if (this.goal === next) return;
    const before = this.now;
    const angles = new Map(before?.links.map((link, i) => [link.id, [this.motion.angle[i]!, this.motion.speed[i]!] as const]));
    this.from = new Map(before?.links.map((link) => [link.id, link]));
    this.fromHook = before?.hook ?? null;
    this.goal = next;
    // The first time it hangs level for a moment, and then the weights have their way.
    this.motion = still(this.calm ? next.rest : next.links.map((link, i) => angles.get(link.id)?.[0] ?? (i === 0 ? 0 : next.rest[i]!)));
    if (!this.calm) next.links.forEach((link, i) => (this.motion.speed[i] = angles.get(link.id)?.[1] ?? (link.disc ? (i % 2 ? 0.7 : -0.7) : 0)));
    this.part = this.calm ? 1 : 0;
    if (this.drag && !next.links.some(({ id }) => id === this.drag!.key)) this.drag = null;
    this.blend();
    this.draw(true);
    this.wake();
  }

  /** What hangs while one week becomes another: wires become longer or shorter, and discs grow and shrink. */
  private blend(): void {
    const goal = this.goal!;
    if (this.part >= 1) {
      this.now = goal;
      this.motion.loose = false;
      return;
    }
    const t = soft(this.part);
    // On the way to their new places, discs may pass each other.
    this.motion.loose = true;
    const links = goal.links.map((link): Link => {
      const old = this.from.get(link.id);
      return {
        ...link,
        ends: link.ends.map((end, i) => between(old?.ends[i] ?? end, end, t)),
        center: link.center && between(old?.center ?? link.center, link.center, t),
        weights: link.weights.map((weight, i) => mix(old?.weights[i] ?? (this.from.size ? 0 : weight), weight, t)),
        disc: link.disc && {
          ...link.disc,
          r: mix(old?.disc?.r ?? 1, link.disc.r, t),
          half: mix(old?.disc?.half ?? 0, link.disc.half, t),
          minutes: mix(old?.disc && !old.disc.idea ? old.disc.minutes : 0, link.disc.minutes, t),
        },
      };
    });
    this.now = { ...goal, hook: this.fromHook ? between(this.fromHook, goal.hook, t) : goal.hook, links };
  }

  private place({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    const box = this.svg.getBoundingClientRect();
    const scale = this.goal!.width / box.width;
    return { x: (clientX - box.left) * scale, y: (clientY - box.top) * scale };
  }
  private indexOf(key: string): number {
    return this.now!.links.findIndex(({ id }) => id === key);
  }

  private readonly onDown = (event: PointerEvent) => {
    if (!this.now || this.drag || this.breeze) return;
    this.pulledAt = 0;
    const key = (event.target as Element).closest?.<SVGElement>('[data-disc]')?.dataset.disc;
    const at = this.place(event);
    if (!key) {
      this.breeze = { id: event.pointerId, at, time: event.timeStamp };
      return;
    }
    const i = this.indexOf(key);
    const center = centerOf(this.now.links[i]!, startsOf(this.now.hook, this.now.links, this.motion.angle)[i]!, this.motion.angle[i]!);
    this.drag = { id: event.pointerId, key, start: at, at, grip: { x: center.x - at.x, y: center.y - at.y }, moving: false };
  };

  private readonly onMove = (event: PointerEvent) => {
    const { drag, breeze } = this;
    if (drag?.id === event.pointerId) {
      drag.at = this.place(event);
      if (!drag.moving) {
        const [dx, dy] = [Math.abs(drag.at.x - drag.start.x), Math.abs(drag.at.y - drag.start.y)];
        // Up or down, a finger is about to scroll the page.
        if (Math.hypot(dx, dy) < 6 || (event.pointerType === 'touch' && dx < dy)) return;
        drag.moving = true;
        this.svg.setPointerCapture(event.pointerId);
        this.svg.classList.add('is-held');
      }
      this.wake();
    } else if (breeze?.id === event.pointerId) {
      const at = this.place(event);
      const time = Math.max(8, event.timeStamp - breeze.time) / 1000;
      this.blow(at, { x: (at.x - breeze.at.x) / time, y: (at.y - breeze.at.y) / time });
      this.breeze = { id: breeze.id, at, time: event.timeStamp };
    }
  };

  private readonly onUp = (event: PointerEvent) => {
    // A finger belongs to its disc until the wall takes it over. That is not its end.
    if (event.type === 'lostpointercapture' && event.target !== this.svg) return;
    if (this.breeze?.id === event.pointerId) this.breeze = null;
    const { drag } = this;
    if (drag?.id !== event.pointerId) return;
    this.drag = null;
    this.svg.classList.remove('is-held');
    if (drag.moving) this.pulledAt = performance.now();
    // A touch alone makes it sway a little, away from the finger.
    else if (event.type === 'pointerup') this.nudge(drag.key, drag.grip.x >= 0 ? 1 : -1);
    this.wake();
  };

  private readonly onClick = (event: MouseEvent) => {
    if (!this.pulledAt || performance.now() - this.pulledAt > 300) return;
    this.pulledAt = 0;
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly onKey = (event: KeyboardEvent) => {
    const key = (event.target as Element).closest<SVGElement>('[data-disc]')?.dataset.disc;
    const way = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!key || !way) return;
    event.preventDefault();
    this.nudge(key, way * 3);
  };

  private nudge(key: string, way: number): void {
    const i = this.indexOf(key);
    if (i < 0) return;
    this.motion.speed[i]! -= way * 0.55;
    this.wake();
  }

  /** Air that a finger moves along the wall. */
  private blow(at: Point, speed: Point): void {
    const { hook, links } = this.now!;
    const starts = startsOf(hook, links, this.motion.angle);
    const most = (value: number) => Math.max(-900, Math.min(900, value));
    links.forEach((link, i) => {
      if (!link.disc) return;
      const { x, y } = centerOf(link, starts[i]!, this.motion.angle[i]!);
      const near = 1 - Math.hypot(x - at.x, y - at.y) / BREEZE;
      if (near > 0) this.pushes.push({ link: i, x: most(speed.x) * near * 5, y: most(speed.y) * near * 2 });
    });
    this.wake();
  }

  private wake(): void {
    this.quiet = 0;
    if (this.calm || !this.goal || this.frame || document.hidden) return;
    this.last = performance.now();
    this.svg.dataset.moving = '';
    this.frame = requestAnimationFrame(this.tick);
  }
  private pause(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    delete this.svg.dataset.moving;
  }

  private readonly tick = (time: number) => {
    const steps = Math.min(6, Math.round((time - this.last) / 1000 / STEP));
    if (steps > 0) this.last = time;
    const changing = this.part < 1;
    for (let i = 0; i < steps; i++) {
      if (this.part < 1) {
        this.part = Math.min(1, this.part + STEP / CHANGE);
        this.blend();
      }
      const { drag } = this;
      const pull: Pull | null = drag?.moving ? { link: this.indexOf(drag.key), to: { x: drag.at.x + drag.grip.x, y: drag.at.y + drag.grip.y } } : null;
      stepMobile(this.now!, this.motion, pull, this.pushes);
    }
    if (steps > 0) {
      this.pushes = [];
      this.draw(changing);
    }
    const { speed, away } = unrest(this.goal!, this.motion);
    this.quiet = speed < 2 && away < 1.5 && this.part >= 1 && !this.drag?.moving ? this.quiet + steps : 0;
    if (this.quiet < 40) this.frame = requestAnimationFrame(this.tick);
    else this.pause();
  };

  private draw(sizes = false): void {
    const { hook, links } = this.now!;
    const { angle } = this.motion;
    const starts = startsOf(hook, links, angle);
    const n = (value: number) => value.toFixed(2);
    const wires = new Map([...this.svg.querySelectorAll<SVGPathElement>('[data-wire]')].map((one) => [one.dataset.wire!, one]));
    const discs = new Map([...this.svg.querySelectorAll<SVGGElement>('[data-disc]')].map((one) => [one.dataset.disc!, one]));
    wires.get('ceiling')?.setAttribute('d', `M${n(hook.x)} 0V${n(hook.y)}`);
    this.svg.querySelector('.mobile-hook')?.setAttribute('transform', `translate(${n(hook.x)} ${n(hook.y)})`);
    links.forEach((link, i) => {
      const start = starts[i]!;
      const wire = wires.get(link.id);
      if (isArm(link)) {
        if (sizes) {
          const [a, b, c, d, e] = bow(link).map(({ x, y }) => `${n(x)} ${n(y)}`);
          wire?.setAttribute('d', `M${a}Q${b} ${c}Q${d} ${e}`);
        }
        wire?.setAttribute('transform', `translate(${n(start.x)} ${n(start.y)}) rotate(${((angle[i]! * 180) / Math.PI).toFixed(3)})`);
        return;
      }
      const { disc, center } = link;
      const low = turn(disc ? { x: 0, y: center!.y - disc.r } : link.ends[0]!, angle[i]!);
      wire?.setAttribute('d', `M${n(start.x)} ${n(start.y)}l${n(low.x)} ${n(low.y)}`);
      if (!disc) return;
      const group = discs.get(link.id);
      const { x, y } = centerOf(link, start, angle[i]!);
      group?.setAttribute('transform', `translate(${n(x)} ${n(y)})`);
      if (sizes) group?.querySelector('.mobile-disc')?.setAttribute('r', n(disc.r));
    });
  }
}
