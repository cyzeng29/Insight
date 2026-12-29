import { useLayoutEffect, useRef, useState } from 'react';
import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { PERIOD_NAMES, type LifeItem } from '../core/life.ts';
import type { Occurrence } from '../core/schedule.ts';
import { doneItems } from '../core/stamps.ts';
import { aboutSpan, shortTime } from '../core/words.ts';
import { useLanding } from '../ui/focus.ts';
import { GoalGlass } from '../ui/GoalGlass.tsx';
import { BackIcon, PlusIcon } from '../ui/icons.tsx';
import { Ticket } from '../ui/Ticket.tsx';
import { DidItHappen, useNudge } from './LifeNudge.tsx';

/** How many wishes show before "Show all". */
const FEW = 4;

export function LifeScreen() {
  const { life } = useApp();
  const nav = useNav();
  const today = useDate();
  const [items, reload] = useLoad(() => life.list(), [today, nav.changes]);
  useOnReturn(reload);
  const nudge = useNudge(reload, 'bucket');
  const [all, setAll] = useState(false);
  const someday = useRef<HTMLElement>(null);
  useGlide(someday);
  // Both at once, so that nothing moves when the free times are there.
  const ready = !!items && !!nudge.times;
  useLanding(ready);
  if (!ready) return null;
  const goals = items.filter((item) => item.type === 'resolution' && item.target);
  const open = items.filter((item) => item.type === 'bucket' && !item.doneOn);
  const times = nudge.times!;
  /** The next idea first, then what has a time, then the others. What is planned comes last. */
  const place = (item: LifeItem) => (item.plannedFor ? `3 ${item.plannedFor}` : item.id === nudge.idea?.item.id ? '0' : `${times.get(item.id)?.[0] ? 1 : 2} ${times.get(item.id)?.[0]?.date ?? ''}`);
  const wishes = [...open].sort((a, b) => place(a).localeCompare(place(b)));
  const shown = all || wishes.length <= FEW + 1 ? wishes : wishes.slice(0, FEW);
  const first = wishes[0] && !wishes[0].plannedFor && times.has(wishes[0].id) ? wishes[0] : undefined;
  const done = doneItems(items).length;
  const edit = (item: LifeItem) => nav.open({ name: 'life-item', itemId: item.id });

  /** The number itself shows a tap, and the minus takes it back. Only a slide is said, with the way back. */
  const count = async (item: LifeItem, next: number, slid: boolean) => {
    const undo = await life.setCount(item.id, next);
    if (slid) nav.say(`Now ${next} ${PERIOD_NAMES[item.target!.period]}`, undo);
    await reload();
  };

  return (
    <main className="screen life-screen">
      <header className="top">
        <p className="eyebrow">{formatDate(today, { weekday: 'long', month: 'short', day: 'numeric' }).replace(',', ' ·')}</p>
      </header>
      <h1>Life</h1>
      {nudge.waiting && <DidItHappen waiting={nudge.waiting} told={nudge.told} answer={(one, happened) => nudge.answer(one, happened, true)} />}
      <section className="life-part fits">
        <Heading title="Resolutions" line="Things to keep doing. Tap a glass to add one." add="Add a resolution" onAdd={() => nav.open({ name: 'life-item', type: 'resolution' })} />
        {goals.length > 0 ? (
          <ul className="goals" data-few={goals.length === 1 ? 'one' : goals.length === 2 || goals.length === 4 ? 'two' : undefined}>
            {goals.map((item, i) => (
              <GoalGlass key={item.id} item={item} slot={(i % 6) + 1} quiet={!!nudge.hard} onCount={(next, slid) => count(item, next, slid)} onOpen={() => edit(item)} />
            ))}
          </ul>
        ) : (
          <First example="Run twice a week" onAdd={() => nav.open({ name: 'life-item', type: 'resolution' })} />
        )}
      </section>
      <section className="life-part fits" ref={someday}>
        <Heading
          title="Someday"
          line={first ? 'Things to do once. Pull a ticket apart to plan it.' : 'Things to do once, when there is time.'}
          add="Add to Someday"
          onAdd={() => nav.open({ name: 'life-item', type: 'bucket' })}
        />
        {open.length === 0 && <First example="A pottery class" onAdd={() => nav.open({ name: 'life-item', type: 'bucket' })} />}
        {open.length > 0 && (
          <ul className="tickets">
            {shown.map((item) => (
              <li key={item.id} data-glide={`${item.id} ${item.plannedFor ? 'planned' : ''}`}>
                {!item.plannedFor && times.has(item.id) ? (
                  <Ticket item={item} times={times.get(item.id)!} find={(minutes) => nudge.free!(item, minutes)} onTake={nudge.add} onOpen={() => edit(item)} first={item === first} />
                ) : (
                  <Torn item={item} plan={nudge.planned!.find((one) => one.lifeItemId === item.id && one.date === item.plannedFor)} onOpen={() => edit(item)} />
                )}
              </li>
            ))}
          </ul>
        )}
        {shown.length < wishes.length && (
          <button className="soft-link" onClick={() => setAll(true)}>
            Show all {wishes.length}
          </button>
        )}
        {done > 0 && (
          <button className="done-row glass" data-glide="done" onClick={() => nav.open({ name: 'done' })}>
            <span>Done</span>
            <span className="muted">{done}</span>
            <BackIcon />
          </button>
        )}
      </section>
    </main>
  );
}

/** When something above goes or changes its place, the others glide to theirs. */
function useGlide(within: { current: HTMLElement | null }) {
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (!within.current) return;
    const top = within.current.getBoundingClientRect().top;
    const next = new Map<string, number>();
    for (const one of within.current.querySelectorAll<HTMLElement>('[data-glide]')) {
      // Where it will be, not where it is on the way.
      const moving = one.getAnimations();
      const way = moving.length > 0 ? new DOMMatrix(getComputedStyle(one).transform).f : 0;
      const place = one.getBoundingClientRect().top - way - top;
      const before = places.current.get(one.dataset.glide!);
      next.set(one.dataset.glide!, place);
      if (before === undefined || Math.abs(before - place) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) continue;
      for (const animation of moving) animation.cancel();
      one.animate([{ transform: `translateY(${before - place + way}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' });
    }
    places.current = next;
  });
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

/** A ticket without its stub: it is planned. Also one that is not to be offered now. */
function Torn({ item, plan, onOpen }: { item: LifeItem; plan?: Occurrence; onOpen: () => void }) {
  const { clock } = useApp();
  const nav = useNav();
  const { plannedFor } = item;
  const today = localDate(clock());
  const day =
    plannedFor === today ? 'today'
    : plannedFor === addDays(today, 1) ? 'tomorrow'
    : plannedFor && formatDate(plannedFor, plannedFor < addDays(today, 7) ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
  const when = plannedFor && `Planned for ${day}${plan && !plan.allDay ? ` at ${shortTime(plan.start)}` : ''}`;
  return (
    <div className="torn glass">
      <button className="torn-main" aria-label={item.title} onClick={onOpen}>
        <span>{item.title}</span>
        {(when || item.estimateMinutes) && <span className="muted small">{when ?? aboutSpan(item.estimateMinutes!).replace('~', 'about ')}</span>}
      </button>
      {plannedFor && (
        <button className="torn-see small" aria-label={`See it, ${item.title}`} onClick={() => nav.tab('week', plannedFor, plan ? [plan.eventId] : [])}>
          See it
        </button>
      )}
    </div>
  );
}
