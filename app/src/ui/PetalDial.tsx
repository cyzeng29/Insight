import { useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ofNight } from '../core/patterns.ts';
import { TOP, type Measure } from '../core/ratings.ts';
import { angleOf, color, HUB, Petal, place, RIM, STEP, VIEW } from './Flower.tsx';

interface Props {
  /** What is rated, such as "Today". */
  label: string;
  /** For another day than today, the night has another name. */
  isToday: boolean;
  measures: Measure[];
  values: Map<string, number>;
  /** Null takes the rating back. */
  onRate: (measureId: string, value: number | null) => void;
}

/** A petal being pulled. It follows the finger, and snaps to a whole number when it is let go. */
interface Pull {
  id: string;
  at: number;
}

const clamp = (value: number) => Math.max(0, Math.min(TOP, value));
/** How far a finger moves before it is pulling and not tapping. */
const SLOP = 6;

/** One dial for all ratings of a day. Pull a petal outward, tap where it should end, or use the ruler. */
export function PetalDial({ label, isToday, measures, values, onRate }: Props) {
  const [chosen, setChosen] = useState(measures[0]?.id);
  const [pull, setPull] = useState<Pull | null>(null);
  const active = measures.find(({ id }) => id === (pull?.id ?? chosen)) ?? measures[0];
  if (!active) return null;

  const night = isToday ? 'last night' : 'the night before';
  const saved = values.get(active.id);
  const shown = pull ? Math.round(pull.at) : saved;
  return (
    <>
      <Dial {...{ label, measures, values, onRate, active, pull, shown, night }} onChoose={setChosen} onPull={setPull} />
      <div className="reading">
        <div className="reading-top">
          <h2>
            <i className="spot" style={{ background: color(active) }} /> {active.name}
            {ofNight(active) && <small> {night}</small>}
          </h2>
          {saved === undefined ? (
            !pull && <p className="muted small">Not rated</p>
          ) : (
            <button className="soft-link" aria-label={`Clear ${active.name}`} onClick={() => onRate(active.id, null)}>
              Clear
            </button>
          )}
        </div>
        <Ruler
          measure={active}
          value={shown}
          onPull={(at) => setPull(at === null ? null : { id: active.id, at })}
          onRate={(value) => onRate(active.id, value)}
        />
      </div>
    </>
  );
}

interface DialProps extends Omit<Props, 'isToday'> {
  night: string;
  active: Measure;
  pull: Pull | null;
  shown?: number;
  onChoose: (measureId: string) => void;
  onPull: (pull: Pull | null) => void;
}

interface Gesture {
  /** The finger that began it. Others, such as a palm, are ignored. */
  pointer: number;
  id: string;
  /** Pulled by the knob, which never scrolls the page. */
  knob: boolean;
  x: number;
  y: number;
  /** Between the finger and the tip, so that a petal does not jump when it is touched. */
  offset: number;
  moved: boolean;
}

