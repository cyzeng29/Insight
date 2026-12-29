import { useRef, useState, type CSSProperties } from 'react';
import { useAction } from '../app.ts';
import { PERIOD_NAMES, type LifeItem } from '../core/life.ts';
import { tapHand } from '../platform/device.ts';
import { MinusIcon, PlusIcon } from './icons.tsx';

/** Up to this many times, each has a piece of its own. */
const MOST_PIECES = 12;

/** How far it is: a piece for each time, or one fill if there are too many. */
export function StripBar({ value, count }: { value: number; count: number }) {
  const pieces = count <= MOST_PIECES ? count : 1;
  return (
    <span className="goal-bar" aria-hidden="true">
      {Array.from({ length: pieces }, (_, i) => (
        <i key={i} style={{ '--part': Math.max(0, Math.min(1, (value / count) * pieces - i)) } as CSSProperties} />
      ))}
    </span>
  );
}

interface Props {
  item: LifeItem;
  /** Saves the number. */
  onCount: (count: number) => Promise<void>;
  onOpen: () => void;
}

/** A resolution as a slim strip. A tap adds one, the minus takes one off, and the name opens it. */
export function GoalStrip({ item, onCount, onOpen }: Props) {
  const { title, progress, target } = item;
  const { count, period } = target!;
  const { run } = useAction();
  /** What is being saved. */
  const [held, setHeld] = useState<number | null>(null);
  const shown = held ?? progress;

  /** The number that is wanted. Quick taps all count, and are saved one after the other. */
  const wanted = useRef<number | null>(null);
  function step(by: 1 | -1) {
    const next = (wanted.current ?? progress) + by;
    if (next < 0) return;
    tapHand();
    setHeld(next);
    const saving = wanted.current !== null;
    wanted.current = next;
    if (saving) return;
    void run(async () => {
      let saved = progress;
      try {
        while (saved !== wanted.current) await onCount((saved = wanted.current!));
      } finally {
        wanted.current = null;
        setHeld(null);
      }
    });
  }

  return (
    <li className="goal" data-full={shown >= count || undefined}>
      <button className="goal-name" aria-label={`Change ${title}`} onClick={onOpen}>
        {title}
      </button>
      <span className="goal-count" aria-hidden="true">
        <b key={shown}>{shown}</b> of {count}
        <span className="muted small">{PERIOD_NAMES[period]}</span>
      </span>
      <button className="goal-less" aria-label={`One less, ${title}`} disabled={shown === 0} onClick={() => step(-1)}>
        <MinusIcon />
      </button>
      {/* Reaches over the whole strip. The name and the minus lie above it. */}
      <button className="goal-add" aria-label={`${title}, ${shown} of ${count} ${PERIOD_NAMES[period]}. Add one`} onClick={() => step(1)}>
        <PlusIcon />
      </button>
      <StripBar value={shown} count={count} />
      <span className="hidden" role="status">{`${shown} of ${count}`}</span>
    </li>
  );
}
