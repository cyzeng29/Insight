import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { PastQuestion } from '../core/questions.ts';
import type { Mark } from '../core/stillTrue.ts';
import { BackIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { Marks } from './ThenAndNow.tsx';

/** With more questions than this, there is a field to search. */
const MANY = 20;
/** Cards farther away than this are empty until they come closer. */
const NEAR = 3;
const day = (date: string) => formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' });

/** Every question that was once asked, as cards to flip through and answer again. */
export function PastQuestionsPage() {
  const { questions, stillTrue } = useApp();
  const [all] = useLoad(() => questions.past());
  const [marks = []] = useLoad(() => stillTrue.marks());
  const [search, setSearch] = useState('');
  const words = search.trim().toLowerCase();
  const found = all?.filter(({ text, answers }) => [text, ...answers.map((one) => one.text)].some((one) => one.toLowerCase().includes(words)));
  return (
    <main className="screen plain past-questions">
      <PageBar />
      <h1>Past questions</h1>
      {!!all && all.length > MANY && (
        <label className="field">
          <span className="hidden">Search</span>
          <input type="search" placeholder="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      )}
      {found && found.length > 0 && <Cards key={words} all={found} marks={marks} />}
      {found?.length === 0 && <p className="muted">{words ? 'No question has these words.' : 'There are no past questions yet.'}</p>}
    </main>
  );
}

function Cards({ all, marks }: { all: PastQuestion[]; marks: Mark[] }) {
  const nav = useNav();
  const strip = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState(0);
  /** Where the arrows are heading, so that quick presses add up. */
  const goal = useRef<number | null>(null);
  /** The arrow keys were pressed on a card. */
  const byKey = useRef(false);
  const last = all.length - 1;

  /** From the middle of one card to the next. */
  const step = () => {
    const [one, two] = strip.current!.children as unknown as HTMLElement[];
    return two ? two.offsetLeft - one!.offsetLeft : 1;
  };
  function go(to: number): void {
    const next = Math.min(last, Math.max(0, to));
    goal.current = next;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.current!.scrollTo({ left: next * step(), behavior: calm ? 'instant' : 'smooth' });
  }
  const from = () => goal.current ?? at;
  function onKeyDown(event: KeyboardEvent): void {
    const to = { ArrowRight: from() + 1, ArrowLeft: from() - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    byKey.current = strip.current!.contains(event.target as Node);
    go(to);
  }
  // The card with the focus is not in front any more, and cannot keep it.
  useLayoutEffect(() => {
    if (byKey.current) strip.current!.querySelector<HTMLElement>('li:not([inert]) button')?.focus({ preventScroll: true });
  }, [at]);
  // Answering again brings a question to the front, and the cards show their start.
  useEffect(() => {
    const element = strip.current!;
    const settle = () => (goal.current = null);
    element.addEventListener('scrollend', settle);
    return () => element.removeEventListener('scrollend', settle);
  }, []);

  return (
    <section aria-label="Questions" className="question-cards" onKeyDown={onKeyDown}>
      <ol ref={strip} onScroll={({ currentTarget }) => setAt(Math.min(last, Math.max(0, Math.round(currentTarget.scrollLeft / step()))))}>
        {all.map((one, i) => (
          <li key={one.id} className="glass" inert={i !== at} data-on={i === at || undefined}>
            {Math.abs(i - at) <= NEAR && <Card one={one} marks={marks} onAnswer={() => nav.open({ name: 'write', questionId: one.answers[0]?.questionId ?? one.id })} />}
          </li>
        ))}
      </ol>
      {last > 0 && (
        <div className="question-turn">
          <button className="icon-button glass" aria-label="Previous question" disabled={at === 0} onClick={() => go(from() - 1)}>
            <BackIcon />
          </button>
          <p role="status">
            {at + 1} of {all.length}
          </p>
          <button className="icon-button glass flip" aria-label="Next question" disabled={at === last} onClick={() => go(from() + 1)}>
            <BackIcon />
          </button>
        </div>
      )}
    </section>
  );
}

function Card({ one: { text, askedOn, answers }, marks, onAnswer }: { one: PastQuestion; marks: Mark[]; onAnswer: () => void }) {
  const [newest] = answers;
  /** The answer that this one took the place of. */
  const before = marks.find(({ nowId }) => nowId === newest?.id);
  const old = before && answers.find(({ id }) => id === before.entryId);
  return (
    <>
      <p className="eyebrow">Asked {day(askedOn)}</p>
      <h2>{text}</h2>
      {newest ? (
        <div className="old-answer">
          <p className="eyebrow">
            You wrote{newest.date === askedOn ? '' : ` · ${day(newest.date)}`}
            {answers.length > 1 && ` · ${answers.length} answers`}
          </p>
          <p className="old-text">{newest.text}</p>
          <Marks marks={marks.filter(({ entryId }) => entryId === newest.id)} />
          {old && <p className="still-mark">Changed since {day(old.date)}</p>}
        </div>
      ) : (
        <p className="muted small">Not answered yet</p>
      )}
      <button className="button" onClick={onAnswer}>
        {newest ? 'Answer again' : 'Answer'}
      </button>
    </>
  );
}