function Dial({ label, night, measures, values, onRate, active, pull, shown, onChoose, onPull }: DialProps) {
  const stage = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const angle = (id: string) => angleOf(measures.findIndex((one) => one.id === id), measures.length);

  /** From the middle of the dial, in its own units. */
  function spot(event: PointerEvent) {
    const box = stage.current!.getBoundingClientRect();
    const scale = VIEW / box.width;
    return [(event.clientX - box.left) * scale - VIEW / 2, (event.clientY - box.top) * scale - VIEW / 2] as const;
  }
  /** The number at a point, measured along a petal. */
  function reach(id: string, x: number, y: number): number {
    const [dx, dy] = place(angle(id), 1);
    return (x * dx + y * dy - HUB) / STEP;
  }

  function down(event: PointerEvent) {
    if (event.button !== 0 || gesture.current) return;
    const [x, y] = spot(event);
    const knob = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-knob]')?.dataset.knob : undefined;
    const distance = Math.hypot(x, y);
    if (!knob && (distance < HUB - 12 || distance > VIEW / 2)) return;
    const turn = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    const id = knob ?? measures[Math.round((turn / 360) * measures.length) % measures.length]!.id;
    const offset = knob ? (values.get(id) ?? 0) - reach(id, x, y) : 0;
    gesture.current = { pointer: event.pointerId, id, knob: !!knob, x, y, offset, moved: false };
    stage.current!.setPointerCapture(event.pointerId);
    onChoose(id);
  }

  function move(event: PointerEvent) {
    const now = gesture.current;
    if (now?.pointer !== event.pointerId) return;
    const [x, y] = spot(event);
    if (!now.moved && Math.hypot(x - now.x, y - now.y) < SLOP) return;
    now.moved = true;
    onPull({ id: now.id, at: clamp(reach(now.id, x, y) + now.offset) });
  }

  function up(event: PointerEvent) {
    const now = gesture.current;
    if (now?.pointer !== event.pointerId) return;
    gesture.current = null;
    onPull(null);
    const [x, y] = spot(event);
    if (now.moved) return onRate(now.id, Math.round(clamp(reach(now.id, x, y) + now.offset)));
    // A tap says where the petal ends. On a name, or on the tip of an open petal, it only chooses it.
    const chooses = (now.knob && values.has(now.id)) || Math.hypot(x, y) > RIM.middle - RIM.width / 2;
    if (!chooses) onRate(now.id, Math.round(clamp(reach(now.id, x, y))));
  }

  /** The page scrolls instead, so nothing was meant. */
  function cancel(event: PointerEvent) {
    if (gesture.current?.pointer !== event.pointerId) return;
    gesture.current = null;
    onPull(null);
  }

  return (
    <div
      ref={stage}
      className={pull ? 'petals is-pulled' : 'petals'}
      role="group"
      aria-label={`${label}, from 0 to 10`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
    >
      <svg viewBox={`${-VIEW / 2} ${-VIEW / 2} ${VIEW} ${VIEW}`} aria-hidden="true">
        {[0, 5, 10].map((n) => (
          <circle key={n} r={HUB + n * STEP} className="flower-line" />
        ))}
        {measures.map((measure, i) => (
          <Name key={measure.id} measure={measure} night={ofNight(measure) ? night : ''} i={i} count={measures.length} value={numberOf(measure.id)} active={measure === active} />
        ))}
        {measures.map((measure, i) => {
          const at = angleOf(i, measures.length);
          const now = pull?.id === measure.id ? pull.at : values.get(measure.id);
          return (
            <g key={measure.id}>
              {Array.from({ length: TOP }, (_, n) => {
                const [x, y] = place(at, HUB + (n + 1) * STEP);
                return <circle key={n} cx={x} cy={y} r={n === 4 || n === 9 ? 2 : 1.1} className="tick" />;
              })}
              <Petal angle={at} value={now} measure={measure} />
            </g>
          );
        })}
      </svg>
      <p className="petals-center" aria-hidden="true">
        {shown ?? (values.size === 0 ? <em>Pull a dot</em> : '–')}
      </p>
      {measures.map((measure) => (
        <Knob
          key={measure.id}
          measure={measure}
          angle={angle(measure.id)}
          at={pull?.id === measure.id ? pull.at : values.get(measure.id)}
          value={values.get(measure.id)}
          active={measure === active}
          night={ofNight(measure) ? night : ''}
          onChoose={() => onChoose(measure.id)}
          onRate={(value) => onRate(measure.id, value)}
        />
      ))}
    </div>
  );

  function numberOf(id: string): number | undefined {
    return pull?.id === id ? Math.round(pull.at) : values.get(id);
  }
}

