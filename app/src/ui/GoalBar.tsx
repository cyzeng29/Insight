import { useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { nextLine, pastWeeks, PERIOD_NAMES, type LifeItem } from '../core/life.ts';
import { tapHand } from '../platform/device.ts';
import { MoreIcon } from './icons.tsx';

/** More than this in a week, and the week is one bar instead of a part for each time. */
const MOST_PARTS = 7;

interface Props {
  item: LifeItem;
  /** Which of the six colors it has. */
  slot: number;
  today: string;
  onAdd: () => Promise<void>;
  onSet: (count: number) => Promise<void>;
  onOpen: () => void;
}

/** A resolution as a bar of glass. A tap adds one, and a finger that moves along it sets the number. */
export function GoalBar({ item, slot, today, onAdd, onSet, onOpen }: Props) {
  const { title, progress, target } = item;
  const { count, period } = target!;
  /** What the finger holds, or what is being saved. */
  const [held, setHeld] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  /** Goes up with every wave. */
  const [waves, setWaves] = useState(0);
  const hand = useRef<{ id: number; x: number; y: number; width: number; moving: boolean; at: number } | null>(null);
  const dragged = useRef(false);

  const value = held ?? progress;
  const shown = Math.round(value);
  const parts = period === 'week' && count <= MOST_PARTS ? count : 1;
  const past = period === 'week' ? pastWeeks(item, today) : [];

  /** Shows the number at once, and lets go of it when it is saved, or could not be. */
  async function keep(next: number, save: () => Promise<void>) {
    setHeld(next);
    if (next > progress) {
      setWaves((n) => n + 1);
      tapHand();
    }
    try {
      await save();
    } finally {
      setHeld(null);
    }
  }

  const drag = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      dragged.current = false;
      if (hand.current || held !== null || event.button !== 0) return;
      hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: event.currentTarget.clientWidth, moving: false, at: progress };
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      const dx = event.clientX - one.x;
      if (!one.moving) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(event.clientY - one.y) * 1.3) return;
        one.moving = dragged.current = true;
        setMoving(true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // The finger is already gone.
        }
      }
      const next = Math.max(0, Math.min(Math.max(count, progress), progress + (dx / one.width) * count));
      if (Math.round(next) !== one.at) tapHand();
      one.at = Math.round(next);
      setHeld(next);
    },
    onPointerUp: (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      hand.current = null;
      setMoving(false);
      if (!one.moving) return;
      if (one.at === progress) setHeld(null);
      else void keep(one.at, () => onSet(one.at));
    },
    onPointerCancel: (event: PointerEvent) => {
      if (hand.current?.id !== event.pointerId) return;
      hand.current = null;
      setMoving(false);
      setHeld(null);
    },
    onClick: (event: MouseEvent) => {
      // The end of a move is not a tap, and neither is one more while the last is being saved.
      if (held !== null || (dragged.current && event.detail > 0)) return;
      void keep(progress + 1, onAdd);
    },
  };

  return (
    <li className="goal glass" style={{ '--color': `var(--m${slot})` } as CSSProperties}>
      <button className="goal-bar" data-held={moving || undefined} aria-label={`${title}, ${shown} of ${count} ${PERIOD_NAMES[period]}. Add one`} {...drag}>
        <span className="goal-parts">
          {Array.from({ length: parts }, (_, i) => {
            const part = parts === 1 ? Math.min(1, value / count) : Math.max(0, Math.min(1, value - i));
            return (
              <span key={i} className="goal-part">
                <span className="goal-fill" style={{ '--part': part } as CSSProperties}>
                  <i key={waves} className={waves > 0 && part > 0 ? 'is-rising' : undefined} />
                </span>
              </span>
            );
          })}
        </span>
        <span className="goal-words">
          <b>{title}</b>
          <span className="small">{nextLine({ ...item, progress: shown })}</span>
          {past.length > 0 && (
            <span className="goal-past">
              Past weeks
              {past.map((done, week) => (
                <i key={week} style={{ '--part': Math.min(1, done / count) } as CSSProperties} />
              ))}
            </span>
          )}
        </span>
        <span className="goal-count">
          {shown}
          <small>/{count}</small>
        </span>
      </button>
      <button className="icon-button goal-more" aria-label={`Change ${title}`} onClick={onOpen}>
        <MoreIcon />
      </button>
    </li>
  );
}
