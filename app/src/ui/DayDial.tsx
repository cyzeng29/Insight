import { DAY, nextBlock, type DayPlan, type Occurrence, type Span } from '../core/schedule.ts';
import { clockTime, dialLabel, formatSpan, freeTime, shortSpan, splitLine } from '../core/words.ts';

export const COLORS: Record<Occurrence['kind'], string> = { work: 'var(--work)', life: 'var(--life)', phone: 'var(--muted)' };

/** One unit is one pixel on a 393 px wide iPhone. */
const RING = { outer: 131, middle: 118, inner: 105, width: 26 };
export const VIEW = { width: 353, height: 300 };
/** A small gap, in minutes, between the free time and what is beside it. */
export const FREE_INSET = 10;
export const NIGHT = { start: 23 * 60, end: 31 * 60 };

/** A point on the 24-hour face. Midnight is at the top. */
function point(minutes: number, radius: number): [number, number] {
  const angle = (minutes / DAY) * 2 * Math.PI;
  return [radius * Math.sin(angle), -radius * Math.cos(angle)];
}

function arc(start: number, end: number, radius: number): string {
  // A full circle would start and end at the same point, and draw nothing.
  const stop = Math.min(end, start + DAY - 1);
  return `M ${point(start, radius)} A ${radius} ${radius} 0 ${stop - start > DAY / 2 ? 1 : 0} 1 ${point(stop, radius)}`;
}

/** The outline of a piece of the ring. */
function piece(start: number, end: number): string {
  const large = end - start > DAY / 2 ? 1 : 0;
  const { outer, inner } = RING;
  return `${arc(start, end, outer)} L ${point(end, inner)} A ${inner} ${inner} 0 ${large} 0 ${point(start, inner)} Z`;
}

function Blocks({ blocks, width }: { blocks: Occurrence[]; width: number }) {
  return blocks.map((block) => (
    <path
      key={`${block.eventId}-${block.start}`}
      d={arc(block.start, block.end, RING.middle)}
      stroke={COLORS[block.kind]}
      strokeWidth={width}
      strokeDasharray={block.kind === 'phone' ? '3 3' : undefined}
      fill="none"
    />
  ));
}

interface Label {
  text: string;
  color: string;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
}

/** From the middle to just inside the edge of the screen, on every iPhone. */
export const EDGE = VIEW.width / 2 + 16;

const pen = document.createElement('canvas').getContext('2d')!;
/** How wide a name is, in the font that `.dial-name` has. */
export function widthOf(text: string): number {
  pen.font = "600 11.5px 'DM Sans', sans-serif";
  return Math.max(...text.split('\n').map((line) => pen.measureText(line).width));
}

/** From one line of a name to the next. */
export const LINE = 14;

export function shorten(text: string, room: number): string {
  if (widthOf(text) <= room) return text;
  let short = text;
  while (short && widthOf(`${short}…`) > room) short = short.slice(0, -1).trimEnd();
  return `${short}…`;
}

/** A name in the room beside the ring: on two lines before anything is cut off. */
export function fit(text: string, room: number): string {
  if (widthOf(text) <= room) return text;
  // A dot between two words is not needed between two lines.
  const words = text.replace(' · ', ' ').split(' ');
  const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')].map((line) => shorten(line, room)).join('\n'));
  const whole = ways.filter((way) => !way.includes('…')).sort((a, b) => widthOf(a) - widthOf(b))[0];
  return whole ?? ways.find((way) => !way.split('\n')[0]!.includes('…')) ?? shorten(text, room);
}

/** Names around the ring. One that would not fit, or would touch another, is left to the list. */
export function labels(names: { text: string; color: string; at: number; keep?: boolean }[]): Label[] {
  const placed: (Label & { left: number; right: number })[] = [];
  for (const { text, color, at, keep } of names) {
    const [far, beside] = point(at, RING.outer + 14);
    // The free time is always named, even where the edge of the screen is close.
    const side = Math.sin((at / DAY) * 2 * Math.PI);
    const anchor = side > 0.25 ? 'start' : side < -0.25 ? 'end' : 'middle';
    const room = anchor === 'middle' ? 110 : EDGE - Math.abs(far);
    const near = fit(text, room);
    const short = keep && near.includes('…') ? text : near;
    const edge = EDGE - widthOf(short);
    const x = keep ? Math.max(-edge, Math.min(edge, far)) : far;
    const two = short.includes('\n');
    // Two lines need a little more distance above and below the ring.
    const y = beside + (two ? 7 * Math.sign(beside) * (beside / (RING.outer + 14)) ** 2 : 0);
    const width = widthOf(short);
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
    const label = { text: short, color, x, y, anchor, left, right: left + width } as const;
    if (!placed.some((other) => Math.abs(other.y - y) < 15 + (two ? 7 : 0) + (other.text.includes('\n') ? 7 : 0) && left < other.right + 6 && other.left < label.right + 6)) placed.push(label);
  }
  return placed;
}

