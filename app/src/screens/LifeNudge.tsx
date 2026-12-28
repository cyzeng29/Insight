import { useAction, useApp, useDate, useLoad, useNav, useNow, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import type { LifeItem, Waiting } from '../core/life.ts';
import { suggest, type Suggestion } from '../core/suggest.ts';
import { formatTime } from '../core/words.ts';
import { inkNext } from '../ui/freshInk.ts';
import { PrintedTicket } from '../ui/PrintedTicket.tsx';
import { EVENING, showsSupport } from './CheckInCard.tsx';

/**
 * The next thing to ask about Life: whether a planned thing happened, or an idea for free time.
 * Ideas can be kept to one type of item, and the question to plans of the last few days.
 */
export function useNudge(onChange: () => Promise<void>, type?: LifeItem['type'], askBack?: number) {
  const app = useApp();
  const { agenda, clock, events, life, settings } = app;
  const nav = useNav();
  const { run } = useAction();
  const date = useDate();
  const [data, reload] = useLoad(async () => {
    const now = clock();
    const today = localDate(now);
    // Words of danger in a name are never suggested.
    const all = await life.list();
    const items = all.filter((item) => (!type || item.type === type) && !needsSupport(item.title));
    const planned = await agenda.between(today, addDays(today, 7));
    return {
      waiting: (await life.waiting(askBack)).find(({ title }) => !needsSupport(title)),
      // A hard day asks for nothing more.
      idea: (await showsSupport(app, today)) ? null : suggest(items, planned, today, now.getHours() * 60 + now.getMinutes()),
      planned,
      bucket: all.filter((item) => item.type === 'bucket').map(({ id }) => id),
    };
  }, [date, nav.changes]);
  useOnReturn(reload);

  const changed = () => Promise.all([reload(), onChange()]);

  /** With `stamp`, something from the bucket list that happened goes into the passport. Not on a hard day. */
  async function answer(waiting: Waiting, happened: boolean, stamp = false) {
    const undo = await life.answer(waiting, happened);
    const inked = happened && stamp && data?.bucket.includes(waiting.itemId) && (await settings.get('supportDate').catch(() => null)) !== date;
    if (inked) {
      inkNext(waiting.itemId);
      nav.open({ name: 'passport' });
    }
    nav.say(happened ? `${waiting.title}: counted` : 'Noted', undo, inked);
    await changed();
  }

  /** `gone` is when the torn ticket is out of sight. It is saved long before. */
  async function add({ item, date, start, end }: Suggestion, gone?: Promise<void>) {
    const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const ids = await events.add([
      {
        title: item.title,
        kind: 'life',
        date,
        startTime: time(start),
        endTime: time(end),
        allDay: false,
        repeatDays: [],
        repeatUntil: null,
        sourceText: null,
        lifeItemId: item.id,
      },
    ]);
    nav.say('Added to your week', () => events.remove(ids));
    await gone;
    await changed();
  }

  async function skip({ item }: Suggestion) {
    const undo = await life.hide(item.id);
    nav.say(`No more “${item.title}” for a week`, undo);
    await changed();
  }
  return {
    ...data,
    answer: (waiting: Waiting, happened: boolean, stamp?: boolean) => run(() => answer(waiting, happened, stamp)),
    add: (idea: Suggestion, gone?: Promise<void>) => run(() => add(idea, gone)),
    skip: (idea: Suggestion) => run(() => skip(idea)),
  };
}

export type Nudge = ReturnType<typeof useNudge>;

/** On Today, an older plan is not brought up any more. Life still asks. */
const RECENT_DAYS = 3;

/** On Today. An idea waits for its turn: in the evening, the day itself comes first. */
export function LifeNudge({ onChange }: { onChange: () => Promise<void> }) {
  const { clock, ratings } = useApp();
  const nav = useNav();
  const nudge = useNudge(onChange, undefined, RECENT_DAYS);
  const date = useDate();
  const early = useNow().getHours() < EVENING;
  const [rated] = useLoad(async () => (await ratings.on(date)).size > 0, [date, nav.changes]);
  if (nudge.waiting) return <DidItHappen waiting={nudge.waiting} answer={nudge.answer} />;
  const { idea } = nudge;
  if (!idea || !(early || rated)) return null;
  return (
    <section className="printer" aria-label="An idea for your free time">
      <div className="printer-body">
        <p className="serif">You have room {relativeDay(idea.date, clock())}.</p>
        <p className="hidden">
          {idea.item.title}, {formatTime(idea.start)} to {formatTime(idea.end)}?
        </p>
        <button className="soft-link life" onClick={() => nudge.skip(idea)}>
          Not this week
        </button>
      </div>
      <PrintedTicket
        key={`${idea.item.id} ${idea.date} ${idea.start}`}
        idea={idea}
        number={nudge.bucket!.indexOf(idea.item.id) + 1 || null}
        planned={nudge.planned!}
        onTake={(gone) => nudge.add(idea, gone)}
      />
    </section>
  );
}

export function DidItHappen({ waiting, answer }: { waiting: Waiting; answer: Nudge['answer'] }) {
  const { clock } = useApp();
  return (
    <section className="offer" aria-label="Did it happen?">
      <p className="serif">Did it happen?</p>
      <p className="muted small">
        “{waiting.title}” was planned {relativeDay(waiting.date, clock())}.
      </p>
      <div className="offer-buttons">
        <button className="button life-button" onClick={() => answer(waiting, true)}>
          Yes
        </button>
        <button className="soft-link life" onClick={() => answer(waiting, false)}>
          Not this time
        </button>
      </div>
    </section>
  );
}

const relativeDay = (date: string, now: Date): string =>
  date === localDate(now) ? 'for today' : `for ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}`;
