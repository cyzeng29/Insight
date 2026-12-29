import { useAction, useApp, useDate, useLoad, useNav, useOnReturn, type App } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { countedLine, type LifeItem, type Waiting } from '../core/life.ts';
import { forPictures } from '../core/patterns.ts';
import { timeOf } from '../core/schedule.ts';
import { freeTimes, offers, type Suggestion } from '../core/suggest.ts';
import { askToCount, toldIn } from '../core/told.ts';
import { shortTime } from '../core/words.ts';
import { inkNext } from '../ui/freshInk.ts';
import { Ticket } from '../ui/Ticket.tsx';
import { showsSupport } from './CheckInCard.tsx';

/**
 * The next thing to ask about Life: whether a planned thing happened, or an idea for free time.
 * Ideas can be kept to one type of item. `onIdea` is told when one was taken or put away, and gives the way to undo that.
 */
export function useNudge(onChange: () => Promise<unknown>, type?: LifeItem['type'], onIdea?: () => Promise<() => Promise<void>>) {
  const app = useApp();
  const { agenda, clock, events, life, settings } = app;
  const nav = useNav();
  const { run } = useAction();
  /** On its own, so that a ticket that is pulled off right after another answer still counts. */
  const planning = useAction();
  const date = useDate();
  const [data, reload] = useLoad(async () => {
    const now = clock();
    const today = localDate(now);
    // Words of danger in a name are never suggested.
    const all = await life.list();
    const items = all.filter((item) => (!type || item.type === type) && !needsSupport(item.title));
    const planned = await agenda.between(today, addDays(today, 7));
    const minutes = now.getHours() * 60 + now.getMinutes();
    // A hard day asks for nothing more.
    const support = await showsSupport(app, today);
    /** The free times of each item, by its id. None on a hard day, or for something that is not to be offered. */
    const times = support ? new Map<string, Suggestion[]>() : offers(items, planned, today, minutes);
    const over = support ? [] : (await life.waiting()).filter(({ title }) => !needsSupport(title));
    const asked = await Promise.all(over.map(async (waiting) => ({ waiting, told: await toldAbout(app, waiting) })));
    return {
      /** Everything that is over and has no answer yet, oldest first. */
      asked,
      waiting: asked[0]?.waiting,
      told: asked[0]?.told,
      idea: [...times.values()].find((one) => one.length > 0)?.[0] ?? null,
      times,
      hard: support,
      /** What is in the next days, for those that are planned. */
      planned,
      /** Every free time for something that takes so long, also on days that something else would take. */
      free: (item: LifeItem, estimateMinutes = item.estimateMinutes) => freeTimes({ ...item, estimateMinutes }, planned, today, minutes),
      bucket: all.filter((item) => item.type === 'bucket').map(({ id }) => id),
    };
  }, [date, nav.changes]);
  useOnReturn(reload);

  const changed = () => Promise.all([reload(), onChange()]);

  /** With `stamp`, something from the bucket list that happened gets its stamp on the page of what is done. Not on a hard day. */
  async function answer(waiting: Waiting, happened: boolean, stamp = false) {
    const undo = await life.answer(waiting, happened);
    const inked = happened && stamp && data?.bucket.includes(waiting.itemId) && (await settings.get('supportDate').catch(() => null)) !== date;
    if (inked) {
      inkNext(waiting.itemId);
      nav.open({ name: 'done' });
    }
    const item = await life.get(waiting.itemId);
    nav.say(!happened ? 'Noted' : item?.type === 'bucket' ? 'Marked as done' : countedLine(waiting.title, item?.target ?? null, waiting.date, date), undo);
    // The question of the day can be about it.
    nav.refresh();
    await changed();
  }

  /** `gone` is when the torn ticket is out of sight. It is saved long before. */
  async function add({ item, date, start, end }: Suggestion, gone?: Promise<void>) {
    const ids = await events.add([
      {
        title: item.title,
        kind: 'life',
        date,
        startTime: timeOf(start),
        endTime: timeOf(end),
        allDay: false,
        repeatDays: [],
        repeatUntil: null,
        sourceText: null,
        lifeItemId: item.id,
      },
    ]);
    const back = await onIdea?.();
    nav.say(`Planned for ${dayName(date)} at ${shortTime(start)}`, async () => (await events.remove(ids), await back?.()), false, () => nav.tab('week', date, ids));
    await gone;
    await changed();
  }

  const dayName = (day: string) => (day === date ? 'today' : formatDate(day, { weekday: 'long' }));

  async function skip({ item }: Suggestion) {
    const undo = await life.hide(item.id);
    const back = await onIdea?.();
    nav.say(`No more “${item.title}” for a week`, async () => (await undo(), await back?.()));
    await changed();
  }
  return {
    ...data,
    answer: (waiting: Waiting, happened: boolean, stamp?: boolean) => run(() => answer(waiting, happened, stamp)),
    /** Says whether it was saved. */
    add: async (idea: Suggestion, gone?: Promise<void>) => {
      let saved = false;
      await planning.run(async () => {
        await add(idea, gone);
        saved = true;
      });
      return saved;
    },
    skip: (idea: Suggestion) => run(() => skip(idea)),
  };
}

