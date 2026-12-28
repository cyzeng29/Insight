import { useEffect, useLayoutEffect, useRef } from 'react';
import { NAME, type Disc, type Mobile } from '../core/mobile.ts';
import { formatSpan, shortSpan } from '../core/words.ts';
import { MobileEngine } from './mobileEngine.ts';

interface Props {
  mobile: Mobile;
  label: string;
  chosen: string | null;
  onChoose: (key: string) => void;
}

/** "45m", "2.5h" */
const hoursOf = (minutes: number) => (minutes < 60 ? `${Math.round(minutes)}m` : shortSpan(minutes));

/** The week, hanging from the ceiling. The engine moves what is drawn here. */
export function WeekMobile({ mobile, label, chosen, onChoose }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const engine = useRef<MobileEngine>(null);
  useLayoutEffect(() => {
    engine.current = new MobileEngine(svg.current!);
    return () => engine.current!.end();
  }, []);
  useEffect(() => engine.current!.show(mobile), [mobile]);

  const discs = mobile.links.flatMap(({ disc }) => disc ?? []);
  return (
    <svg ref={svg} className="mobile" viewBox={`0 0 ${mobile.width} ${mobile.height}`} role="group" aria-label={label}>
      <path data-wire="ceiling" className="mobile-wire" />
      {mobile.links.map(({ id, disc, ends }) => (
        <path key={id} data-wire={id} className={`mobile-wire${ends.length === 2 ? ' is-arm' : ''}${disc?.idea ? ' is-idea' : ''}`} />
      ))}
      <circle className="mobile-hook" r="3.5" />
      {discs.map((disc) => (
        <DiscView key={disc.key} disc={disc} chosen={disc.key === chosen} onChoose={() => onChoose(disc.key)} />
      ))}
    </svg>
  );
}

function DiscView({ disc, chosen, onChoose }: { disc: Disc; chosen: boolean; onChoose: () => void }) {
  const { kind, r, idea, inside, name, minutes, title, others } = disc;
  const size = Math.max(11, Math.min(21, r * 0.56));
  const hours = <text className="mobile-hours" fontSize={size} y={inside ? -1 : size * 0.34}>{idea ? `+${hoursOf(minutes)}` : hoursOf(minutes)}</text>;
  const words = name.map((line, i) => (
    <text key={i} className={inside ? 'mobile-name' : 'mobile-name is-below'} y={inside ? 15 : r + NAME.gap + NAME.height * (i + 0.76)}>
      {line}
    </text>
  ));
  if (idea) {
    return (
      <g data-disc={disc.key} className="is-idea" aria-hidden="true">
        <circle className="mobile-disc" />
        {hours}
        {words}
      </g>
    );
  }
  const count = disc.events.length;
  return (
    <g
      data-disc={disc.key}
      className={kind}
      role="button"
      tabIndex={0}
      aria-pressed={chosen}
      aria-label={`${title}, ${kind}, ${formatSpan(minutes)}${count > 1 ? `, ${count} times` : ''}${others ? ' together' : ''}`}
      onClick={onChoose}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onChoose();
      }}
    >
      <circle className="mobile-touch" r={Math.max(22, r)} />
      <circle className="mobile-disc" />
      {chosen && <circle className="mobile-chosen" r={r + 3.5} />}
      {hours}
      {words}
    </g>
  );
}
