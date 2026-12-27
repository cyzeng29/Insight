import { useLayoutEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { addDays, formatDate } from '../core/dates.ts';
import { moonPath, passing, SKY, spotsFor, type Look, type Spot } from '../core/moons.ts';

interface Props {
  label: string;
  /** Any month, 0 is the one that is shown. Null is one that cannot be opened. */
  look: (away: -1 | 0 | 1) => Look | null;
  chosen: string | null;
  /** The color of the rings, if a rating is shown. */
  color?: string;
  dayLabel: (date: string) => string;
  onChoose: (date: string) => void;
  onMonth: (away: -1 | 1) => void;
}

const PASS = 1000;
const TURN = 500;
/** How far a finger goes for a whole month, and how far it has to go at least. */
const SWIPE = 260;
const ENOUGH = 0.24;
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface Motion {
  /** What is on the screen now. */
  drawn: Spot[] | null;
  from: Spot[];
  to: Spot[];
  part: number;
  way: -1 | 0 | 1;
  /** A finger has already moved this far into the next month. */
  carried: boolean;
  frame: number;
}

/** The nights of a month as moons. A swipe pulls the light over to the next month. */
export function MonthOfMoons({ label, look, chosen, color, dayLabel, onChoose, onMonth }: Props) {
  const now = look(0)!;
  const { weeks, today } = now;
  const month = weeks[1]![0]!.slice(0, 7);
  const spots = useMemo(() => spotsFor(now), [month, now.nights, now.values, today]);
  const picture = useRef<SVGSVGElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const shown = useRef(month);
  const motion = useRef<Motion>({ drawn: null, from: [], to: [], part: 1, way: 0, carried: false, frame: 0 });
  const drag = useRef<{ x: number; y: number; at: number; way: -1 | 0 | 1; moved: boolean } | null>(null);

  function draw() {
    const { from, to, part, way } = motion.current;
    const all = passing(from, to, part, way);
    motion.current.drawn = all;
    const svg = picture.current;
    if (!svg) return;
    svg.querySelectorAll<SVGGElement>('.moon').forEach((moon, i) => {
      const { x, y, r, full, arc, rated } = all[i]!;
      const [disc, lit, track, ring] = moon.children as unknown as [Element, Element, SVGElement, SVGElement];
      moon.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      moon.classList.toggle('is-dot', r < SKY.dot + 0.2);
      disc.setAttribute('r', r.toFixed(2));
      lit.setAttribute('d', moonPath(r, full));
      track.style.opacity = `${rated * 0.3}`;
      ring.style.opacity = `${rated}`;
      ring.setAttribute('stroke-dasharray', `${Math.max(0.001, arc).toFixed(4)} 1`);
    });
    svg.classList.toggle('is-passing', part < 1 && way !== 0);
  }

  /** Goes on to 1, or back to 0. */
  function run(goal: 0 | 1) {
    const now = motion.current;
    cancelAnimationFrame(now.frame);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      now.part = goal;
      return draw();
    }
    let last = 0;
    const step = (time: number) => {
      const length = now.way === 0 ? TURN : PASS;
      if (last) now.part += ((goal ? 1 : -1) * Math.min(50, time - last)) / length;
      last = time;
      const done = goal ? now.part >= 1 : now.part <= 0;
      if (done) now.part = goal;
      draw();
      if (!done) now.frame = requestAnimationFrame(step);
    };
    now.frame = requestAnimationFrame(step);
  }

  // Also when the page comes back: a page that was just written lights its moon.
  useLayoutEffect(() => {
    const now = motion.current;
    const way = shown.current === month ? 0 : month > shown.current ? 1 : -1;
    shown.current = month;
    if (now.carried) {
      now.to = spots;
      now.carried = false;
      run(1);
    } else if (!now.drawn) {
      // The first look: the moons come out one after the other.
      Object.assign(now, { from: spots.map((spot) => ({ ...spot, full: 0 })), to: spots, part: 0.25, way: -1 });
      draw();
      run(1);
    } else {
      Object.assign(now, { from: now.drawn, to: spots, part: 0, way });
      draw();
      run(1);
    }
    return () => cancelAnimationFrame(now.frame);
  }, [spots]);

  // Swiping

  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, way: 0, moved: false };
  }
  function move(event: PointerEvent) {
    const at = drag.current;
    if (!at) return;
    const dx = event.clientX - at.x;
    if (!at.moved) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(event.clientY - at.y)) return;
      at.moved = true;
      grid.current!.setPointerCapture(event.pointerId);
      cancelAnimationFrame(motion.current.frame);
    }
    const way = dx < 0 ? 1 : -1;
    const next = look(way);
    if (way !== at.way) {
      at.way = way;
      Object.assign(motion.current, { from: spots, to: next ? spotsFor(next) : spots.map((spot) => ({ ...spot, full: 0 })), way });
    }
    // Where there is no other month, the light only gives way a little.
    motion.current.part = next ? Math.min(0.96, Math.abs(dx) / SWIPE) : 0.3 * (1 - Math.exp(-Math.abs(dx) / 160));
    draw();
  }
  function up(event: PointerEvent) {
    const at = drag.current;
    if (!at?.moved) return void (drag.current = null);
    // The click that follows is not a tap on a moon.
    setTimeout(() => (drag.current = null));
    const quick = motion.current.part / Math.max(1, event.timeStamp - at.at) > 0.0011;
    if (event.type === 'pointerup' && at.way !== 0 && look(at.way) && (quick || motion.current.part > ENOUGH)) {
      motion.current.carried = true;
      onMonth(at.way);
    } else run(0);
  }

  function key(event: KeyboardEvent, date: string) {
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const months = ({ PageUp: -1, PageDown: 1 } as const)[event.key as 'PageUp'];
    if (months && look(months)) onMonth(months);
    const next = days && addDays(date, days);
    if (next && next <= today && next.startsWith(month)) grid.current!.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
    if (months || days) event.preventDefault();
  }

  const last = weeks.flat().findLast((date) => date && date <= today);
  const focused = chosen ?? last;
  const at = (date: string | null) => (date ? spots[weeks.flat().indexOf(date)] : undefined);
  const [tonight, ring] = [at(today), at(chosen)];
  const row = weeks.findIndex((week) => week.includes(today));
  return (
    <div className="moons-month" style={{ '--color': color } as CSSProperties}>
      <div className="moons-days" aria-hidden="true">
        {DAY_NAMES.map((name) => (
          <span key={name}>{name[0]}</span>
        ))}
      </div>
      <div
        ref={grid}
        className="moons-grid"
        role="grid"
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(event) => drag.current?.moved && event.stopPropagation()}
        style={{ gridTemplateRows: `repeat(${Math.max(5, weeks.length)}, minmax(0, 1fr))` }}
      >
        <svg ref={picture} viewBox={`0 0 ${SKY.width} ${SKY.height}`} aria-hidden="true">
          {tonight && (
            <g className="moons-tonight" transform={`translate(${tonight.x} ${tonight.y})`}>
              <circle r={tonight.r + 3.6} />
              <circle r={tonight.r} />
              {(row === weeks.length - 1 || weeks.length < 6) && <text y={tonight.r + 14.5}>tonight</text>}
            </g>
          )}
          {ring && <circle className="moons-chosen" r={ring.r + (color ? 7.2 : 4.6)} style={{ transform: `translate(${ring.x}px, ${ring.y}px)` }} />}
          {spots.map((_, i) => (
            <g key={i} className={weeks.flat()[i] === today ? 'moon is-tonight' : 'moon'}>
              <circle />
              <path />
              <circle r={SKY.r + 1.6} />
              <circle r={SKY.r + 1.6} pathLength="1" transform="rotate(-90)" />
            </g>
          ))}
        </svg>
        {weeks.map((week, i) => (
          <div key={i} role="row">
            {week.map((date, day) =>
              date === null ? (
                <span key={day} role="gridcell" />
              ) : date > today ? (
                <span key={day} role="gridcell" aria-label={`${formatDate(date, { month: 'long', day: 'numeric' })}, still to come`} aria-disabled="true" />
              ) : (
                <span key={day} role="gridcell" aria-selected={date === chosen}>
                  <button
                    data-date={date}
                    aria-label={dayLabel(date)}
                    tabIndex={date === focused ? 0 : -1}
                    onClick={() => onChoose(date)}
                    onKeyDown={(event) => key(event, date)}
                  />
                </span>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
