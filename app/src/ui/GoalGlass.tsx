import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { useAction } from '../app.ts';
import { PERIOD_NAMES, type LifeItem } from '../core/life.ts';
import { fills, type Liquid } from '../core/liquid.ts';
import { tapHand } from '../platform/device.ts';
import { MinusIcon, PlusIcon } from './icons.tsx';
import { Vial } from './vial.ts';
import { MOST_CHAMBERS } from './vialPainter.ts';

/** A finger has to rest this long before it moves the level. Until then it scrolls the page. */
const REST = 220;

interface Props {
  item: LifeItem;
  /** Which of the six colors it has. */
  slot: number;
  /** On a hard day nothing sparkles. */
  quiet: boolean;
  /** Saves the number. `slid` is a hand that moved it, which can also happen by accident. */
  onCount: (count: number, slid: boolean) => Promise<void>;
  onOpen: () => void;
}

/** A resolution as a glass that fills. A tap adds one, minus takes one off, and a hand can move the level. */
export function GoalGlass({ item, slot, quiet, onCount, onOpen }: Props) {
  const { title, progress, target } = item;
  const { count, period } = target!;
  const { run } = useAction();
  /** What the hand holds, or what is being saved. */
  const [held, setHeld] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const value = held ?? progress;
  const shown = Math.round(value);
  /** A week has a chamber for each time. */
  const parts = period === 'week' && count <= MOST_CHAMBERS ? count : 1;
  const levels = fills(value, count, parts);

  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const vial = useRef<Vial>(null);
  const before = useRef<Liquid>(undefined);
  useLayoutEffect(() => {
    const one = new Vial({ canvas: canvas.current!, slot, count, parts }, levels, before.current);
    vial.current = one;
    return () => {
      before.current = one.liquid;
      one.end();
    };
  }, [slot, count, parts]);
  useLayoutEffect(() => vial.current!.fill(levels, moving, quiet), [levels.join(), moving]);

  /** The number that is wanted. Quick taps all count, and are saved one after the other. */
  const wanted = useRef<number | null>(null);
  function keep(next: number, slid = false) {
    if (next < 0) return;
    if (next !== (wanted.current ?? progress)) tapHand();
    setHeld(next);
    const saving = wanted.current !== null;
    wanted.current = next;
    if (saving) return;
    void run(async () => {
      let saved = progress;
      try {
        while (saved !== wanted.current) await onCount((saved = wanted.current!), slid);
      } finally {
        wanted.current = null;
        setHeld(null);
      }
    });
  }
  const now = () => wanted.current ?? progress;

  const hand = useRef<{ id: number; y: number; height: number; from: number; at: number; may: boolean; moving: boolean; rest?: ReturnType<typeof setTimeout> } | null>(null);
  const dragged = useRef(false);
  const side = (event: MouseEvent) => {
    const box = button.current!.getBoundingClientRect();
    return Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1));
  };
  // Once a finger holds the level, the page stays where it is.
  useEffect(() => {
    const glass = button.current!;
    const hold = (event: TouchEvent) => hand.current?.may && event.cancelable && event.preventDefault();
    glass.addEventListener('touchmove', hold, { passive: false });
    return () => glass.removeEventListener('touchmove', hold);
  }, []);
  function letGo() {
    clearTimeout(hand.current?.rest);
    hand.current = null;
    setMoving(false);
  }

  const touch = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      dragged.current = false;
      if (hand.current || event.button !== 0) return;
      const mouse = event.pointerType === 'mouse';
      const one = { id: event.pointerId, y: event.clientY, height: event.currentTarget.clientHeight, from: now(), at: now(), may: mouse, moving: false };
      hand.current = one;
      if (mouse) event.currentTarget.setPointerCapture(event.pointerId);
      else {
        hand.current.rest = setTimeout(() => {
          if (hand.current !== one) return;
          one.may = true;
          tapHand();
          setMoving(true);
        }, REST);
      }
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const one = hand.current;
      if (event.pointerType === 'mouse' && !one?.moving) vial.current!.tip(side(event));
      if (one?.id !== event.pointerId) return;
      const up = one.y - event.clientY;
      if (!one.may) {
        if (Math.abs(up) > 8) clearTimeout(one.rest);
        return;
      }
      if (!one.moving) {
        if (Math.abs(up) < 4) return;
        one.moving = dragged.current = true;
        setMoving(true);
      }
      const next = Math.max(0, Math.min(Math.max(count, one.from), one.from + (up / one.height) * count));
      if (Math.round(next) !== one.at) tapHand();
      one.at = Math.round(next);
      setHeld(next);
    },
    onPointerUp: (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      letGo();
      if (!one.moving) return;
      if (one.at === now()) setHeld(wanted.current);
      else keep(one.at, true);
    },
    onPointerCancel: (event: PointerEvent) => {
      if (hand.current?.id !== event.pointerId) return;
      letGo();
      setHeld(wanted.current);
    },
    onPointerLeave: () => vial.current!.tip(0),
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
    onClick: (event: MouseEvent) => {
      // The end of a move is not a tap.
      if (dragged.current && event.detail > 0) return;
      vial.current!.poke(event.detail > 0 ? side(event) : 0.5);
      keep(now() + 1);
    },
  };

  return (
    <li className="goal glass" style={{ '--color': `var(--m${slot})` } as CSSProperties}>
      <button
        ref={button}
        className="goal-glass"
        data-held={moving || undefined}
        data-full={(!quiet && shown >= count) || undefined}
        aria-label={`${title}, ${shown} of ${count} ${PERIOD_NAMES[period]}. Add one`}
        {...touch}
      >
        <span className="goal-plain" style={{ '--part': Math.min(1, value / count) } as CSSProperties} />
        <canvas ref={canvas} aria-hidden="true" />
      </button>
      <p className="goal-count" aria-hidden="true">
        <Rolling value={shown} />
        <small>/{count}</small>
      </p>
      <span className="hidden" role="status">
        {moving ? '' : `${shown} of ${count}`}
      </span>
      <button className="goal-name" aria-label={`Change ${title}`} onClick={onOpen}>
        <b>{title}</b>
        <span className="muted small">{PERIOD_NAMES[period]}</span>
      </button>
      <div className="goal-steps">
        <button aria-label={`One less, ${title}`} disabled={shown === 0} onClick={() => keep(now() - 1)}>
          <MinusIcon />
        </button>
        <button
          aria-label={`One more, ${title}`}
          onClick={() => {
            vial.current!.poke(0.5);
            keep(now() + 1);
          }}
        >
          <PlusIcon />
        </button>
      </div>
    </li>
  );
}

/** A number on wheels, like a counter. Each digit is a strip that rolls to its place. */
function Rolling({ value }: { value: number }) {
  const digits = String(value).split('');
  return (
    <span className="rolling">
      {digits.map((digit, i) => (
        <i key={digits.length - i} style={{ '--digit': Number(digit) } as CSSProperties} />
      ))}
    </span>
  );
}
