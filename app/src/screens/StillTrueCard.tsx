import { useRef } from 'react';
import { useAction, useApp, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { Offer } from '../core/stillTrue.ts';
import { closeGap } from '../ui/closeGap.ts';

/** An answer from a few weeks ago, beside its question. At most one a week. */
export function StillTrueCard({ offer, onDone }: { offer: Offer; onDone: () => Promise<void> }) {
  const { stillTrue } = useApp();
  const nav = useNav();
  const { run } = useAction();
  const card = useRef<HTMLElement>(null);
  const { entry, question, questionId, quote } = offer;

  async function keep() {
    const undo = await stillTrue.keep(offer);
    await closeGap(card.current!, onDone);
    nav.say('Marked as still true', undo);
  }
  async function leave() {
    const undo = await stillTrue.leave(offer);
    await closeGap(card.current!, onDone);
    nav.say('Put away', undo);
  }
  async function change() {
    await stillTrue.change(offer);
    nav.open({ name: 'write', questionId });
  }

  return (
    <section ref={card} className="glass still-true" aria-labelledby="still-true">
      <h2 id="still-true">Still true?</h2>
      <button className="then" onClick={() => nav.open({ name: 'entry', entryId: entry.id })}>
        <span className="muted small">{question}</span>
        <q className="serif">{quote}</q>
        <span className="eyebrow">You wrote this on {formatDate(entry.date, { month: 'long', day: 'numeric' })}</span>
      </button>
      <div className="still-answers">
        <button className="button quiet" onClick={() => run(keep)}>
          Still true
        </button>
        <button className="button quiet" onClick={() => run(change)}>
          Not anymore
        </button>
      </div>
      <button className="soft-link" onClick={() => run(leave)}>
        Not now
      </button>
    </section>
  );
}
