import { useRef, useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { PERIOD_NAMES, type LifeItem } from '../core/life.ts';
import { doneItems } from '../core/stamps.ts';
import type { Suggestion } from '../core/suggest.ts';
import { aboutSpan, shortTime } from '../core/words.ts';
import { useLanding } from '../ui/focus.ts';
import { GoalBar } from '../ui/GoalBar.tsx';
import { BackIcon, PlusIcon } from '../ui/icons.tsx';
import { PlanSheet, Ticket, type Take } from '../ui/Ticket.tsx';
import { DidItHappen, useNudge } from './LifeNudge.tsx';

/** How many wishes show before "Show all". */
const FEW = 4;

export function LifeScreen() {
  const { life } = useApp();
  const nav = useNav();
  const { run } = useAction();
  const today = useDate();
  const [items, reload] = useLoad(() => life.list(), [today, nav.changes]);
  useOnReturn(reload);
  const nudge = useNudge(reload, 'bucket');
  const [all, setAll] = useState(false);
  // Both at once, so that nothing moves when the free times are there.
  const ready = !!items && !!nudge.times;
  useLanding(ready);
  if (!ready) return null;
  const goals = items.filter((item) => item.type === 'resolution' && item.target);
  const open = items.filter((item) => item.type === 'bucket' && !item.doneOn);
  const times = nudge.times!;
  // The ticket is one thing that fits this week. What is planned comes next.
  const top = open.find((item) => item.id === nudge.idea?.item.id);
  const rest = open.filter((item) => item !== top).sort((a, b) => (a.plannedFor ?? '9').localeCompare(b.plannedFor ?? '9'));
  const shown = all || rest.length <= FEW + 1 ? rest : rest.slice(0, FEW);
  const done = doneItems(items).length;
  const edit = (item: LifeItem) => nav.open({ name: 'life-item', itemId: item.id });

  /** Saves a new number, and says it with the way back. */
  const count = (item: LifeItem, next: number, save: () => Promise<() => Promise<void>>) =>
    run(async () => {
      const undo = await save();
      nav.say(needsSupport(item.title) ? 'Counted' : `${item.title}: ${next} ${PERIOD_NAMES[item.target!.period]}`, undo);
      await reload();
    });

  return (
    <main className="screen life-screen">
      <header className="top">
        <p className="eyebrow">{formatDate(today, { weekday: 'long', month: 'short', day: 'numeric' }).replace(',', ' ·')}</p>
      </header>
      <h1>Life</h1>
      {nudge.waiting && <DidItHappen waiting={nudge.waiting} answer={(one, happened) => nudge.answer(one, happened, true)} />}
      <section className="life-part fits">
        <Heading title="Resolutions" line="Things to keep doing. Tap a bar to add one." add="Add a resolution" onAdd={() => nav.open({ name: 'life-item', type: 'resolution' })} />
        {goals.length > 0 ? (
          <ul className="goals">
            {goals.map((item, i) => (
              <GoalBar
                key={item.id}
                item={item}
                slot={(i % 6) + 1}
                today={today}
                onAdd={() => count(item, item.progress + 1, () => life.record(item.id))}
                onSet={(next) => count(item, next, () => life.setCount(item.id, next))}
                onOpen={() => edit(item)}
              />
            ))}
          </ul>
        ) : (
          <First example="Run twice a week" onAdd={() => nav.open({ name: 'life-item', type: 'resolution' })} />
        )}
      </section>
      <section className="life-part fits">
        <Heading
          title="Someday"
          line={top ? 'Things to do once. Pull the ticket to plan it.' : 'Things to do once, when there is time.'}
          add="Add to Someday"
          onAdd={() => nav.open({ name: 'life-item', type: 'bucket' })}
        />
        {open.length === 0 && <First example="A pottery class" onAdd={() => nav.open({ name: 'life-item', type: 'bucket' })} />}
        {top && (
          <Ticket key={`${top.id} ${times.get(top.id)![0]!.date}`} times={times.get(top.id) as [Suggestion]} onTake={nudge.add} onOpen={() => edit(top)} />
        )}
        {rest.length > 0 && (
          <ul className="wishes glass">
            {shown.map((item) => (
              <Wish key={item.id} item={item} times={times.get(item.id)} onTake={nudge.add} onOpen={() => edit(item)} />
            ))}
            {shown.length < rest.length && (
              <li>
                <button className="wish-open muted" onClick={() => setAll(true)}>
                  Show all {rest.length}
                </button>
              </li>
            )}
          </ul>
        )}
        {done > 0 && (
          <button className="done-row glass" onClick={() => nav.open({ name: 'done' })}>
            <span>Done</span>
            <span className="muted">{done}</span>
            <BackIcon />
          </button>
        )}
      </section>
    </main>
  );
}

function Heading({ title, line, add, onAdd }: { title: string; line: string; add: string; onAdd: () => void }) {
  return (
    <div className="life-heading">
      <h2>{title}</h2>
      <button className="icon-button" aria-label={add} onClick={onAdd}>
        <PlusIcon />
      </button>
      <p className="muted small">{line}</p>
    </div>
  );
}

/** In place of a list that is still empty. */
function First({ example, onAdd }: { example: string; onAdd: () => void }) {
  return (
    <button className="first glass" onClick={onAdd}>
      <PlusIcon />
      <span>
        Add the first one
        <span className="muted small">{example}</span>
      </span>
    </button>
  );
}

interface WishProps {
  item: LifeItem;
  /** Without any, the user chooses. Undefined when nothing is to be offered. */
  times?: Suggestion[];
  onTake: Take;
  onOpen: () => void;
}

/** One line for each of the others: what it is, and when it is planned or would fit. */
function Wish({ item, times, onTake, onOpen }: WishProps) {
  const { clock } = useApp();
  const nav = useNav();
  const sheet = useRef<HTMLDialogElement>(null);
  const first = times?.[0];
  return (
    <li>
      <button className="wish-open" onClick={onOpen}>
        <span>{item.title}</span>
        {item.estimateMinutes && <span className="muted small">{aboutSpan(item.estimateMinutes).replace('~', 'about ')}</span>}
      </button>
      {item.plannedFor ? (
        <span className="wish-planned small">Planned {item.plannedFor === localDate(clock()) ? 'today' : formatDate(item.plannedFor, { month: 'short', day: 'numeric' })}</span>
      ) : first ? (
          <>
            <button
              className="wish-time small"
              aria-label={`Plan ${item.title}, ${formatDate(first.date, { weekday: 'long' })} at ${shortTime(first.start)}`}
              onClick={() => sheet.current!.showModal()}
            >
              {first.date === localDate(clock()) ? 'Today' : formatDate(first.date, { weekday: 'short' })} {shortTime(first.start)}
            </button>
            <PlanSheet ref={sheet} times={times} onPlan={onTake} />
          </>
      ) : (
        times && (
          <button className="wish-time small" aria-label={`Plan ${item.title}`} onClick={() => nav.open({ name: 'new-event', item })}>
            Pick a time
          </button>
        )
      )}
    </li>
  );
}
