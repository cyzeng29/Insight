import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Hung, Piece } from '../core/thread.ts';
import { ThreadEngine } from './threadEngine.ts';

/** Slips of paper on a red thread. It ties every `Pin` inside, from the first to the last. */
export function Thread({ label, tied, children }: { label?: string; tied: unknown; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const engine = useRef<ThreadEngine>(null);
  useLayoutEffect(() => {
    const one = new ThreadEngine(root.current!, svg.current!);
    engine.current = one;
    return () => {
      one.end();
      engine.current = null;
    };
  }, []);
  // Whenever the slips change places.
  useLayoutEffect(() => engine.current?.measure(), [tied]);
  return (
    <div ref={root} className="thread" role={label ? 'group' : undefined} aria-label={label}>
      {children}
      <svg ref={svg} className="thread-line" aria-hidden="true" />
    </div>
  );
}

/** The head of a pin. With a number, it is that day's rating. */
export function Pin({ at, value, slot }: { at: number; value?: number | null; slot?: number }) {
  const kind = value === undefined ? '' : value === null ? ' open' : ' rated';
  return (
    <span
      className={`thread-pin${kind}`}
      style={{ left: `${at * 100}%`, ...(slot ? { '--mark': `var(--m${slot})` } : {}) } as CSSProperties}
      aria-hidden="true"
    >
      {value}
    </span>
  );
}

interface SlipProps {
  hung: Hung;
  onOpen: () => void;
  children: ReactNode;
}

export function PaperSlip({ hung: { left, side, tilt }, onOpen, children }: SlipProps) {
  return (
    <button className="thread-slip" data-side={side} style={{ marginLeft: `${left * 100}%`, '--tilt': `${tilt}deg` } as CSSProperties} onClick={onOpen}>
      {children}
    </button>
  );
}

/** The user's own words, with the ones that matter underlined. */
export function Pieces({ pieces }: { pieces: Piece[] }) {
  return pieces.map(({ text, mark }, i) => (mark ? <u key={i} className={mark}>{text}</u> : text));
}