export type Nudge = ReturnType<typeof useNudge>;

/** Something from Life that fits some free time, on Today. */
export function IdeaCard({ times, onTake }: { times: Suggestion[]; onTake: Nudge['add'] }) {
  const [first] = times;
  if (!first) return null;
  return (
    <section className="nudge" aria-label="An idea for your free time">
      <Ticket key={`${first.item.id} ${first.date} ${first.start}`} item={first.item} times={times} onTake={onTake} first />
    </section>
  );
}

export interface Told {
  /** The user's own sentence. */
  quote: string;
  /** Something to do once, and not a resolution. */
  once: boolean;
}

/** What the journal already says about it, on the same day. Not if that day was counted before: then it may be about that. */
async function toldAbout({ journal, life }: App, { title, date, itemId }: Waiting): Promise<Told | undefined> {
  const item = await life.get(itemId);
  if (!item || (await life.countedOn(itemId, date))) return;
  const weekday = formatDate(date, { weekday: 'long' }).toLowerCase();
  for (const { text } of await forPictures((await journal.list()).filter((entry) => entry.date === date))) {
    const quote = toldIn(text, title, weekday);
    if (quote) return { quote, once: item.type === 'bucket' };
  }
}

export function DidItHappen({ waiting, told, answer }: { waiting: Waiting; told?: Told; answer: Nudge['answer'] }) {
  const { clock } = useApp();
  if (told) {
    const day = waiting.date === localDate(clock()) ? 'today' : formatDate(waiting.date, { weekday: 'long' });
    return (
      <section className="asked is-told glass" aria-label="Did it happen?">
        <p>
          <span className="muted small">You wrote</span>
          <q className="serif">{told.quote}</q>
          <span>{askToCount(waiting.title, day, told.once)}</span>
        </p>
        <button className="button life-button" onClick={() => answer(waiting, true)}>
          {told.once ? 'Mark as done' : 'Count it'}
        </button>
        <button className="button quiet" onClick={() => answer(waiting, false)}>
          Not that one
        </button>
      </section>
    );
  }
  const day = waiting.date === localDate(clock()) ? 'today' : formatDate(waiting.date, { weekday: 'long', month: 'short', day: 'numeric' });
  return (
    <section className="asked glass" aria-label="Did it happen?">
      <p>
        <span className="serif">Did it happen?</span>
        <span className="muted small">
          {waiting.title}, {day}
        </span>
      </p>
      <button className="button life-button" onClick={() => answer(waiting, true)}>
        Yes
      </button>
      <button className="button quiet" onClick={() => answer(waiting, false)}>
        No
      </button>
    </section>
  );
}
