import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, daysBetween, formatDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { camera, depthOf, depthOfRidge, limit, makeRoom, MOST_PITCH, MOST_YAW, ridge, VIEWS, type View } from '../core/landscape.ts';
import { mayShow } from '../core/patterns.ts';
import type { Measure, Rating } from '../core/ratings.ts';
import { smoothstep } from '../core/sky.ts';
import { CloseIcon } from './icons.tsx';
import { ink, isLight, mix, themeColors } from './skyEngine.ts';

export interface LandscapeProps {
  measures: Measure[];
  ratings: Rating[];
  /** Both included. */
  from: string;
  to: string;
  entries: Entry[];
  onEntry: (entryId: string) => void;
}

const dayName = (date: string) => formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' });

/** Everything the picture is made from. Days are counted from `from`. */
function useScene({ measures, ratings, from, to, entries }: LandscapeProps) {
  return useMemo(() => {
    const last = Math.max(1, daysBetween(from, to));
    const ridges = measures.flatMap((measure) => {
      const mine = ratings.filter(({ measureId, date }) => measureId === measure.id && date >= from && date <= to);
      const byDay = new Map(mine.map(({ date, value }) => [daysBetween(from, date), value]));
      return byDay.size > 0 ? [{ measure, byDay, stretches: ridge(byDay, last > 180 ? 2 : last > 90 ? 4 : 6) }] : [];
    });
    const lights = new Map<number, Entry[]>();
    for (const entry of entries) {
      if (!mayShow(entry) || entry.date < from || entry.date > to) continue;
      const day = daysBetween(from, entry.date);
      lights.set(day, [...(lights.get(day) ?? []), entry]);
    }
    const days = [...new Set([...ridges.flatMap(({ byDay }) => [...byDay.keys()]), ...lights.keys()])].sort((a, b) => a - b);
    const marks: { day: number; text: string }[] = [{ day: 0, text: formatDate(from, { month: 'short', day: 'numeric' }) }];
    for (let day = 1; day <= last; day++) {
      const date = addDays(from, day);
      const first = last > 45 ? date.endsWith('-01') : day % 7 === 0;
      if (first && day - marks.at(-1)!.day > last * 0.2 && day < last * 0.95) {
        marks.push({ day, text: formatDate(date, last > 45 ? { month: 'short' } : { month: 'short', day: 'numeric' }) });
      }
    }
    return { last, ridges, lights, days, marks };
  }, [measures, ratings, from, to, entries]);
}
type Scene = ReturnType<typeof useScene>;