function arc(from: number, to: number, radius: number, sweep = 1): string {
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${place(from, radius)} A ${radius} ${radius} 0 ${large} ${sweep} ${place(to, radius)}`;
}

/** A piece of the rim, with the name along it. In the lower half it runs the other way, so that it is not upside down. */
function Name({ measure, night, i, count, value, active }: { measure: Measure; night: string; i: number; count: number; value?: number; active: boolean }) {
  const id = useId();
  const middle = angleOf(i, count);
  const half = Math.min(180 / count - 0.6, 179);
  const lower = Math.cos((middle * Math.PI) / 180) < -0.01;
  const reach = Math.min(half, 88);
  const line = lower ? arc(middle + reach, middle - reach, RIM.middle + 4.2, 0) : arc(middle - reach, middle + reach, RIM.middle - 4.2);
  const { name, size, room } = fitName(measure.name, 2 * reach * (Math.PI / 180) * RIM.middle - 14 - (value === undefined ? 0 : 22));
  return (
    <g className={active ? 'rim is-active' : 'rim'}>
      <path d={arc(middle - half, middle + half, RIM.middle)} strokeWidth={RIM.width} />
      <path id={id} d={line} className="rim-line" />
      <text style={{ fontSize: size }}>
        <textPath href={`#${id}`} startOffset="50%">
          {name}
          {night && room > 8 * night.length && <tspan className="rim-night">{`  ${night}`}</tspan>}
          {value !== undefined && <tspan className="rim-value">{`  ${value}`}</tspan>}
        </textPath>
      </text>
    </g>
  );
}

/** The font size of a name on the rim, in the units of the dial. A long one gets smaller, and then it is cut. Below the dial it is whole. */
const NAME = { size: 11.5, least: 9 };
let pen: CanvasRenderingContext2D | null | undefined;

function fitName(name: string, room: number): { name: string; size: number; room: number } {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return { name, size: NAME.size, room: 0 };
  pen.font = `600 ${NAME.size}px 'DM Sans', sans-serif`;
  const wide = pen.measureText(name).width;
  if (wide <= room) return { name, size: NAME.size, room: room - wide };
  const size = Math.max(NAME.least, (NAME.size * room) / wide);
  const wanted = (room * NAME.size) / size;
  let short = name;
  while (short.length > 1 && pen.measureText(short === name ? name : `${short}…`).width > wanted + 0.01) short = short.slice(0, -1).trimEnd();
  return { name: short === name ? name : `${short}…`, size, room: 0 };
}

interface KnobProps {
  measure: Measure;
  angle: number;
  at?: number;
  value?: number;
  active: boolean;
  night: string;
  onChoose: () => void;
  onRate: (value: number) => void;
}

/** The tip of a petal. Inside is a real slider, for VoiceOver and the keyboard. */
function Knob({ measure, angle, at, value, active, night, onChoose, onRate }: KnobProps) {
  const [x, y] = place(angle, HUB + (at ?? 0) * STEP);
  const scale = useId();
  const change = (next: number) => {
    // The first step from "not rated" lands in the middle.
    const first = value === undefined && Math.abs(next - TOP / 2) === 1;
    onRate(first ? TOP / 2 : next);
  };
  return (
    <div
      className={`knob${active ? ' is-active' : ''}${at === undefined ? ' is-bud' : ''}`}
      data-knob={measure.id}
      style={{ left: `${50 + (x / VIEW) * 100}%`, top: `${50 + (y / VIEW) * 100}%`, '--color': color(measure) } as CSSProperties}
    >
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
    </div>
  );
}

interface RulerProps {
  measure: Measure;
  value?: number;
  onPull: (at: number | null) => void;
  onRate: (value: number) => void;
}

/** A paper ruler with the words for both ends. A second way in, for an exact number. VoiceOver uses the petals. */
function Ruler({ measure, value, onPull, onRate }: RulerProps) {
  /** The finger that began. */
  const down = useRef<number | null>(null);
  const at = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return clamp(((event.clientX - box.left) / box.width) * (TOP + 1) - 0.5);
  };
  return (
    <div
      className="ruler"
      aria-hidden="true"
      style={{ '--color': color(measure) } as CSSProperties}
      onPointerDown={(event) => {
        if (event.button !== 0 || down.current !== null) return;
        down.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => down.current === event.pointerId && onPull(at(event))}
      onPointerUp={(event) => {
        if (down.current !== event.pointerId) return;
        down.current = null;
        onPull(null);
        onRate(Math.round(at(event)));
      }}
      onPointerCancel={(event) => {
        if (down.current !== event.pointerId) return;
        down.current = null;
        onPull(null);
      }}
    >
      {Array.from({ length: TOP + 1 }, (_, n) => (
        <span key={n} className={n === value ? 'on' : undefined}>
          {n}
        </span>
      ))}
      <small>{measure.low}</small>
      <small>{measure.high}</small>
    </div>
  );
}
