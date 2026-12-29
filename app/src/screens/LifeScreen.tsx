import { useApp, useLoad, useNav, useOnReturn } from '../app.ts';
import { formatDate, localDate } from '../core/dates.ts';
import type { LifeItem, Period } from '../core/life.ts';
import { formatSpan } from '../core/words.ts';
import { PlusIcon } from '../ui/icons.tsx';
import { LifeNudge } from './LifeNudge.tsx';

export const PERIOD_NAMES: Record<Period, string> = { week: 'this week', month: 'this month', year: 'this year' };

export function LifeScreen() {
  const { life } = useApp();
  const nav = useNav();
  const [items, reload] = useLoad(() => life.list(), [nav.changes]);
  useOnReturn(reload);
  if (!items) return null;
  const resolutions = items.filter((item) => item.type === 'resolution');
  const bucket = items.filter((item) => item.type === 'bucket').sort((a, b) => Number(!!a.doneOn) - Number(!!b.doneOn));

  async function record(item: LifeItem) {
    const undo = await life.record(item.id);
    reload();
    nav.say(`${item.title}: counted`, undo);
  }

  return (
    <main className="screen">
      <header className="row">
        <h1>Life</h1>
        <button className="icon-button" aria-label="Add to Life" onClick={() => nav.open({ name: 'life-item' })}>
          <PlusIcon />
        </button>
      </header>
      <LifeNudge onChange={reload} />
      {items.length === 0 && (
        <p className="muted">
          Keep things you want to do here, such as a pottery class, or running twice a week. When your week has room, Insight+
          will suggest a time.
        </p>
      )}

      {resolutions.length > 0 && (
        <section className="stack">
          <h2>Resolutions</h2>
          {resolutions.map((item) => (
            <div key={item.id} className="resolution">
              <button className="resolution-open" onClick={() => nav.open({ name: 'life-item', itemId: item.id })}>
                <span>{item.title}</span>
                <span className="muted small">
                  {item.progress} of {item.target!.count} {PERIOD_NAMES[item.target!.period]}
                </span>
              </button>
              <button className="button quiet" aria-label={`Count ${item.title} once`} onClick={() => record(item)}>
                +1
              </button>
              <Progress done={item.progress} of={item.target!.count} />
            </div>
          ))}
        </section>
      )}

      {bucket.length > 0 && (
        <section className="stack">
          <h2>Someday</h2>
          {bucket.map((item) => (
            <button key={item.id} className="ticket" onClick={() => nav.open({ name: 'life-item', itemId: item.id })}>
              <span className="ticket-main">
                <span>{item.title}</span>
                {item.estimateMinutes && <span className="small ticket-note">About {formatSpan(item.estimateMinutes)}</span>}
              </span>
              <Stub item={item} />
            </button>
          ))}
        </section>
      )}
    </main>
  );
}

function Stub({ item }: { item: LifeItem }) {
  const short = (date: string) => formatDate(date, { month: 'short', day: 'numeric' });
  if (item.doneOn) return <span className="stub done">Done {short(item.doneOn)}</span>;
  return <span className="stub">{item.plannedFor ? short(item.plannedFor) : 'Someday'}</span>;
}

/** Dots for small targets, and a bar for large ones. */
function Progress({ done, of }: { done: number; of: number }) {
  if (of > 7) {
    return (
      <div className="balance" aria-hidden="true">
        <b style={{ width: `${Math.min(100, (done / of) * 100)}%` }} />
      </div>
    );
  }
  return (
    <div className="dots" aria-hidden="true">
      {Array.from({ length: Math.max(of, done) }, (_, i) => (
        <i key={i} className={i < done ? 'on' : undefined} />
      ))}
    </div>
  );
}

export const relativeDay = (date: string, now: Date): string =>
  date === localDate(now) ? 'today' : `on ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}`;
