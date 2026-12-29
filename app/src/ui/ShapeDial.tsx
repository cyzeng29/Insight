import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { ofNight } from '../core/patterns.ts';
import { leavesOf, TOP, type Measure } from '../core/ratings.ts';
import { angleOf, around, Corner, cornerOf, Glass, HUB, Leaves, place, Stage, STEP, VIEW, Web } from './Shape.tsx';

interface Props {
  /** What is rated, such as "Today". */
  label: string;
  /** For another day than today, the night has another name. */
  isToday: boolean;
  measures: Measure[];
  values: Map<string, number>;
  /** The averages before this day. Empty on a hard day: then nothing is compared. */
  usual: Map<string, number>;
  /** Null takes the rating back. */
  onRate: (measureId: string, value: number | null) => void;
  /** What the picture means, right below it. */
  children?: ReactNode;
}

/** A corner being dragged. It follows the finger, and snaps to a whole number when it is let go. */
interface Pull {
  id: string;
  at: number;
}

const clamp = (value: number) => Math.max(0, Math.min(TOP, value));
/** How far a finger moves before it is dragging and not tapping. */
const SLOP = 6;
/** Half the size of what can be touched around a corner. */
const TOUCH = 24;

/** All ratings of a day as one shape. Drag a corner, tap where it should be, or use the buttons below. */
export function ShapeDial({ label, isToday, measures, values, usual, onRate, children }: Props) {
  const [chosen, setChosen] = useState(measures[0]?.id);
  const [pull, setPull] = useState<Pull | null>(null);
  const active = measures.find(({ id }) => id === (pull?.id ?? chosen)) ?? measures[0];
  if (!active) return null;

  const night = isToday ? 'last night' : 'the night before';
  const saved = values.get(active.id);
  const shown = pull ? Math.round(pull.at) : saved;
  const step = (by: number) => onRate(active.id, saved === undefined ? TOP / 2 : clamp(saved + by));
  const dial = { label, measures, values, usual, onRate, active, pull, night, onChoose: setChosen, onPull: setPull };
  return (
    <>
      {measures.length > 2 ? <Dial {...dial} /> : <Bars {...dial} />}
      {children}
      <div className="fits">
        <div className="glass reading">
          <h2>
            {active.name}
            {ofNight(active) && <small> {night}</small>}
          </h2>
          <div className="reading-steps">
            <button className="icon-button" aria-label={`${active.name}: one less`} disabled={saved === 0} onClick={() => step(-1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 12h12" />
              </svg>
            </button>
            <output aria-hidden="true">{shown ?? '–'}</output>
            <button className="icon-button" aria-label={`${active.name}: one more`} disabled={saved === TOP} onClick={() => step(1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 12h12M12 6v12" />
              </svg>
            </button>
          </div>
          <p className="muted small reading-ends">
            <span>0 {active.low || 'low'}</span>
            <span>10 {active.high || 'high'}</span>
          </p>
          <button className="soft-link" aria-label={`Clear ${active.name}`} disabled={saved === undefined} onClick={() => onRate(active.id, null)}>
            Clear
          </button>
        </div>
      </div>
    </>
  );
}

interface DialProps extends Omit<Props, 'isToday' | 'children'> {
  night: string;
  active: Measure;
  pull: Pull | null;
  onChoose: (measureId: string) => void;
  onPull: (pull: Pull | null) => void;
}

interface Gesture {
  /** The finger that began it. Others, such as a palm, are ignored. */
  pointer: number;
  id: string;
  /** Held by the corner, which never scrolls the page. */
  knob: boolean;
  x: number;
  y: number;
  /** Between the finger and the corner, so that it does not jump when it is touched. */
  offset: number;
  moved: boolean;
}

function Dial({ label, night, measures, values, usual, onRate, active, pull, onChoose, onPull }: DialProps) {
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const count = measures.length;
  const indexOf = (id: string) => measures.findIndex((one) => one.id === id);
  /** What is not rated waits where it usually is, or half way. */
  const goalOf = ({ id }: Measure) => (pull?.id === id ? pull.at : (values.get(id) ?? Math.round(usual.get(id) ?? TOP / 2)));
  const numberOf = (id: string) => (pull?.id === id ? Math.round(pull.at) : values.get(id));
  const goals = measures.map(goalOf);
  /** Only what is rated has an outline. Read on every frame, so it is always the latest. */
  const rated = useRef<boolean[]>([]);
  rated.current = measures.map(({ id }) => numberOf(id) !== undefined);
  const now = useSpring(goals, pull ? indexOf(pull.id) : -1, paint);

  /** Moves everything that hangs on the numbers, outside of React: this runs on every frame. */
  function paint(at: number[]) {
    // A corner that is not rated has none: there the outline goes through the middle.
    const points = at.map((value, i) => (rated.current[i] ? cornerOf(i, count, value) : [0, 0]).map((n) => n.toFixed(2)).join(' '));
    const d = rated.current.filter(Boolean).length > 1 ? `M ${points.join(' L ')} Z` : '';
    root.current!.querySelectorAll('[data-shape]').forEach((one) => one.setAttribute('d', d));
    const spots = at.map((value, i) => cornerOf(i, count, value));
    root.current!.querySelectorAll<HTMLElement>('.knob').forEach((one, i) => {
      const [x, y] = spots[i]!;
      one.style.transform = `translate(${(x / VIEW.width) * 100}cqw, ${(y / VIEW.width) * 100}cqw)`;
    });
    root.current!.querySelectorAll('.sprout').forEach((one, i) => one.setAttribute('transform', `translate(${spots[i]!.join(' ')}) rotate(${angleOf(i, count)})`));
  }

  /** From the middle of the web, in its own units. */
  function spot(event: PointerEvent) {
    const box = root.current!.getBoundingClientRect();
    const scale = VIEW.width / box.width;
    return [(event.clientX - box.left - box.width / 2) * scale, (event.clientY - box.top - box.height / 2) * scale] as const;
  }
  /** The number at a point, measured along the line of a corner. */
  function reach(i: number, x: number, y: number): number {
    const [dx, dy] = place(angleOf(i, count), 1);
    return (x * dx + y * dy - HUB) / STEP;
  }

  function down(event: PointerEvent) {
    if (event.button !== 0 || gesture.current) return;
    const [x, y] = spot(event);
    const turn = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    const toward = Math.round((turn / 360) * count) % count;
    // The corner under the finger. Low ones are close to each other: then the direction counts too.
    const near = now.current
      .map((value, i) => {
        const [cx, cy] = cornerOf(i, count, value);
        return { i, away: Math.hypot(x - cx, y - cy) + (i === toward ? 0 : 6) };
      })
      .sort((a, b) => a.away - b.away)[0]!;
    const knob = near.away < TOUCH;
    const i = knob ? near.i : toward;
    const { id } = measures[i]!;
    onChoose(id);
    // On the names around the web, a tap only chooses.
    if (!knob && Math.hypot(x, y) > HUB + (TOP + 1) * STEP) return;
    gesture.current = { pointer: event.pointerId, id, knob, x, y, offset: knob ? now.current[i]! - reach(i, x, y) : 0, moved: false };
    root.current!.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent) {
    const held = gesture.current;
    if (held?.pointer !== event.pointerId) return;
    const [x, y] = spot(event);
    if (!held.moved && Math.hypot(x - held.x, y - held.y) < SLOP) return;
    held.moved = true;
    onPull({ id: held.id, at: clamp(reach(indexOf(held.id), x, y) + held.offset) });
  }

  function up(event: PointerEvent) {
    const held = gesture.current;
    if (held?.pointer !== event.pointerId) return;
    gesture.current = null;
    onPull(null);
    const [x, y] = spot(event);
    const i = indexOf(held.id);
    if (held.moved) return onRate(held.id, Math.round(clamp(reach(i, x, y) + held.offset)));
    // A tap says where the corner should be. Right on one that is rated, it only chooses it.
    if (!values.has(held.id) || Math.abs(held.offset) > 1 || !held.knob) onRate(held.id, Math.round(clamp(reach(i, held.x, held.y))));
  }

  /** The page scrolls instead, so nothing was meant. */
  function cancel(event: PointerEvent) {
    if (gesture.current?.pointer !== event.pointerId) return;
    gesture.current = null;
    onPull(null);
  }

  const averages = measures.map(({ id }) => usual.get(id));
  return (
    <div
      ref={root}
      className={pull ? 'dial is-pulled' : 'dial'}
      role="group"
      aria-label={`${label}, from 0 to 10`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
    >
      <Stage
        corners={measures.map(({ id, name }, i) => (
          <Corner key={id} i={i} count={count} name={name} active={id === active.id}>
            {numberOf(id) ?? '–'}
          </Corner>
        ))}
      >
        <Web count={count} />
        {measures.map((measure) => (
          <g key={measure.id} className="sprout">
            <Leaves count={leavesOf(measure, numberOf(measure.id), usual.get(measure.id))} />
          </g>
        ))}
        <Glass />
        {averages.filter((one) => one !== undefined).length > 2 && <path d={around(averages)} className="shape-usual" />}
      </Stage>
      {measures.map((measure, i) => (
        <div
          key={measure.id}
          className="knob"
          style={{ '--turn': `${angleOf(i, count)}deg` } as CSSProperties}
          data-active={measure === active || undefined}
          data-empty={numberOf(measure.id) === undefined || undefined}
          data-held={pull?.id === measure.id || undefined}
        >
          <Slider measure={measure} value={values.get(measure.id)} night={ofNight(measure) ? night : ''} onChoose={() => onChoose(measure.id)} onRate={(value) => onRate(measure.id, value)} />
          <output aria-hidden="true">{numberOf(measure.id)}</output>
        </div>
      ))}
    </div>
  );
}

/** Moves numbers to their goals like springs. The one that is held follows at once. Stops when all of them rest. */
function useSpring(goals: number[], held: number, paint: (at: number[]) => void) {
  const at = useRef<number[]>([]);
  const speed = useRef<number[]>([]);
  useLayoutEffect(() => {
    // It opens from a small shape.
    if (at.current.length !== goals.length) [at.current, speed.current] = [goals.map((goal) => goal * 0.55), goals.map(() => 0)];
    let frame = 0;
    let before = 0;
    function step(time: number) {
      const passed = before ? Math.min(0.034, (time - before) / 1000) : 1 / 60;
      before = time;
      let moving = false;
      goals.forEach((goal, i) => {
        if (i === held) return void ([at.current[i], speed.current[i]] = [goal, 0]);
        // Two small steps are steadier than a large one.
        for (let n = 0; n < 2; n++) {
          speed.current[i]! += (240 * (goal - at.current[i]!) - 19 * speed.current[i]!) * (passed / 2);
          at.current[i]! += speed.current[i]! * (passed / 2);
        }
        if (Math.abs(goal - at.current[i]!) < 0.01 && Math.abs(speed.current[i]!) < 0.05) [at.current[i], speed.current[i]] = [goal, 0];
        else moving = true;
      });
      paint(at.current);
      if (moving) frame = requestAnimationFrame(step);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      [at.current, speed.current] = [[...goals], goals.map(() => 0)];
      paint(at.current);
    } else {
      paint(at.current);
      frame = requestAnimationFrame(step);
    }
    return () => cancelAnimationFrame(frame);
  }, [goals.join(), held]);
  // A corner that is new on the page finds its place.
  useLayoutEffect(() => paint(at.current));
  return at;
}

/** One or two things do not make a shape, so they are bars. */
function Bars({ label, night, measures, values, onRate, active, pull, onChoose, onPull }: DialProps) {
  const finger = useRef<number | null>(null);
  const at = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return clamp(((event.clientX - box.left) / box.width) * TOP);
  };
  return (
    <div className={pull ? 'bars is-pulled' : 'bars'} role="group" aria-label={`${label}, from 0 to 10`}>
      {measures.map((measure) => {
        const { id, name } = measure;
        const now = pull?.id === id ? pull.at : values.get(id);
        const end = (kept: boolean) => (event: PointerEvent<HTMLElement>) => {
          if (finger.current !== event.pointerId) return;
          finger.current = null;
          onPull(null);
          if (kept) onRate(id, Math.round(at(event)));
        };
        return (
          <div key={id} className="bar-row" data-active={measure === active || undefined}>
            <p aria-hidden="true">
              <span>{name}</span> <b>{now === undefined ? '–' : Math.round(now)}</b>
            </p>
            <div
              className="bar-track"
              data-empty={now === undefined || undefined}
              style={{ '--part': (now ?? TOP / 2) / TOP } as CSSProperties}
              onPointerDown={(event) => {
                if (event.button !== 0 || finger.current !== null) return;
                finger.current = event.pointerId;
                event.currentTarget.setPointerCapture(event.pointerId);
                onChoose(id);
              }}
              onPointerMove={(event) => finger.current === event.pointerId && onPull({ id, at: at(event) })}
              onPointerUp={end(true)}
              onPointerCancel={end(false)}
            >
              <i />
              <Slider measure={measure} value={values.get(id)} night={ofNight(measure) ? night : ''} onChoose={() => onChoose(id)} onRate={(value) => onRate(id, value)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface SliderProps {
  measure: Measure;
  value?: number;
  night: string;
  onChoose: () => void;
  onRate: (value: number) => void;
}

/** A real slider, out of sight, for VoiceOver and the keyboard. */
function Slider({ measure, value, night, onChoose, onRate }: SliderProps) {
  const scale = useId();
  const change = (next: number) => {
    // The first step from "not rated" lands in the middle.
    const first = value === undefined && Math.abs(next - TOP / 2) === 1;
    onRate(first ? TOP / 2 : next);
  };
  return (
    <>
      <input
        type="range"
        min={0}
        max={TOP}
        step={1}
        value={value ?? TOP / 2}
        aria-label={measure.name}
        aria-valuetext={value === undefined ? 'Not rated' : `${value} of 10`}
        aria-describedby={scale}
        onFocus={onChoose}
        onChange={(event) => change(Number(event.target.value))}
        onKeyDown={(event) => {
          if (!/^\d$/.test(event.key) || event.metaKey || event.ctrlKey) return;
          event.preventDefault();
          onRate(Number(event.key));
        }}
      />
      <span id={scale} hidden>
        {`${night && `For ${night}. `}0 is ${measure.low || 'low'}, 10 is ${measure.high || 'high'}`}
      </span>
    </>
  );
}