/** What is next, or what is going on. */
export function nextLine(plan: DayPlan, now: number): { text: string; kind?: Occurrence['kind'] } {
  const next = nextBlock(plan.blocks, now);
  if (next) return { text: `${next.title} in ${formatSpan(next.start - now)}`, kind: next.kind };
  const current = plan.blocks.find((block) => block.start <= now && now < block.end);
  if (current) return { text: current.openEnded ? current.title : `${current.title} until ${clockTime(current.end)}`, kind: current.kind };
  return { text: plan.blocks.length ? 'Nothing else today' : 'Nothing planned' };
}

/** The longest free time worth pointing out. On an empty day all of it is free, which needs no words. */
export function freeLine(plan: DayPlan, now: number): Span | null {
  const longest = plan.blocks.length > 0 ? freeTime(plan, now) : null;
  return longest && longest.end - longest.start >= 60 ? longest : null;
}

/** Bands on top of each other, from the outer edge, so that the light fades out inward. */
export const SHEEN = [3, 6, 9, 12, 15];

/** Soft light on the glass of the ring, from the top left. The canvas has the same: `gloss` in wheelPaint.ts. */
function Gloss() {
  return (
    <g className="dial-gloss" fill="none">
      <defs>
        <linearGradient id="ring-light" x1="0.15" y1="0.05" x2="0.85" y2="0.95">
          <stop offset="0" stopColor="white" stopOpacity="1" />
          <stop offset="0.45" stopColor="white" stopOpacity="0.12" />
          <stop offset="1" stopColor="white" stopOpacity="0.4" />
        </linearGradient>
      </defs>
      <circle r={RING.outer - 0.5} stroke="url(#ring-light)" />
      <circle r={RING.inner + 0.5} stroke="url(#ring-light)" opacity="0.5" />
      {SHEEN.map((width) => (
        <circle key={width} r={RING.outer - width / 2} stroke="url(#ring-light)" strokeWidth={width} opacity="0.07" />
      ))}
    </g>
  );
}

export function DayDial({ plan, now }: { plan: DayPlan; now: number }) {
  const next = nextLine(plan, now);
  const [what, when] = splitLine(next.text);
  const free = freeLine(plan, now);
  const middle = ({ start, end }: { start: number; end: number }) => (start + end) / 2;
  const names = labels([
    ...plan.blocks.map((block) => ({ text: block.title, color: COLORS[block.kind], at: middle(block) })),
    ...(free ? [{ text: `free · ${shortSpan(free.end - free.start)}`, color: 'var(--life)', at: middle(free), keep: true }] : []),
  ]);
  const [dotX, dotY] = point(now, RING.middle);
  return (
    <div className="dial" role="img" aria-label={dialLabel(plan, now)}>
      <svg viewBox={`${-VIEW.width / 2} ${-VIEW.height / 2} ${VIEW.width} ${VIEW.height}`}>
        <circle r={RING.middle} fill="none" stroke="var(--ring)" strokeWidth={RING.width} />
        <path d={arc(NIGHT.start, NIGHT.end, RING.middle)} stroke="var(--night)" strokeWidth={RING.width} fill="none" />
        {free && <path d={piece(free.start + FREE_INSET, free.end - FREE_INSET)} className="dial-free" />}
        <Blocks blocks={plan.blocks} width={RING.width} />
        <Gloss />
        {Array.from({ length: 24 }, (_, hour) => {
          const [x, y] = point(hour * 60, 95);
          return <circle key={hour} cx={x} cy={y} r={hour % 6 === 0 ? 2 : 1} fill="var(--muted)" opacity={hour % 6 === 0 ? 0.8 : 0.45} />;
        })}
        {['12a', '6a', '12p', '6p'].map((text, i) => {
          const [x, y] = point(i * 6 * 60, 79);
          return (
            <text key={text} x={x} y={y} className="dial-hour">
              {text}
            </text>
          );
        })}
        <circle cx={dotX} cy={dotY} r="11" fill="var(--text)" opacity="0.25" />
        <circle cx={dotX} cy={dotY} r="5.5" fill="var(--text)" />
        {names.map(({ text, color, x, y, anchor }) => (
          <text key={`${text}${x}`} textAnchor={anchor} fill={color} className="dial-name">
            {text.split('\n').map((line, i, { length }) => (
              <tspan key={i} x={x} y={y + (i - (length - 1) / 2) * LINE}>
                {line}
              </tspan>
            ))}
          </text>
        ))}
      </svg>
      <div className="dial-center">
        <p className="dial-now">{clockTime(now)}</p>
        <p className={`dial-next ${next.kind ?? ''}`}>
          <span>{what}</span> {when && <span>{when}</span>}
        </p>
      </div>
    </div>
  );
}

export function MiniDial({ plan }: { plan: DayPlan }) {
  return (
    <svg viewBox="-140 -140 280 280" aria-hidden="true">
      <circle r={RING.middle} fill="none" stroke="var(--ring)" strokeWidth="38" />
      <Blocks blocks={plan.blocks} width={38} />
    </svg>
  );
}
