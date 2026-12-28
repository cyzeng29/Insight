import type { ReactNode } from 'react';
import { useAction, useApp, useLoad, useNav, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { goalName, PERIOD_NAMES, type LifeItem, type Target } from '../core/life.ts';
import type { Suggestion } from '../core/suggest.ts';
import { aboutSpan, shortTime } from '../core/words.ts';
import { useLanding } from '../ui/focus.ts';
import { PlusIcon } from '../ui/icons.tsx';
import { useTear } from '../ui/useTear.ts';
import { DidItHappen, useNudge } from './LifeNudge.tsx';

export function LifeScreen() {
  const { life } = useApp();
  const nav = useNav();
  const { run } = useAction();
  const [items, reload] = useLoad(() => life.list(), [nav.changes]);
  useOnReturn(reload);
  const { waiting, idea, answer, add } = useNudge(reload, 'bucket');
  useLanding(!!items);
  if (!items) return null;
  const resolutions = items.filter((item) => item.type === 'resolution');
  // What can be booked now comes first, and what is done comes last.
  const rank = ({ item }: { item: LifeItem }) => (item.doneOn ? 2 : item.id === idea?.item.id ? 0 : 1);
  const bucket = items
    .filter((item) => item.type === 'bucket')
    .map((item, index) => ({ item, number: index + 1 }))
    .sort((a, b) => rank(a) - rank(b));
  // The last one that was done stays here. The passport keeps them all.
  const done = bucket.filter(({ item }) => item.doneOn).sort((a, b) => b.item.doneOn!.localeCompare(a.item.doneOn!));
  const shown = bucket.filter((one) => !one.item.doneOn || one === done[0]);

  async function record(item: LifeItem) {
    const undo = await life.record(item.id);
    nav.say(needsSupport(item.title) ? 'Counted' : `${item.title}: counted`, undo);
    await reload();
  }

  return (
    <main className="screen">
      <header className="top">
        <p className="eyebrow">Life · Outside of work</p>
        <span className="life-doors">
          {bucket.length > 0 && (
            <button className="soft-link" onClick={() => nav.open({ name: 'passport' })}>
              Passport
            </button>
          )}
          <button className="icon-button" aria-label="Add to Life" onClick={() => nav.open({ name: 'life-item' })}>
            <PlusIcon />
          </button>
        </span>
      </header>
      <h1 className="life-title">
        Things you said you’d do <em className="life">someday.</em>
      </h1>
      {waiting && <DidItHappen waiting={waiting} answer={(one, happened) => answer(one, happened, true)} />}
      {items.length === 0 && (
        <>
          <p className="muted">
            Keep things you want to do here, such as a pottery class, or running twice a week. When your week has room,
            Insight+ will suggest a time.
          </p>
          <button className="button" onClick={() => nav.open({ name: 'life-item' })}>
            Add the first one
          </button>
        </>
      )}
      {bucket.length > 0 && (
        <ul className="tickets fits">
          {shown.map(({ item, number }) => (
            <Ticket key={item.id} item={item} number={number} idea={idea?.item.id === item.id ? idea : null} onAdd={add} />
          ))}
        </ul>
      )}
      {done.length > 1 && (
        <button className="soft-link more-stamps" onClick={() => nav.open({ name: 'passport' })}>
          {done.length - 1} more in your passport
        </button>
      )}
      {resolutions.length > 0 && (
        <section>
          <div className="life-heading">
            <h2>Resolutions</h2>
            <button className="soft-link" onClick={() => nav.open({ name: 'resolutions' })}>
              See them take shape
            </button>
          </div>
          <ul className="resolutions">
            {resolutions.map((item) => (
              <li key={item.id}>
                <button className="resolution-open" onClick={() => nav.open({ name: 'life-item', itemId: item.id })}>
                  <span>{goalName(item.title, item.target!)}</span>
                  <span className="muted small">
                    {item.progress} of {item.target!.count} {PERIOD_NAMES[item.target!.period]}
                  </span>
                </button>
                <Progress item={item} target={item.target!} />
                <button className="icon-button" aria-label={`Count ${item.title} once`} onClick={() => run(() => record(item))}>
                  <PlusIcon />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

interface TicketProps {
  item: LifeItem;
  number: number;
  idea: Suggestion | null;
  onAdd: (idea: Suggestion, gone: Promise<void>) => Promise<void>;
}

function Ticket({ item, number, idea, onAdd }: TicketProps) {
  const { clock } = useApp();
  const nav = useNav();
  const day = (date: string) => formatDate(date, { month: 'short', day: 'numeric' });
  const since =
    item.since.slice(0, 7) === localDate(clock()).slice(0, 7) ? `Added ${day(item.since)}` : `On your list since ${formatDate(item.since, { month: 'long' })}`;
  const about = item.estimateMinutes ? aboutSpan(item.estimateMinutes) : null;
  return (
    <li className={item.doneOn ? 'ticket is-done' : 'ticket'}>
      <button className="ticket-main whole" onClick={() => nav.open({ name: 'life-item', itemId: item.id })}>
        <span className="eyebrow">Bucket list · Nº {String(number).padStart(2, '0')}</span>
        <span className="ticket-title">{item.title}</span>
        <span className="small muted">
          {item.doneOn ? `You did it on ${day(item.doneOn)}` : [since, about].filter(Boolean).join(' · ')}
        </span>
      </button>
      {item.doneOn ? (
        <Stub top={formatDate(item.doneOn, { month: 'short' })} main={item.doneOn.slice(0, 4)}>
          <b className="stamp">Done</b>
        </Stub>
      ) : idea ? (
        <FreeStub key={`${idea.date} ${idea.start}`} idea={idea} onAdd={onAdd} />
      ) : item.plannedFor ? (
        <Stub top="Planned" main={day(item.plannedFor)} />
      ) : (
        <Stub top="Someday" main={about ?? 'any day'} />
      )}
    </li>
  );
}

/** The free time a ticket fits. A tap books it, and so does tearing it off. */
function FreeStub({ idea, onAdd }: { idea: Suggestion; onAdd: TicketProps['onAdd'] }) {
  const tear = useTear('right', (gone) => onAdd(idea, gone));
  return (
    <button
      className="stub free-stub"
      aria-label={`Add ${idea.item.title} on ${formatDate(idea.date, { weekday: 'long' })} at ${shortTime(idea.start)}`}
      {...tear}
    >
      <span className="eyebrow">Free</span>
      <span className="stub-main">
        {formatDate(idea.date, { weekday: 'short' })} {shortTime(idea.start)}
      </span>
      <span className="tiny">tap to book</span>
    </button>
  );
}

function Stub({ top, main, children }: { top: string; main: string; children?: ReactNode }) {
  return (
    <span className="stub">
      <span className="eyebrow">{top}</span>
      <span className="stub-main">{main}</span>
      {children}
    </span>
  );
}

/** Eight weeks of dots for a small weekly goal. Otherwise books on a shelf, or a bar if there are too many. */
function Progress({ item, target: { count, period } }: { item: LifeItem; target: Target }) {
  if (period === 'week' && count <= 3) {
    return (
      <span className="dots" aria-hidden="true">
        {item.history.map((done, week) => (
          <span key={week}>
            {Array.from({ length: count }, (_, i) => (
              <i key={i} className={i < done ? 'on' : undefined} />
            ))}
          </span>
        ))}
      </span>
    );
  }
  if (count <= 31) {
    return (
      <span className="shelf" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <i key={i} className={i < item.progress ? 'on' : undefined} />
        ))}
      </span>
    );
  }
  return (
    <span className="bar-goal" aria-hidden="true">
      <i style={{ width: `${Math.min(100, (item.progress / count) * 100)}%` }} />
    </span>
  );
}
