import { useAction, useApp, useDate, useLoad, useNav, useNow, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate } from '../core/dates.ts';
import type { LifeItem } from '../core/life.ts';
import { countAnswers, countLine, movedStart, passed, type Answer, type LivedState } from '../core/lived.ts';
import { dayPlan, type Occurrence } from '../core/schedule.ts';
import { suggest, type Suggestion } from '../core/suggest.ts';
import { formatBlock, formatTime } from '../core/words.ts';
import { PageBar } from '../ui/PageBar.tsx';
import { showsSupport } from './CheckInCard.tsx';

const STATES: Record<LivedState, string> = { kept: 'Happened', moved: 'Moved', slipped: 'Didn’t happen' };
const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** A day looked back on: what became of everything that was planned. */
export function RingPage({ date }: { date: string }) {
  const app = useApp();
  const { agenda, events, lived } = app;
  const nav = useNav();
  const { run } = useAction();
  const today = useDate();
  const now = useNow();
  const minutes = now.getHours() * 60 + now.getMinutes();

  const [data, reload] = useLoad(async () => {
    const plan = dayPlan(await agenda.between(date, date), date);
    // What ran over from the night before belongs to that day.
    const all = plan.blocks.filter((one) => one.date === date);
    const own = { ...plan, blocks: all.filter((one) => !needsSupport(one.title)) };
    const answers = await lived.on(date);
    // Nothing cheerful and no question on a hard day, or beside words of danger.
    const quiet = own.blocks.length < all.length || (await showsSupport(app, today));
    const missed = own.blocks.find((one) => one.kind === 'life' && answers.get(one.eventId)?.state === 'slipped');
    return {
      plan: own, answers, quiet,
      room: missed && !quiet ? await roomFor(missed) : null,
    };
  }, [date, today, nav.changes]);
  useOnReturn(reload);
  if (!data) return null;

  /** Another time in the next days for something that slipped, unless it is planned again already. */
  async function roomFor(missed: Occurrence): Promise<Suggestion | null> {
    const from = addDays(today, 1);
    const planned = await agenda.between(from, addDays(from, 7));
    const again = planned.filter((one) => one.date >= from && (one.title === missed.title || (missed.lifeItemId && one.lifeItemId === missed.lifeItemId)));
    const item: LifeItem = {
      id: missed.lifeItemId ?? '', type: 'bucket', title: missed.title, estimateMinutes: missed.end - missed.start, target: null, since: date,
      doneOn: null, hiddenUntil: null, progress: 0, history: [], plannedFor: null, plannedDates: again.map((one) => one.date),
    };
    return suggest([item], planned, from, 0, missed.start);
  }

  const { plan, answers, quiet, room } = data;
  const asked = passed(plan, date, today, minutes);
  const count = countAnswers(asked, answers);
  const closed = asked.length > 0 && count.open === 0;

  const answer = (one: Occurrence, state: LivedState | null, start = answers.get(one.eventId)?.start ?? one.start + 60) =>
    run(async () => {
      await lived.set(one, state && { state, start: state === 'moved' ? movedStart(start) : null });
      await reload();
    });
  const keepAll = () =>
    run(async () => {
      for (const one of asked) if (!answers.has(one.eventId)) await lived.set(one, { state: 'kept', start: null });
      await reload();
    });
  const move = ({ item, date: to, start, end }: Suggestion) =>
    run(async () => {
      const ids = await events.add([
        {
          title: item.title, kind: 'life', date: to, startTime: time(start), endTime: time(end), allDay: false, repeatDays: [], repeatUntil: null,
          sourceText: null, lifeItemId: item.id || null,
        },
      ]);
      nav.say(`Planned for ${formatDate(to, { weekday: 'long' })}`, () => events.remove(ids));
      await reload();
    });

  const slipped = asked.filter((one) => answers.get(one.eventId)?.state === 'slipped');
  const about = slipped.length === 1 ? slipped[0]!.title : null;
  return (
    <main className="screen plain went-page">
      <PageBar label={`${formatDate(date, { weekday: 'long' })} · ${formatDate(date, { month: 'short', day: 'numeric' })}`} />
      <div>
        <h1>How it went</h1>
        <p className="muted small" role="status">{asked.length > 0 ? countLine(count) : 'Nothing has passed yet.'}</p>
      </div>
      {asked.length > 0 && (
        <ul className="went-list" aria-label="What was planned">
          {asked.map((one) => {
            const now = answers.get(one.eventId);
            return (
              <li key={one.eventId} className={`glass ${one.kind}${now?.state === 'slipped' ? ' is-off' : ''}`}>
                <p>
                  <b>{one.title}</b>
                  <span className="muted small">{formatBlock(one)}</span>
                </p>
                <div className="went-states" role="group" aria-label={`What became of ${one.title}`}>
                  {(Object.keys(STATES) as LivedState[]).map((state) => (
                    <button key={state} aria-pressed={now?.state === state} onClick={() => answer(one, now?.state === state ? null : state)}>
                      {STATES[state]}
                    </button>
                  ))}
                </div>
                {now?.state === 'moved' && <Began one={one} now={now} onChange={(start) => answer(one, 'moved', start)} />}
              </li>
            );
          })}
        </ul>
      )}
      {count.open > 1 && (
        <button className="glass pill" onClick={keepAll}>
          {count.open === asked.length ? 'All of it happened' : 'The rest happened'}
        </button>
      )}
      {closed && !quiet && (
        <div className="went-next">
          <button className="glass pill" onClick={() => nav.open({ name: 'write', about: about ? `what took the place of “${about}”` : formatDate(date, { weekday: 'long' }) })}>
            Write about it
          </button>
          {room && (
            <button className="glass pill life" onClick={() => move(room)} aria-label={`Plan ${room.item.title} again on ${formatDate(room.date, { weekday: 'long' })}, ${formatTime(room.start)}`}>
              Plan it again, {formatDate(room.date, { weekday: 'short' })} {formatTime(room.start)}
            </button>
          )}
        </div>
      )}
    </main>
  );
}

/** When it really was. */
function Began({ one, now, onChange }: { one: Occurrence; now: Answer; onChange: (start: number) => void }) {
  const start = now.start ?? one.start;
  return (
    <div className="went-began">
      <span className="muted small">It began at</span>
      <button className="icon-button" aria-label={`${one.title}, 15 minutes earlier`} disabled={start <= 0} onClick={() => onChange(start - 15)}>
        −
      </button>
      <b role="status">{formatTime(start)}</b>
      <button className="icon-button" aria-label={`${one.title}, 15 minutes later`} disabled={start >= 1425} onClick={() => onChange(start + 15)}>
        +
      </button>
    </div>
  );
}
