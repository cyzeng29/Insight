import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { addDays, daysBetween, formatDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { camera, depthOf, depthOfRidge, land, limit, makeRoom, MOST_PITCH, MOST_YAW, softness, VIEWS, type View } from '../core/landscape.ts';
import { mayShow } from '../core/patterns.ts';
import type { Measure, Rating } from '../core/ratings.ts';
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
      return byDay.size > 0 ? [{ measure, byDay, parts: land(byDay, last) }] : [];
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
  /** The measure that is lifted out. */
  const [lifted, setLifted] = useState<string | null>(null);
  const [aim, setAim] = useState<keyof typeof VIEWS | null>('side');
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const painter = useRef<Painter>(null);
  /** How it was turned stays when an entry is opened and closed again. */
  const kept = useRef<Turned>({ view: { ...VIEWS.side }, risen: 0 });

  useEffect(() => {
    if (!canvas.current) return;
    const one = new Painter(canvas.current, names.current!, kept.current, setDay, () => setAim(null));
    painter.current = one;
    one.show(scene, day, lifted);
    return () => one.end();
  }, [scene.ridges.length > 0]);
  useLayoutEffect(() => painter.current?.show(scene, day, lifted), [scene, day, lifted]);
  useEffect(() => setDay(null), [from, props.to]);

  if (scene.ridges.length === 0) return <p className="muted">Nothing was rated in these days.</p>;
  const averages = scene.ridges.map(({ measure, byDay }) => {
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
      <div className="landscape-stage">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`Ratings from 0 to 10 over ${scene.last + 1} days, as ridges. ${averages.join('; ')}. ${[...scene.lights.values()].flat().length} entries.`}
        />
        {/* The painter moves each name to its ridge. */}
        <div ref={names} className="landscape-names" role="group" aria-label="Lift one out">
          {scene.ridges.map(({ measure }) => (
            <button
              key={measure.id}
              aria-pressed={lifted === measure.id}
              className={lifted && lifted !== measure.id ? 'is-faded' : undefined}
              style={{ '--color': `var(--m${measure.slot})` } as CSSProperties}
              onClick={() => setLifted(lifted === measure.id ? null : measure.id)}
            >
              <span>
                <i /> {measure.name}
              </span>
            </button>
          ))}
        </div>
      </div>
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
        <p className="muted small">
          {lifted
            ? `Each dot is one day. The hill is the average of the days around it, about ${Math.round(softness(scene.last) * 2 + 1)} at a time.`
            : 'Tap a name to lift it out, and drag to turn. The moons in front are your entries.'}
        </p>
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
  private lifted: string | null = null;
  /** How far each ridge is lifted out, from 0 to 1. */
  private readonly lifts = new Map<string, number>();
  private readonly names: HTMLElement;
  private readonly turned: Turned;
  private aim: View | null = null;
  private speed = 0;
  private held = false;
  private frame = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, names: HTMLElement, turned: Turned, onDay: (day: number | null) => void, onTurn: () => void) {
    this.canvas = canvas;
    this.names = names;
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

  show(scene: Scene, day: number | null, lifted: string | null): void {
    this.scene = scene;
    this.lifted = lifted;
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
    for (const { measure } of this.scene.ridges) {
      const goal = measure.id === this.lifted ? 1 : 0;
      const now = this.lifts.get(measure.id) ?? 0;
      if (now === goal) continue;
      const next = now + (goal - now) * (1 - Math.exp(-dt * 9));
      const there = this.still.matches || Math.abs(goal - next) < 0.004;
      this.lifts.set(measure.id, there ? goal : next);
      moving ||= !there;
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

  /** How far a ridge is lifted out. The last ones already stand at the top of the picture. */
  private up(i: number): number {
    return 2.6 * depthOf(this.turned.view) * (0.1 + 0.9 * depthOfRidge(i, this.scene!.ridges.length));
  }

  /** Room above for a ridge that is lifted out, and below for the dates. */
  private camera() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const deep = depthOf(this.turned.view);
    const [left, top] = [30 - 14 * deep, 14 + 14 * deep];
    return camera(this.turned.view, { left, top, width: width - left - 16, height: height - top - 38 }, this.scene!.ridges.length);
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
    const light = isLight();
    const at = this.camera();
    const deep = depthOf(this.turned.view);
    const along = (day: number) => day / last;
    pen.lineJoin = pen.lineCap = 'round';
    pen.textBaseline = 'middle';
    const line = (points: { x: number; y: number }[], style: string, wide = 1) => {
      pen.beginPath();
      for (const { x, y } of points) pen.lineTo(x, y);
      pen.strokeStyle = style;
      pen.lineWidth = wide;
      pen.stroke();
    };
    const dot = ({ x, y }: { x: number; y: number }, size: number, style: string) => {
      pen.beginPath();
      pen.arc(x, y, size, 0, 2 * Math.PI);
      pen.fillStyle = style;
      pen.fill();
    };
    const write = (words: string, x: number, y: number, style: string, align: CanvasTextAlign) => {
      pen.font = SMALL;
      pen.textAlign = align;
      pen.fillStyle = style;
      pen.fillText(words, x, y);
    };

    // The ground, with a line for every date that is named.
    line([at(0, 0, 0), at(0, 0, 1), at(1, 0, 1), at(1, 0, 0)], ink(text, 0.1 * deep));
    for (const { day, text: name } of marks) {
      line([at(along(day), 0, 0), at(along(day), 0, 1)], ink(text, 0.1 * deep));
      const { x, y } = at(along(day), 0, 1);
      write(name, x, y + 19, ink(color('muted'), 1), x < 24 ? 'left' : 'center');
    }

    const most = Math.max(0, ...this.lifts.values());
    const one = (i: number, lift: number) => {
      const { measure, parts, byDay } = ridges[i]!;
      const depth = depthOfRidge(i, ridges.length);
      const own = light ? mix(color(`m${measure.slot}`), color('ink'), 0.12) : color(`m${measure.slot}`);
      const rise = limit(this.turned.risen * 1.9 - (i / ridges.length) * 0.9, 0, 1);
      const tall = 1 - (1 - rise) ** 3;
      const up = this.up(i) * lift;
      const spot = (day: number, value: number) => at(along(day), value * tall + up, depth);
      // The scale: in every lane of the plain graph, and behind a ridge that is lifted out.
      for (const value of [0, 5, 10]) {
        const seen = Math.max(lift, value === 5 ? 0 : 1 - deep);
        if (seen < 0.02) continue;
        line([spot(0, value), spot(last, value)], ink(text, 0.18 * seen));
        const { x, y } = spot(0, value);
        const beside = x > 26;
        write(String(value), beside ? x - 7 : x, beside ? y : y - 8, ink(color('muted'), seen), beside ? 'right' : 'left');
      }
      // Far ridges are paler, as in haze.
      const near = 0.55 + 0.45 * Math.max(depth, lift, 1 - deep);
      for (const { points } of parts) {
        const crest = points.map(({ day, value }) => spot(day, value));
        const feet = [points.at(-1)!, points[0]!].map(({ day }) => spot(day, 0));
        const [high, low] = [Math.min(...crest.map(({ y }) => y)), Math.max(...feet.map(({ y }) => y))];
        // Solid, so that it hides what is behind it. It gets darker toward the valley, so that the next crest stands out.
        const shade = pen.createLinearGradient(0, high, 0, Math.max(low, high + 1));
        shade.addColorStop(0, ink(mix(ground, own, 0.62 * near), 1));
        shade.addColorStop(1, ink(mix(ground, own, 0.1), 1));
        pen.beginPath();
        for (const { x, y } of [...crest, ...feet]) pen.lineTo(x, y);
        pen.fillStyle = shade;
        pen.fill();
        line(crest, ink(mix(ground, own, near), 1), 2);
      }
      if (lift > 0) for (const [day, value] of byDay) dot(spot(day, value), last > 100 ? 1.6 : 2.4, ink(text, 0.85 * lift));
      const chosen = this.day === null ? undefined : byDay.get(this.day);
      if (chosen !== undefined) {
        line([spot(this.day!, 0), spot(this.day!, chosen)], ink(text, 0.7));
        dot(spot(this.day!, chosen), 3.8, ink(text, 1));
      }
    };
    pen.globalAlpha = 1 - 0.8 * most;
    ridges.forEach((_, i) => one(i, 0));
    // Above all others, or the ones in front would still hide it.
    ridges.forEach(({ measure }, i) => {
      const lift = this.lifts.get(measure.id) ?? 0;
      pen.globalAlpha = lift;
      if (lift > 0) one(i, lift);
    });
    pen.globalAlpha = 1;

    // The entries, as small moons along the shore.
    for (const day of lights.keys()) {
      const place = at(along(day), 0, 1);
      const chosen = day === this.day;
      dot(place, (chosen ? 4.4 : 2.4) * place.scale, ink(chosen ? color('alert') : light ? color('ink') : color('paper'), this.turned.risen));
    }
    if (this.day !== null) line([at(along(this.day), 0, 0), at(along(this.day), 0, 1)], ink(color('alert'), 0.8));

    // The names stand on the left ends, just below the crest. There every ridge can be seen beside the one in front of it.
    let lowest = 0;
    const ends = ridges.map(({ measure, parts }, i) => {
      const { day, value } = parts[0]!.points[0]!;
      const { x, y } = at(along(day), value + (this.lifts.get(measure.id) ?? 0) * this.up(i), depthOfRidge(i, ridges.length));
      lowest = Math.max(lowest + 1, y + 17);
      return { x: Math.max(4, x + 2), y: lowest };
    });
    const places = makeRoom(ends.map(({ y }) => y), 40, 24, height - 44);
    [...this.names.children].forEach((name, i) => {
      if (ends[i]) (name as HTMLElement).style.transform = `translate(${ends[i].x}px, ${places[i]}px) translateY(-50%)`;
    });
  }

  private listen(signal: AbortSignal): void {
    // The names lie on top of the picture, so a turn can begin on them too.
    const stage = this.canvas.parentElement!;
    let from: { id: number; x: number; y: number; far: boolean; at: number } | null = null;
    const on = (name: string, action: (event: PointerEvent) => void) => stage.addEventListener(name, action as EventListener, { signal });
    on('pointerdown', (event) => {
      // A mouse that let go beside the picture before it turned was never heard to end.
      if (event.button !== 0 || (from && from.id !== event.pointerId)) return;
      from = { id: event.pointerId, x: event.clientX, y: event.clientY, far: false, at: event.timeStamp };
      this.speed = 0;
    });
    on('pointermove', (event) => {
      if (from?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
      if (!from.far && Math.hypot(dx, dy) < 7) return;
      if (!from.far) {
        this.onTurn();
        // Only now, or a name could not be tapped.
        stage.setPointerCapture(event.pointerId);
      }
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
      const tap = !from.far && event.type === 'pointerup' && !(event.target as Element).closest('button');
      from = null;
      this.wake();
      const box = stage.getBoundingClientRect();
      if (tap) this.onDay(this.dayAt(event.clientX - box.left, event.clientY - box.top));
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
      nearest(ridges.flatMap(({ measure, byDay }, i) => this.lifted && this.lifted !== measure.id ? [] : [...byDay].map(([day, value]): [number, { x: number; y: number }] => [day, at(day / last, value + (this.lifted ? this.up(i) : 0), depthOfRidge(i, ridges.length))])), 34)
    );
  }
}

const SMALL = "400 11px 'DM Sans', sans-serif";
