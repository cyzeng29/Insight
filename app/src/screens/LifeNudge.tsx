import { useApp, useLoad, useNav, useOnReturn } from '../app.ts';
import { addDays, localDate } from '../core/dates.ts';
import type { Waiting } from '../core/life.ts';
import { suggest, type Suggestion } from '../core/suggest.ts';
import { formatTime } from '../core/words.ts';
import { relativeDay } from './LifeScreen.tsx';

/** One thing at a time: first whether a planned thing happened, then an idea for free time. */
export function LifeNudge({ onChange }: { onChange: () => void }) {
  const { agenda, clock, events, life } = useApp();
  const nav = useNav();
  const [data, reload] = useLoad(async () => {
    const now = clock();
    const today = localDate(now);
    const [waiting] = await life.waiting();
    if (waiting) return { waiting };
    const planned = await agenda.between(today, addDays(today, 7));
    return { idea: suggest(await life.list(), planned, today, now.getHours() * 60 + now.getMinutes()) };
  }, [nav.changes]);
  useOnReturn(reload);

  const changed = () => {
    reload();
    onChange();
  };

  async function answer(waiting: Waiting, happened: boolean) {
    await life.answer(waiting, happened);
    changed();
  }

  async function add({ item, date, start, end }: Suggestion) {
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
    changed();
    nav.say('Added to your week', () => events.remove(ids));
  }

  async function skip({ item }: Suggestion) {
    const undo = await life.hide(item.id);
    changed();
    nav.say(`${item.title} will rest for a week`, undo);
  }

  if (data?.waiting) {
    const { waiting } = data;
    return (
      <section className="card life" aria-label="Did it happen?">
        <p>
          {waiting.title} was planned {relativeDay(waiting.date, clock())}. Did it happen?
        </p>
        <div className="card-buttons">
          <button className="button life-button" onClick={() => answer(waiting, true)}>
            Yes
          </button>
          <button className="button quiet" onClick={() => answer(waiting, false)}>
            Not this time
          </button>
        </div>
      </section>
    );
  }
  if (data?.idea) {
    const { idea } = data;
    return (
      <section className="card life" aria-label="An idea for your free time">
        <p className="muted small">You have room {relativeDay(idea.date, clock())}</p>
        <p>
          <strong>{idea.item.title}</strong>, {formatTime(idea.start)} to {formatTime(idea.end)}?
        </p>
        <div className="card-buttons">
          <button className="button life-button" onClick={() => add(idea)}>
            Add it
          </button>
          <button className="button quiet" onClick={() => skip(idea)}>
            Not this week
          </button>
        </div>
      </section>
    );
  }
  return null;
}