/** Ratings as a landscape in 3D that can be turned, with the entries as lights along its shore. */
export function Landscape(props: LandscapeProps) {
  const { from, onEntry } = props;
  const scene = useScene(props);
  const [day, setDay] = useState<number | null>(null);
  const [aim, setAim] = useState<keyof typeof VIEWS | null>('side');
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<Painter>(null);
  /** How it was turned stays when an entry is opened and closed again. */
  const kept = useRef<Turned>({ view: { ...VIEWS.side }, risen: 0 });

  useEffect(() => {
    if (!canvas.current) return;
    const one = new Painter(canvas.current, kept.current, setDay, () => setAim(null));
    painter.current = one;
    one.show(scene, day);
    return () => one.end();
  }, [scene.ridges.length > 0]);
  useLayoutEffect(() => painter.current?.show(scene, day), [scene, day]);
  useEffect(() => setDay(null), [from, props.to]);

  if (scene.ridges.length === 0) return <p className="muted">Nothing was rated in these days.</p>;
  const names = scene.ridges.map(({ measure, byDay }) => {
    const values = [...byDay.values()];
    return `${measure.name}, average ${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)}`;
  });
  const dateOf = (n: number) => addDays(from, n);
  const place = day === null ? -1 : scene.days.indexOf(day);
  const turnTo = (view: keyof typeof VIEWS) => {
    setAim(view);
    painter.current?.turnTo(VIEWS[view]);
  };
  return (
    <div className="landscape">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Ratings from 0 to 10 over ${scene.last + 1} days, as ridges. ${names.join('; ')}. ${[...scene.lights.values()].flat().length} entries.`}
      />
      <input
        className="hidden"
        type="range"
        min={0}
        max={scene.days.length - 1}
        value={Math.max(0, place)}
        aria-label="Day"
        aria-valuetext={day === null ? 'None' : [dayName(dateOf(day)), ...numbers(scene, day).map(({ measure, value }) => `${measure.name} ${value}`)].join(', ')}
        onChange={(event) => setDay(scene.days[Number(event.target.value)]!)}
      />
      <div className="landscape-views" role="group" aria-label="View">
        {(['front', 'side', 'above'] as const).map((view) => (
          <button key={view} aria-pressed={aim === view} onClick={() => turnTo(view)}>
            {{ front: 'Front', side: 'Side', above: 'Above' }[view]}
          </button>
        ))}
      </div>
      {day === null ? (
        <p className="muted small">Drag to turn it. The dots in front are your entries. Tap one to read it.</p>
      ) : (
        <section className="paper landscape-day" aria-label="Day">
          <p className="eyebrow">{dayName(dateOf(day))}</p>
          <Numbers scene={scene} day={day} />
          {scene.lights.get(day)?.map((entry) => (
            <button key={entry.id} className="sky-text" onClick={() => onEntry(entry.id)}>
              {entry.text}
            </button>
          ))}
          <button className="icon-button" aria-label="Close" onClick={() => setDay(null)}>
            <CloseIcon />
          </button>
        </section>
      )}
      <Days scene={scene} dateOf={dateOf} onEntry={onEntry} />
    </div>
  );
}

const numbers = ({ ridges }: Scene, day: number) =>
  ridges.flatMap(({ measure, byDay }) => (byDay.has(day) ? [{ measure, value: byDay.get(day)! }] : []));

function Numbers({ scene, day }: { scene: Scene; day: number }) {
  const all = numbers(scene, day);
  if (all.length === 0) return <p className="muted small">Nothing was rated on this day.</p>;
  return (
    <p className="sky-ratings">
      {all.map(({ measure, value }) => (
        <span key={measure.id}>
          <i style={{ background: `var(--m${measure.slot})` }} />
          {measure.name} <b>{value}</b>
        </span>
      ))}
    </p>
  );
}

/** The same days as text. */
function Days({ scene, dateOf, onEntry }: { scene: Scene; dateOf: (day: number) => string; onEntry: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="landscape-list" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>As a list</summary>
      {open &&
        [...scene.days].reverse().map((day) => (
          <div key={day}>
            <p className="eyebrow">{dayName(dateOf(day))}</p>
            <Numbers scene={scene} day={day} />
            {scene.lights.get(day)?.map((entry) => (
              <button key={entry.id} className="link small" onClick={() => onEntry(entry.id)}>
                {entry.text.length > 60 ? `${entry.text.slice(0, 60).trim()}…` : entry.text}
              </button>
            ))}
          </div>
        ))}
    </details>
  );
}

interface Turned {
  view: View;
  /** The ridges rise from the ground once, from 0 to 1. */
  risen: number;
}

/** Draws the landscape, and turns it with the finger. It only runs while something changes. */
class Painter {
  private readonly canvas: HTMLCanvasElement;
  private readonly pen: CanvasRenderingContext2D;
  private readonly onDay: (day: number | null) => void;
  private readonly onTurn: () => void;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly stop = new AbortController();
  private readonly watch: ResizeObserver;
  private readonly seen: IntersectionObserver;
  private onScreen = true;
  private scene?: Scene;
  private day: number | null = null;
  private readonly turned: Turned;
  private aim: View | null = null;
  private speed = 0;
  private held = false;
  private frame = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, turned: Turned, onDay: (day: number | null) => void, onTurn: () => void) {
    this.canvas = canvas;
    this.turned = turned;
    this.pen = canvas.getContext('2d')!;
    this.onDay = onDay;
    this.onTurn = onTurn;
    if (this.still.matches) this.turned.risen = 1;
    this.watch = new ResizeObserver(() => this.wake());
    this.watch.observe(canvas);
    this.seen = new IntersectionObserver(([entry]) => {
      this.onScreen = entry!.isIntersecting;
      this.wake();
    });
    this.seen.observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake(), { signal: this.stop.signal });
    this.listen(this.stop.signal);
  }

  end(): void {
    cancelAnimationFrame(this.frame);
    this.stop.abort();
    this.watch.disconnect();
    this.seen.disconnect();
    // Safari frees the memory of a canvas late. The next painter sets the size again.
    this.canvas.width = this.canvas.height = 1;
  }

  show(scene: Scene, day: number | null): void {
    this.scene = scene;
    this.day = day;
    this.wake();
  }

  turnTo(view: View): void {
    this.speed = 0;
    if (this.still.matches) this.turned.view = { ...view };
    else this.aim = { ...view };
    this.wake();
  }

  private wake(): void {
    if (this.frame || this.stop.signal.aborted || document.hidden || !this.onScreen) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (at: number): void => {
    this.frame = 0;
    if (document.hidden || !this.onScreen || !this.scene) return;
    const dt = Math.min(0.034, this.last ? (at - this.last) / 1000 : 0.016);
    this.last = at;
    const { view } = this.turned;
    let moving = false;
    if (this.turned.risen < 1) {
      this.turned.risen = Math.min(1, this.turned.risen + dt / 1.3);
      moving = true;
    }
    if (this.aim) {
      const near = 1 - Math.exp(-dt * 6);
      view.yaw += (this.aim.yaw - view.yaw) * near;
      view.pitch += (this.aim.pitch - view.pitch) * near;
      if (Math.abs(this.aim.yaw - view.yaw) + Math.abs(this.aim.pitch - view.pitch) < 0.002) {
        Object.assign(view, this.aim);
        this.aim = null;
      }
      moving = true;
    } else if (!this.held && Math.abs(this.speed) > 0.02) {
      view.yaw = limit(view.yaw + this.speed * dt, -MOST_YAW, MOST_YAW);
      this.speed *= Math.exp(-dt * 3.2);
      moving = true;
    }
    this.draw(this.scene);
    if (moving) this.frame = requestAnimationFrame(this.step);
  };

  /** From 0 to 1: how far the names moved to the left ends of the ridges, which then are the near ones. */
  private leftward(): number {
    return smoothstep(0.02, 0.3, this.turned.view.yaw);
  }
  /** Room for the names beside it, and for the dates below. */
  private camera() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const left = 36 + 56 * this.leftward();
    const right = 100 + 28 * (1 - depthOf(this.turned.view)) - 76 * this.leftward();
    return camera(this.turned.view, { left, top: 12, width: width - left - right, height: height - 12 - 40 }, this.scene!.ridges.length);
  }

  private draw({ last, ridges, lights, marks }: Scene): void {
    const { pen, canvas } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      [canvas.width, canvas.height] = [Math.round(width * ratio), Math.round(height * ratio)];
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    const color = themeColors();
    const [ground, text] = [color('bg'), color('text')];
    const at = this.camera();
    const deep = depthOf(this.turned.view);
    const along = (day: number) => day / last;
    pen.lineJoin = 'round';
    pen.textBaseline = 'middle';
    const line = (points: { x: number; y: number }[], style: string, wide = 1) => {
      pen.beginPath();
      for (const { x, y } of points) pen.lineTo(x, y);
      pen.strokeStyle = style;
      pen.lineWidth = wide;
      pen.stroke();
    };
    /** Text stays readable on top of lines. */
    const write = (words: string, x: number, y: number, style: string, font: string, align: CanvasTextAlign = 'left') => {
      pen.font = font;
      pen.textAlign = align;
      pen.lineWidth = 4;
      pen.strokeStyle = ink(ground, 0.85);
      pen.strokeText(words, x, y);
      pen.fillStyle = style;
      pen.fillText(words, x, y);
    };

    // The scale: for every lane of the plain graph, or on the wall behind the landscape.
    ridges.forEach((_, i) => {
      const depth = depthOfRidge(i, ridges.length);
      for (const value of [0, 10]) {
        line([at(0, value, depth), at(1, value, depth)], ink(text, 0.13 * (1 - deep)));
        if (deep < 0.5) write(String(value), at(0, value, depth).x - 8, at(0, value, depth).y, ink(color('muted'), 1 - deep * 2), SMALL, 'right');
      }
    });
    for (const value of [0, 5, 10]) line([at(0, value, 0), at(1, value, 0)], ink(text, 0.13 * deep));
    // The ground, with a line for every date that is named.
    line([at(0, 0, 0), at(0, 0, 1), at(1, 0, 1), at(1, 0, 0)], ink(text, 0.13 * deep));
    for (const { day, text: name } of marks) {
      line([at(along(day), 0, 0), at(along(day), 0, 1)], ink(text, 0.1 * deep));
      const { x, y } = at(along(day), 0, 1 + 0.12 * deep);
      write(name, x, y + 17 - 8 * deep, ink(color('muted'), 1), SMALL, day === 0 && deep < 0.5 ? 'left' : 'center');
    }

    const light = isLight();
    ridges.forEach(({ measure, stretches, byDay }, i) => {
      const depth = depthOfRidge(i, ridges.length);
      const own = light ? mix(color(`m${measure.slot}`), color('ink'), 0.18) : color(`m${measure.slot}`);
      const rise = limit(this.turned.risen * 1.9 - (i / ridges.length) * 0.9, 0, 1);
      const tall = 1 - (1 - rise) ** 3;
      const body = mix(ground, own, light ? 0.1 : 0.09);
      for (const { points } of stretches) {
        // The body hides what is behind it.
        pen.beginPath();
        for (const { day, value } of points) {
          const { x, y } = at(along(day), value * tall, depth);
          pen.lineTo(x, y);
        }
        for (const day of [points.at(-1)!.day, points[0]!.day]) pen.lineTo(at(along(day), 0, depth).x, at(along(day), 0, depth).y);
        pen.fillStyle = ink(body, 0.94);
        pen.fill();
      }
      if (last <= 130) {
        // Every rated day is a thin stroke, as in a pen drawing.
        for (const [day, value] of byDay) line([at(along(day), 0, depth), at(along(day), value * tall, depth)], ink(own, 0.24));
      }
      for (const { points, bridged } of stretches) {
        pen.setLineDash(bridged ? [1.5, 3.5] : []);
        line(points.map(({ day, value }) => at(along(day), value * tall, depth)), ink(own, bridged ? 0.75 : 1), bridged ? 1.1 : 1.6);
      }
      pen.setLineDash([]);
      const chosen = this.day === null ? undefined : byDay.get(this.day);
      if (chosen !== undefined) {
        const [foot, top] = [at(along(this.day!), 0, depth), at(along(this.day!), chosen * tall, depth)];
        line([foot, top], ink(text, 0.8 * deep));
        pen.beginPath();
        pen.arc(top.x, top.y, 3.6, 0, 2 * Math.PI);
        pen.fillStyle = ink(text, 1);
        pen.fill();
      }
    });

    // The entries, as small moons along the shore.
    for (const day of lights.keys()) {
      const { x, y, scale } = at(along(day), 0, 1);
      const chosen = day === this.day;
      pen.beginPath();
      pen.arc(x, y, (chosen ? 4.4 : 2.2) * scale, 0, 2 * Math.PI);
      pen.fillStyle = ink(chosen ? color('alert') : light ? color('ink') : color('paper'), this.turned.risen);
      pen.fill();
    }
    if (this.day !== null) {
      line([at(along(this.day), 0, 0), at(along(this.day), 0, 1)], ink(color('alert'), 0.8));
    }

    // The names stand at the near ends of their ridges, and make room for each other.
    const leftward = this.leftward();
    for (const [side, seen] of [[1, 1 - leftward], [0, leftward]] as const) {
      if (seen < 0.02) continue;
      const ends = ridges.map((_, i) => at(side, 3.2 * (1 - deep) + 0.8, depthOfRidge(i, ridges.length)));
      const places = makeRoom(ends.map(({ y }) => y), 15, 10, height - 34);
      const out = side === 1 ? 1 : -1;
      ridges.forEach(({ measure, byDay }, i) => {
        const own = light ? mix(color(`m${measure.slot}`), color('ink'), 0.18) : color(`m${measure.slot}`);
        const x = ends[i]!.x + out * 8;
        const value = this.day === null ? undefined : byDay.get(this.day);
        pen.fillStyle = ink(own, seen);
        pen.fillRect(side === 1 ? x : x - 7, places[i]! - 1, 7, 2);
        const start = x + out * 11;
        const number = value === undefined ? '' : `${value} `;
        const name = shorten(pen, measure.name, (side === 1 ? width - start : start) - 6 - number.length * 6);
        write(number + name, start, places[i]!, ink(text, seen), NAME, side === 1 ? 'left' : 'right');
      });
    }
  }

  private listen(signal: AbortSignal): void {
    const { canvas } = this;
    let from: { id: number; x: number; y: number; far: boolean; at: number } | null = null;
    const on = (name: string, action: (event: PointerEvent) => void) => canvas.addEventListener(name, action as EventListener, { signal });
    on('pointerdown', (event) => {
      if (from) return;
      from = { id: event.pointerId, x: event.clientX, y: event.clientY, far: false, at: event.timeStamp };
      // Also hears about a mouse that lets go beside the picture.
      canvas.setPointerCapture(event.pointerId);
      this.speed = 0;
    });
    on('pointermove', (event) => {
      if (from?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
      if (!from.far && Math.hypot(dx, dy) < 7) return;
      if (!from.far) this.onTurn();
      this.held = true;
      this.aim = null;
      this.turned.view.yaw = limit(this.turned.view.yaw + dx * 0.006, -MOST_YAW, MOST_YAW);
      this.turned.view.pitch = limit(this.turned.view.pitch + dy * 0.006, 0, MOST_PITCH);
      const seconds = Math.max(0.004, (event.timeStamp - from.at) / 1000);
      this.speed = this.speed * 0.6 + limit((dx * 0.006) / seconds, -6, 6) * 0.4;
      from = { ...from, x: event.clientX, y: event.clientY, far: true, at: event.timeStamp };
      this.wake();
    });
    const release = (event: PointerEvent) => {
      if (from?.id !== event.pointerId) return;
      if (event.timeStamp - from.at > 80 || this.still.matches) this.speed = 0;
      this.held = false;
      const tap = !from.far && event.type === 'pointerup';
      from = null;
      this.wake();
      if (tap) this.onDay(this.dayAt(event.offsetX, event.offsetY));
    };
    on('pointerup', release);
    on('pointercancel', release);
  }

  /** The day under a finger. The lights come first. */
  private dayAt(x: number, y: number): number | null {
    const { last, ridges, lights } = this.scene!;
    const at = this.camera();
    const nearest = (places: [number, { x: number; y: number }][], reach: number) => {
      let best: number | null = null;
      for (const [day, place] of places) {
        const away = Math.hypot(place.x - x, place.y - y);
        if (away < reach) [best, reach] = [day, away];
      }
      return best;
    };
    return (
      nearest([...lights.keys()].map((day) => [day, at(day / last, 0, 1)]), 18) ??
      nearest(ridges.flatMap(({ byDay }, i) => [...byDay].map(([day, value]): [number, { x: number; y: number }] => [day, at(day / last, value, depthOfRidge(i, ridges.length))])), 34)
    );
  }
}

const SMALL = "400 11px 'DM Sans', sans-serif";
const NAME = "500 12px 'DM Sans', sans-serif";

function shorten(pen: CanvasRenderingContext2D, name: string, room: number): string {
  pen.font = NAME;
  if (pen.measureText(name).width <= room) return name;
  let short = name;
  while (short.length > 1 && pen.measureText(`${short}…`).width > room) short = short.slice(0, -1);
  return `${short.trim()}…`;
}
