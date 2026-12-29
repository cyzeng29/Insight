import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { asksOf, besideOf, marksOf, marksOn, pickAsk, type Ask, type Beside, type Moment } from '../core/nextAsk.ts';
import { CheckInCard, useCheckIn } from './CheckInCard.tsx';
import { DidItHappen, IdeaCard, useNudge } from './LifeNudge.tsx';
import { QuestionCard, useQuestion } from './QuestionCard.tsx';
import { StoryCard, useStory } from './StoryCard.tsx';

/** A screen that was just opened takes what it needs to know so far, and only then holds on to what it shows. */
const SETTLE = 400;
/** After this long the user is told that a question is being looked for. */
const PATIENCE = 700;
/** Whoever was away for longer looks with new eyes. */
const AWAY = 60_000;

const NAMES: Record<Beside, string> = { happened: 'Did it happen?', question: 'Question', week: 'Your week', rate: 'Rate today', ratings: 'Your ratings' };

/** One thing to do below the clock. The next one comes once it is done or set aside, and in the end there is nothing. */
export function Asks({ turns, onChange }: { turns: number; onChange: () => Promise<unknown> }) {
  const { clock, settings } = useApp();
  const nav = useNav();
  const date = useDate();
  const { run } = useAction();
  const question = useQuestion(true);
  const checkIn = useCheckIn();
  const story = useStory();
  // The time is taken once, so that nothing changes by itself while it is looked at.
  const [look, reload] = useLoad(async () => ({ hour: clock().getHours(), aside: marksOn(await settings.get('aside'), date) }), [date, nav.changes]);
  useOnReturn(reload);
  const nudge = useNudge(() => Promise.all([onChange(), reload()]), undefined, () => put(['idea'], true));

  const support = question.today?.state === 'support';
  useEffect(() => {
    if (support) void onChange();
  }, [support]);
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setPatient(false), PATIENCE);
    return () => clearTimeout(timer);
  }, []);

  const [seen, setSeen] = useState<string[]>([]);
  const settled = useRef(0);
  const afresh = () => {
    settled.current = performance.now() + SETTLE;
    setSeen([]);
  };
  const turned = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (turned.current !== turns) afresh();
    turned.current = turns;
  }, [turns]);
  useAway(AWAY, afresh);

  /** Puts something aside for today, or back again. The way back is for Undo. */
  async function put(marks: string[], away: boolean): Promise<() => Promise<void>> {
    const now = marksOn(await settings.get('aside'), date);
    const others = now.filter((one) => !marks.includes(one));
    await settings.set('aside', { date, marks: away ? [...others, ...marks] : others });
    return async () => void (await put(marks, !away));
  }

  const ready = checkIn && story !== undefined && look && nudge.asked && !support;
  const moment: Moment | null = ready
    ? {
        today: date,
        hour: look.hour,
        question: named(question),
        waiting: nudge.asked!.map(({ waiting }) => waiting),
        rated: checkIn.rated,
        week: story?.monday ?? null,
        idea: !!nudge.idea,
        aside: look.aside,
      }
    : null;
  const ask = moment && pickAsk(asksOf(moment), seen);
  useEffect(() => {
    if (!ask || seen.includes(ask.key)) return;
    const timer = setTimeout(() => setSeen((all) => (all.includes(ask.key) ? all : [...all, ask.key])), Math.max(0, settled.current - performance.now()));
    return () => clearTimeout(timer);
  }, [ask?.key, seen]);

  /** Whoever touches it has seen it, so that Undo finds the way back to it. */
  const touched = () => ask && !seen.includes(ask.key) && setSeen((all) => [...all, ask.key]);

  const shows = useRef(false);
  if (!moment || (ask?.kind === 'question' && !question.today && patient && !shows.current)) return null;
  shows.current = true;

  const later = (kind: Ask['kind']) => run(async () => (await put(marksOf(kind, moment), true), await reload()));
  const card = (): ReactNode => {
    switch (ask?.kind) {
      case 'happened': {
        const one = nudge.asked!.find(({ waiting }) => ask.key.endsWith(` ${waiting.eventId} ${waiting.date}`))!;
        return <DidItHappen waiting={one.waiting} told={one.told} answer={nudge.answer} />;
      }
      case 'week':
        return (
          <StoryCard
            story={story!}
            onOpen={() => {
              // Looking at it is all there is to do.
              nav.open({ name: 'story', monday: story!.monday });
              void put(marksOf('week', moment), true).catch((error) => console.error('A setting was not saved', error));
            }}
          />
        );
      case 'question':
        return <QuestionCard question={question} />;
      case 'rate':
        return <CheckInCard checkIn={checkIn!} />;
      case 'idea':
        return <IdeaCard times={nudge.times!.get(nudge.idea!.item.id)!} onTake={nudge.add} />;
      default:
        return <p className="asks-end serif">That’s all for now.</p>;
    }
  };
  const skip = () => {
    if (!ask || (ask.kind === 'question' && !question.today)) return null;
    return (
      <button className="soft-link" onClick={() => (ask.kind === 'idea' ? nudge.skip(nudge.idea!) : later(ask.kind))}>
        {ask.kind === 'idea' ? 'Not this week' : 'Not now'}
      </button>
    );
  };

  function choose(one: Beside) {
    if (one === 'rate' || one === 'ratings') return nav.open({ name: 'check-in' });
    if (one === 'week') return nav.open({ name: 'story', monday: story!.monday });
    const [first] = moment!.waiting;
    const key = one === 'happened' ? marksOf('happened', { ...moment!, waiting: [first!] })[0]! : one;
    void run(async () => {
      await put(marksOf(one, moment!), false);
      setSeen((all) => [key, ...all.filter((other) => other !== key)]);
      await reload();
    });
  }
  const beside = besideOf(moment);
  const view: View = {
    key: ask?.key ?? 'end',
    card: (
      <>
        {card()}
        {skip()}
      </>
    ),
    line: beside.length > 0 && (
      <p className="asks-beside">
        Also today:
        {beside.map((one) => (
          // The space lets the line break there.
          <Fragment key={one}>
            {' '}
            <button className="soft-link" onClick={() => choose(one)}>
              {NAMES[one]}
            </button>
          </Fragment>
        ))}
      </p>
    ),
  };
  return <Stage view={view} onTouch={touched} />;
}

