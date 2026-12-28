import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { formatDate } from '../core/dates.ts';
import { guilloche, PER_PAGE, stampLook, type Place } from '../core/passport.ts';
import { outline, Stamp, wornRubber } from './Stamp.tsx';
import { BackIcon } from './icons.tsx';

const TURN = 620;
export const PRESS = 1500;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const longDate = (date: string) => formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' });

interface Props {
  /** An even number of pages. */
  pages: Place[][];
  /** The item whose stamp comes down now. */
  fresh: string | null;
  onStamped: () => void;
  onOpen: (itemId: string) => void;
}

/** An open passport. Pages turn with the finger, the buttons or the arrow keys. */
export function PassportBook({ pages, fresh, onStamped, onOpen }: Props) {
  const spreads = pages.length / 2;
  const start = fresh ? Math.max(0, pages.findIndex((page) => page.some(({ item }) => item.id === fresh))) : 0;
  const [open, setOpen] = useState(Math.floor(start / 2));
  /** While a page turns: the spread it comes from on the left. */
  const [turning, setTurning] = useState<number | null>(null);
  const book = useRef<HTMLDivElement>(null);
  const part = useRef(0);
  const frame = useRef(0);
  const hand = useRef<{ id: number; x: number; y: number; from: number; moved: boolean; last: number; at: number; speed: number } | null>(null);
  const dragged = useRef(false);
  const [stacked, setStacked] = useState(false);
  const at = Math.min(open, spreads - 1);
  const base = turning ?? at;

  const place = (f: number) => {
    part.current = f;
    book.current?.style.setProperty('--turn', String(f));
  };
  useLayoutEffect(() => {
    // At rest nothing is turned, whichever way the page came.
    if (turning === null) place(0);
  }, [turning, open]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // With very large text the places stand in one column, and there is nothing to turn.
  useEffect(() => {
    const measure = () => book.current && setStacked(book.current.clientWidth / parseFloat(getComputedStyle(document.documentElement).fontSize) < 15);
    const watch = new ResizeObserver(measure);
    watch.observe(book.current!);
    measure();
    return () => watch.disconnect();
  }, []);

  function settle(from: number, to: 0 | 1) {
    cancelAnimationFrame(frame.current);
    const begin = part.current;
    const end = () => {
      setTurning(null);
      setOpen(from + to);
    };
    if (still() || begin === to) return end();
    const time = TURN * Math.max(0.35, Math.abs(to - begin));
    let first: number | undefined;
    const step = (now: number) => {
      first ??= now;
      const t = Math.min(1, (now - first) / time);
      place(begin + (to - begin) * (1 - (1 - t) ** 3));
      if (t < 1) frame.current = requestAnimationFrame(step);
      else end();
    };
    frame.current = requestAnimationFrame(step);
  }
  function go(step: 1 | -1) {
    if (turning !== null || at + step < 0 || at + step >= spreads) return;
    const from = step === 1 ? at : at - 1;
    place(step === 1 ? 0 : 1);
    setTurning(from);
    settle(from, step === 1 ? 1 : 0);
  }

  const drag = {
    onPointerDown: (event: PointerEvent) => {
      dragged.current = false;
      if (stacked || spreads < 2 || turning !== null || hand.current || event.button !== 0) return;
      hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: at, moved: false, last: event.clientX, at: event.timeStamp, speed: 0 };
    },
    onPointerMove: (event: PointerEvent) => {
      const one = hand.current;
      if (one?.id !== event.pointerId) return;
      const dx = event.clientX - one.x;
      if (!one.moved) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - one.y)) return;
        const from = dx < 0 ? at : at - 1;
        if (from < 0 || from + 1 >= spreads) return;
        [one.moved, one.from, dragged.current] = [true, from, true];
        place(dx < 0 ? 0 : 1);
        setTurning(from);
        try {
          book.current!.setPointerCapture(event.pointerId);
        } catch {
          // The finger is already gone.
        }
      }
      one.speed = one.speed * 0.6 + ((event.clientX - one.last) / Math.max(1, event.timeStamp - one.at)) * 0.4;
      [one.last, one.at] = [event.clientX, event.timeStamp];
      const width = book.current!.clientWidth;
      place(Math.min(1, Math.max(0, (one.from === at ? 0 : 1) - dx / (width * 0.9))));
    },
    onPointerUp: (event: PointerEvent) => release(event, false),
    onPointerCancel: (event: PointerEvent) => release(event, true),
  };
  function release(event: PointerEvent, cancelled: boolean) {
    const one = hand.current;
    if (one?.id !== event.pointerId) return;
    hand.current = null;
    if (!one.moved) return;
    const back = one.from === at ? 0 : 1;
    const thrown = Math.abs(one.speed) > 0.35 ? (one.speed < 0 ? 1 : 0) : part.current > 0.5 ? 1 : 0;
    settle(one.from, cancelled ? back : thrown);
  }

  const page = (index: number, live: boolean) => (
    <Leaf places={pages[index] ?? []} number={index + 1} live={live} fresh={fresh} onOpen={(id) => !dragged.current && onOpen(id)} />
  );
  const resting = turning === null;
  const row = pages[start]!.findIndex(({ item }) => item.id === fresh);
  return (
    <div
      className={`passport-hold${fresh ? ' is-pressed' : ''}`}
      onKeyDown={({ key }) => (key === 'ArrowRight' ? go(1) : key === 'ArrowLeft' && go(-1))}
    >
      <div className={stacked ? 'passport is-stacked' : 'passport'} ref={book} style={{ '--worn': wornRubber() } as CSSProperties} {...drag}>
        {stacked ? (
          pages.map((_, i) => <div key={i}>{page(i, true)}</div>)
        ) : (
          <>
            <div className="passport-left">{page(base * 2, resting)}</div>
            <div className="passport-right">{base + 1 < spreads && page(base * 2 + 3, false)}</div>
            <div className="passport-leaf">
              <div>{page(base * 2 + 1, resting)}</div>
              <div className="passport-back">{base + 1 < spreads && page(base * 2 + 2, false)}</div>
            </div>
            {/* Above the whole book, because the hand that holds it is. */}
            {fresh && (
              <div className="stamper-place" style={{ left: `${(start % 2) * 50}%`, top: `${(row / PER_PAGE) * 100}%` }}>
                <Stamper itemId={fresh} onDone={onStamped} />
              </div>
            )}
          </>
        )}
      </div>
      {spreads > 1 && !stacked && (
        <div className="passport-turn">
          <button className="icon-button" aria-label="Previous pages" disabled={at === 0} onClick={() => go(-1)}>
            <BackIcon />
          </button>
          <p className="muted small" role="status">
            Pages {at * 2 + 1} and {at * 2 + 2} of {pages.length}
          </p>
          <button className="icon-button flip" aria-label="Next pages" disabled={at === spreads - 1} onClick={() => go(1)}>
            <BackIcon />
          </button>
        </div>
      )}
    </div>
  );
}

