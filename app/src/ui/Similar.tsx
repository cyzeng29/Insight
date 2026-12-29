import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { baseOf } from '../core/language.ts';
import { echoes, forPictures, mayShow, placesOf, themes, type Place } from '../core/patterns.ts';
import { clip, type Piece } from '../core/quote.ts';
import { showsSupport } from '../screens/CheckInCard.tsx';
import { BackIcon } from './icons.tsx';

/** Weaker ones share little more than two common words. */
const ALIKE = 0.13;
const MOST = 3;
const MOST_WORDS = 40;
/** How far a card is pulled before it goes to the back. */
const FAR = 70;

export interface Alike {
  entry: Entry;
  /** The sentence with the shared words in it. */
  pieces: Piece[];
  shared: string[];
  /** Where these words stand in the entry that is open. */
  here: Place[];
}

/** Up to three earlier entries most like this one. None on a day with the support card. */
export function useSimilar(entry?: Entry): Alike[] {
  const app = useApp();
  const today = useDate();
  const [found] = useLoad(async (): Promise<Alike[]> => {
    if (!entry || !mayShow(entry) || (await showsSupport(app, today))) return [];
    const entries = await forPictures(await app.journal.list());
    return echoes(entry, entries, MOST)
      .filter(({ likeness }) => likeness >= ALIKE)
      .map(({ entry: other, shared }) => {
        // Here a word is only a word, also after "not".
        const places = (one: Entry) =>
          shared.flatMap((word) => placesOf(one, baseOf(word.toLowerCase()))).map((place) => ({ ...place, negated: false })).sort((a, b) => a.start - b.start);
        return { entry: other, pieces: clip(other.text, places(other)), shared, here: places(entry) };
      });
  }, [entry?.id, entry?.text, today]);
  return found ?? [];
}

/** Similar days as cards behind each other. The front one can be swiped away to see the next. */
export function Similar({ found, front, onFront }: { found: Alike[]; front: number; onFront: (front: number) => void }) {
  const nav = useNav();
  const [pull, setPull] = useState<number | null>(null);
  /** The card that is on its way to the back, and to which side. */
  const [gone, setGone] = useState<{ card: number; way: number } | null>(null);
  const from = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const swiped = useRef(false);
  const deck = useRef<HTMLOListElement>(null);
  const byKey = useRef(false);
  // The card with the focus went to the back, where it cannot have it.
  useLayoutEffect(() => {
    if (byKey.current) deck.current?.querySelector<HTMLElement>('li:not([inert]) button')?.focus({ preventScroll: true });
    byKey.current = false;
  }, [front]);
  const count = found.length;
  if (count === 0) return null;

  const step = (by: number, way = -by) => {
    setPull(null);
    if (count < 2) return;
    if (by > 0) {
      setGone({ card: front, way });
      setTimeout(() => setGone(null), 220);
    }
    onFront((front + by + count) % count);
  };
  const down = (event: PointerEvent) => {
    swiped.current = false;
    if (event.isPrimary) from.current = { x: event.clientX, id: event.pointerId, moved: false };
  };
  const move = (event: PointerEvent) => {
    const start = from.current;
    if (start?.id !== event.pointerId) return;
    const by = event.clientX - start.x;
    if (!start.moved && Math.abs(by) < 8) return;
    if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
    start.moved = swiped.current = true;
    setPull(by);
  };
  const up = (event: PointerEvent) => {
    const start = from.current;
    from.current = null;
    if (!start?.moved) return;
    const by = event.clientX - start.x;
    if (event.type === 'pointerup' && Math.abs(by) > FAR) step(1, Math.sign(by));
    else setPull(null);
  };
  const keys = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    byKey.current = true;
    step(by);
  };

  return (
    <section className="similar" aria-labelledby="similar">
      <header>
        <h2 id="similar">Similar days</h2>
        {count > 1 && (
          <div>
            <button className="icon-button" aria-label="Previous similar day" onClick={() => step(-1)}>
              <BackIcon />
            </button>
            <span className="muted small" role="status">
              {front + 1} of {count}
            </span>
            <button className="icon-button" aria-label="Next similar day" onClick={() => step(1)}>
              <BackIcon />
            </button>
          </div>
        )}
      </header>
      <ol ref={deck} className="deck" style={{ '--count': count } as CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}>
        {found.map(({ entry, pieces, shared }, i) => {
          const at = (i - front + count) % count;
          const leaves = gone?.card === i;
          const x = leaves ? gone.way * 320 : at === 0 && pull !== null ? pull : 0;
          return (
            <li
              key={entry.id}
              data-front={at === 0 || leaves || undefined}
              inert={at !== 0}
              className={leaves ? 'gone' : at === 0 && pull !== null ? 'held' : undefined}
              style={{ '--at': leaves ? 0 : at, '--x': `${x}px`, '--turn': `${x * 0.025}deg` } as CSSProperties}
            >
              <button className="glass" onClick={() => !swiped.current && nav.open({ name: 'entry', entryId: entry.id })}>
                <span className="eyebrow">{formatDate(entry.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
                <span className="passage">
                  <Pieces pieces={pieces} />
                </span>
                <span className="muted small shared">Both mention {listed(shared.slice(0, 3))}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** The user's own words, with the ones that matter lit. */
export function Pieces({ pieces }: { pieces: Piece[] }) {
  return pieces.map(({ text, mark }, i) => (mark ? <mark key={i} className={mark === 'not' ? 'lit not' : 'lit'}>{text}</mark> : text));
}

/** The text of an entry. The first of each word that keeps coming back can be followed, and what a similar day shares is lit. */
export function Written({ entry, lit }: { entry: Entry; lit: Place[] }) {
  const { journal } = useApp();
  const nav = useNav();
  const [found] = useLoad(async () => {
    if (!mayShow(entry)) return [];
    const entries = await forPictures(await journal.list());
    // "Next week" comes back often, but nobody wants to read all about it.
    return themes(entries, MOST_WORDS).filter(({ id }) => !id.startsWith('next ')).flatMap(({ id }) => placesOf(entry, id).slice(0, 1).map((place) => ({ ...place, id })));
  }, [entry.id, entry.text]);
  const links = found ?? [];
  const alone = lit.filter((one) => !links.some((link) => one.start < link.end && link.start < one.end)).map((one) => ({ ...one, id: null }));
  let at = 0;
  const parts = [...links, ...alone]
    .sort((a, b) => a.start - b.start)
    .flatMap(({ id, start, end }) => {
      if (start < at) return [];
      const before = entry.text.slice(at, start);
      at = end;
      const text = entry.text.slice(start, end);
      const on = lit.some((one) => one.start < end && start < one.end);
      const inside = on ? <mark className="lit">{text}</mark> : text;
      return [
        before,
        id === null ? (
          <span key={start}>{inside}</span>
        ) : (
          <button key={start} className="word-link" onClick={() => nav.open({ name: 'word', theme: id })}>
            {inside}
          </button>
        ),
      ];
    });
  return (
    <>
      {parts}
      {entry.text.slice(at)}
    </>
  );
}
