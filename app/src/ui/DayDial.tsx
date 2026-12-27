import { DAY, nextBlock, type DayPlan, type Occurrence } from '../core/schedule.ts';
import { dialLabel, formatSpan, formatTime, freeTime } from '../core/words.ts';

const COLORS: Record<Occurrence['kind'], string> = { work: 'var(--work)', life: 'var(--life)', phone: 'var(--muted)' };

/** A point on the 24-hour face. Midnight is at the top. */
function point(minutes: number, radius: number): [number, number] {
  const angle = (minutes / DAY) * 2 * Math.PI;
  return [100 + radius * Math.sin(angle), 100 - radius * Math.cos(angle)];
}

function arc(start: number, end: number, radius: number): string {
  // A full circle would start and end at the same point, and draw nothing.
  const stop = Math.min(end, start + DAY - 1);
  return `M ${point(start, radius)} A ${radius} ${radius} 0 ${stop - start > DAY / 2 ? 1 : 0} 1 ${point(stop, radius)}`;
}

function Blocks({ blocks, width }: { blocks: Occurrence[]; width: number }) {
  return blocks.map((block) => (
    <path
      key={`${block.eventId}-${block.start}`}
      d={arc(block.start, block.end, 84)}
      stroke={COLORS[block.kind]}
      strokeWidth={width}
      strokeDasharray={block.kind === 'phone' ? '2 2' : undefined}
      fill="none"
    />
  ));
}

export function DayDial({ plan, now }: { plan: DayPlan; now: number }) {
  const current = plan.blocks.find((block) => block.start <= now && now < block.end);
  const next = nextBlock(plan.blocks, now);
  const free = freeTime(plan, now);
  return (
    <div className="dial" role="img" aria-label={dialLabel(plan, now)}>
      <svg viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="84" fill="none" stroke="var(--card)" strokeWidth="13" />
        {free && <path d={arc(free.start, free.end, 71)} stroke="var(--life)" strokeWidth="1.5" strokeDasharray="1 4" strokeLinecap="round" fill="none" />}
        <Blocks blocks={plan.blocks} width={13} />
        {[0, 6, 12, 18].map((hour) => {
          const [x, y] = point(hour * 60, 97);
          return (
            <text key={hour} x={x} y={y} className="dial-hour">
              {hour === 0 ? '12a' : hour === 12 ? '12p' : `${hour % 12}${hour < 12 ? 'a' : 'p'}`}
            </text>
          );
        })}
        <line x1={point(now, 74)[0]} y1={point(now, 74)[1]} x2={point(now, 92)[0]} y2={point(now, 92)[1]} stroke="var(--alert)" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <div className="dial-center">
        <p className="dial-now">{formatTime(now)}</p>
        {current && <p>{current.title}</p>}
        <p className="muted small">
          {next
            ? `${next.title} in ${formatSpan(next.start - now)}`
            : current
              ? current.openEnded ? 'Then nothing' : `Until ${formatTime(current.end)}`
              : plan.blocks.length
                ? 'Nothing else today'
                : 'Nothing planned'}
        </p>
      </div>
    </div>
  );
}

export function MiniDial({ plan }: { plan: DayPlan }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="84" fill="none" stroke="var(--card)" strokeWidth="26" />
      <Blocks blocks={plan.blocks} width={26} />
    </svg>
  );
}
