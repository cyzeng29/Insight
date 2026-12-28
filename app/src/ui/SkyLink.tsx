import { useSyncExternalStore } from 'react';
import type { Entry } from '../core/journal.ts';
import { countWords, fullness, radii } from '../core/sky.ts';
import { dustState, watchDust } from './dust.ts';

export const MOST = 11;
const VIEW = { width: 236, height: 44 };

/** The way to the sky: the last entries that may be in a picture, newest first, as small moons on a thread, as full as they are long. On the first day it leads nowhere yet. */
export function SkyLink({ entries, onOpen }: { entries: Entry[]; onOpen: (() => void) | null }) {
  const { coming, landed } = useSyncExternalStore(watchDust, dustState);
  const last = entries.slice(0, MOST).reverse();
  if (last.length === 0) return null;
  const specks = last.map(({ id, text }, day) => ({ id, day, words: countWords(text) }));
  const full = fullness(specks);
  const sizes = radii(specks, VIEW, 0.13).map((r) => Math.min(r, 9));
  const gap = VIEW.width / MOST;
  const x = (i: number) => VIEW.width - (last.length - i - 0.5) * gap;
  // A thread that hangs a little.
  const y = (at: number) => 14 + 15 * Math.sin((at / VIEW.width) * Math.PI) ** 2 + 3 * Math.sin(at / 19);
  const thread = Array.from({ length: 60 }, (_, i) => x(0) + ((VIEW.width - x(0)) * i) / 59);
  const strand = (
    <>
      <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} aria-hidden="true">
        <path className="thread" d={`M ${thread.map((at) => `${at.toFixed(1)} ${y(at).toFixed(1)}`).join(' L ')}`} />
        {last.map(({ id }, i) => (
          <g
            key={id}
            className={id === coming ? 'is-coming' : id === landed ? 'has-landed' : undefined}
            data-moon={id}
            data-radius={sizes[i]}
            data-full={full[i]}
            transform={`translate(${x(i)} ${y(x(i))})`}
          >
            <circle r={sizes[i]} />
            <path className="lit" d={lit(sizes[i]!, full[i]!)} />
          </g>
        ))}
      </svg>
      <span>{onOpen ? 'Your sky' : 'Your sky starts here'}</span>
    </>
  );
  return onOpen ? (
    <button className="sky-link" aria-label="Your sky, all entries as moons" onClick={onOpen}>
      {strand}
    </button>
  ) : (
    <div className="sky-link">{strand}</div>
  );
}

/** The lit part of a moon, from the right. */
function lit(r: number, full: number): string {
  const inner = Math.abs(2 * full - 1) * r;
  return `M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${inner} ${r} 0 0 ${full > 0.5 ? 1 : 0} 0 ${-r}`;
}