/** What names today's question. Null when it is answered. */
function named({ today, answer, wrote }: ReturnType<typeof useQuestion>): string | null {
  if (!today) return 'looking';
  if (today.state === 'ready') return answer ? null : today.question.id;
  if (today.state === 'off' && wrote) return null;
  return today.state;
}

/** Runs when the user comes back after a while. */
function useAway(least: number, action: () => void): void {
  const left = useRef<number>(undefined);
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    const change = () => {
      if (document.visibilityState === 'hidden') left.current = Date.now();
      else if (left.current !== undefined && Date.now() - left.current >= least) latest.current();
    };
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
}

interface View {
  key: string;
  card: ReactNode;
  line: ReactNode;
}

const GLIDE: KeyframeAnimationOptions = { duration: 380, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' };

/** Shows one view. When another takes its place, the old one leaves as it was, and what is below moves along. */
function Stage({ view, onTouch }: { view: View; onTouch: () => void }) {
  const [shown, setShown] = useState(view);
  const latest = useRef(view);
  latest.current = view;
  const place = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  /** When this screen came to the front: then the next view stands there at once. */
  const opened = useRef(0);
  useLayoutEffect(() => void (opened.current = performance.now()), []);

  /** What lies below the card, and where. */
  const below = () => {
    const found = new Map<HTMLElement, number>();
    for (let one = card.current?.nextElementSibling; one; one = one.nextElementSibling) found.set(one as HTMLElement, (one as HTMLElement).offsetTop);
    for (let one = place.current?.nextElementSibling; one; one = one.nextElementSibling) found.set(one as HTMLElement, (one as HTMLElement).offsetTop);
    return found;
  };
  const before = useRef<ReturnType<typeof below>>(undefined);
  const leaving = shown.key !== view.key;
  const now = leaving ? shown : view;
  useLayoutEffect(() => {
    if (!leaving) return;
    const old = card.current!;
    const swap = () => {
      before.current = below();
      setShown(latest.current);
    };
    if (calm() || performance.now() - opened.current < SETTLE) return swap();
    old.inert = true;
    const out = old.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-0.5rem)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
    out.onfinish = swap;
    return () => {
      out.onfinish = null;
      out.cancel();
      old.inert = false;
    };
  }, [leaving]);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = undefined;
    if (!was) return;
    // The button that was pressed is gone, so VoiceOver and the keyboard go on with what came.
    if (document.activeElement === document.body) {
      const next = card.current!.querySelector<HTMLElement>('section, p')!;
      next.tabIndex = -1;
      next.focus({ preventScroll: true });
    }
    if (calm()) return;
    card.current!.animate([{ opacity: 0, transform: 'translateY(0.75rem)' }, {}], GLIDE);
    for (const [one, top] of below()) {
      const by = was.has(one) ? was.get(one)! - top : 0;
      if (by) one.animate([{ transform: `translateY(${by}px)` }, {}], GLIDE);
      else if (!was.has(one)) one.animate([{ opacity: 0 }, {}], GLIDE);
    }
  }, [now.key]);

  return (
    <div className="asks" ref={place}>
      <div key={now.key} className="ask" ref={card} onPointerDownCapture={onTouch} onClickCapture={onTouch}>
        {now.card}
      </div>
      {now.line}
    </div>
  );
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