interface LeafProps {
  places: Place[];
  number: number;
  /** False for a page that is turning or lies below. */
  live: boolean;
  fresh: string | null;
  onOpen: (itemId: string) => void;
}

function Leaf({ places, number, live, fresh, onOpen }: LeafProps) {
  const waves = useMemo(() => guilloche(178, 430), []);
  return (
    <div className="passport-page" inert={!live}>
      <svg className="passport-waves" viewBox="0 0 176 423" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d={waves} />
      </svg>
      <ul>
        {places.map(({ item }) => {
          const look = stampLook(item.id);
          return (
            <li key={item.id} style={{ '--wear': `${-look.wear % 256}px ${-(look.wear * 7) % 256}px`, '--on': `var(--ink-${look.ink})` } as CSSProperties}>
              <button
                className={item.doneOn ? 'is-ink' : item.plannedFor ? 'is-planned' : 'is-open'}
                aria-label={`${item.title}, ${item.doneOn ? `stamped on ${longDate(item.doneOn)}` : item.plannedFor ? `planned for ${longDate(item.plannedFor)}` : 'not done yet'}`}
                onClick={() => onOpen(item.id)}
              >
                <span className={live && fresh === item.id ? 'ink is-fresh' : 'ink'}>
                  <Stamp item={item} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <span className="passport-number" aria-hidden="true">{number}</span>
    </div>
  );
}

/** The wooden stamp, seen from above. It comes down, is rocked a little, and is lifted away. */
function Stamper({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const { shape, turn, x, y } = stampLook(itemId);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), PRESS);
    // A tap anywhere, or a key, is enough of it.
    const skip = () => done.current();
    document.addEventListener('pointerdown', skip);
    document.addEventListener('keydown', skip);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', skip);
      document.removeEventListener('keydown', skip);
    };
  }, []);
  return (
    <svg className="stamper" viewBox="0 0 176 141" aria-hidden="true">
      <g transform={`translate(${88 + x} ${70.5 + y}) rotate(${turn})`}>
        <path className="stamper-block" d={outline(shape, -4)} />
        <path className="stamper-edge" d={outline(shape, 1)} />
        <circle className="stamper-knob" r="27" />
        <circle className="stamper-top" r="21" cx="-1.5" cy="-1.5" />
        <circle className="stamper-top" r="13" cx="-2.5" cy="-2.5" />
      </g>
    </svg>
  );
}
