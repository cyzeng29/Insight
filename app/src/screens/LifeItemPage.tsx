import { useState } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { localDate } from '../core/dates.ts';
import { lifeProblem, pastWeeks, PERIOD_NAMES, type LifeInput, type LifeItem, type Period } from '../core/life.ts';
import { DEFAULT_ESTIMATE } from '../core/suggest.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { inkNext } from '../ui/freshInk.ts';
import { Choice } from '../ui/EventFields.tsx';
import { MinusIcon, PlusIcon } from '../ui/icons.tsx';
import { TargetFields } from '../ui/TargetFields.tsx';
import { PageBar } from '../ui/PageBar.tsx';

export const LIFE_PROBLEMS = {
  title: 'Give it a name first.',
  estimate: 'The time it takes should be between 1 minute and 12 hours.',
  target: 'The goal should be a whole number from 1 to 1000.',
};
const EMPTY: LifeInput = { type: 'bucket', title: '', estimateMinutes: null, target: null };

export function LifeItemPage({ itemId, type }: { itemId?: string; type?: LifeItem['type'] }) {
  const { life } = useApp();
  const [item] = useLoad(async () => (itemId ? await life.get(itemId) : null), [itemId]);
  return item === undefined ? null : <LifeForm item={item} type={type} />;
}

function LifeForm({ item, type = 'bucket' }: { item: LifeItem | null; type?: LifeItem['type'] }) {
  const { clock, life, settings } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [input, setInput] = useState<LifeInput>(item ?? { ...EMPTY, type });
  const [count, setCount] = useState(item?.progress ?? 0);
  const set = (change: Partial<LifeInput>) => setInput({ ...input, ...change });
  const target = input.target ?? { count: 2, period: 'week' as Period };
  /** The number can be corrected while it is about the same week, month or year. */
  const counted = item?.target?.period === target.period;
  const past = item?.target?.period === 'week' ? pastWeeks(item, localDate(clock())) : [];

  /** Saves what is in the fields, and then goes on. */
  function save(then: () => void | Promise<void>) {
    const next = { ...input, target: input.type === 'resolution' ? target : null };
    const problem = lifeProblem(next);
    if (problem) return nav.say(LIFE_PROBLEMS[problem]);
    void run(async () => {
      if (item) await life.change(item.id, next);
      if (item && counted && count !== item.progress) await life.setCount(item.id, count);
      if (!item) await life.add(next);
      await then();
      if (needsSupport(next.title)) nav.open({ name: 'support' });
    });
  }
  const done = (message: string) => {
    nav.back();
    nav.say(message);
  };

  /** The stamp comes down once it is saved. Not on a hard day. */
  async function setDone(item: LifeItem) {
    if (item.doneOn) {
      await life.setDone(item.id, false);
      return done('Back on the list');
    }
    await life.setDone(item.id, true);
    const hard = needsSupport(input.title) || (await settings.get('supportDate').catch(() => null)) === localDate(clock());
    if (hard) return done('Done');
    inkNext(item.id);
    nav.swap({ name: 'done' });
    nav.say('Marked as done', () => life.setDone(item.id, false));
  }

  return (
    <main className="screen plain">
      <PageBar label="Life">
        <button className="button" onClick={() => save(() => done(item ? 'Changed' : 'Added to Life'))}>
          Save
        </button>
      </PageBar>
      <h1>{item ? 'Edit' : input.type === 'bucket' ? 'Add to Someday' : 'Add a resolution'}</h1>
      <div className="stack">
        {!item && (
          <Choice
            label="Type"
            options={[
              ['bucket', 'Someday'],
              ['resolution', 'Resolution'],
            ]}
            value={input.type}
            onChange={(type) => set({ type })}
          />
        )}
        <label className="field">
          <span>What</span>
          <input
            maxLength={120}
            placeholder={input.type === 'bucket' ? 'Pottery class' : 'Run'}
            value={input.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        </label>
        {input.type === 'resolution' && <TargetFields value={target} onChange={(next) => set({ target: next })} />}
        {counted && (
          <div className="counter glass" role="group" aria-label={`Done ${PERIOD_NAMES[target.period]}`}>
            <span>
              Done {PERIOD_NAMES[target.period]}
              {past.length > 0 && <span className="muted small">Weeks before: {past.join(', ')}</span>}
            </span>
            <button className="icon-button" aria-label="One less" disabled={count === 0} onClick={() => setCount(count - 1)}>
              <MinusIcon />
            </button>
            <output>{count}</output>
            <button className="icon-button" aria-label="One more" onClick={() => setCount(count + 1)}>
              <PlusIcon />
            </button>
          </div>
        )}
        <label className="field">
          <span>Minutes it takes (optional)</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={720}
            placeholder={String(DEFAULT_ESTIMATE)}
            value={input.estimateMinutes ?? ''}
            onChange={(event) => set({ estimateMinutes: event.target.value ? Number(event.target.value) : null })}
          />
        </label>
      </div>
      {item && !item.doneOn && (
        <button className="button quiet" onClick={() => save(() => nav.swap({ name: 'new-event', item: { ...item, title: input.title.trim() } }))}>
          Pick a time
        </button>
      )}
      {item?.type === 'bucket' && (
        <button
          className="button quiet"
          onClick={() => save(() => setDone(item))}
        >
          {item.doneOn ? 'Not done after all' : 'I did it'}
        </button>
      )}
      {item && (
        <button className="button danger" onClick={confirm.open}>
          Delete
        </button>
      )}
      <Confirm
        control={confirm}
        title={`Delete “${item?.title}”?`}
        action="Delete"
        onConfirm={() =>
          run(async () => {
            await life.remove(item!.id);
            done('Deleted');
          }, 'This could not be deleted. Please try again.')
        }
      >
        Its progress is deleted too. Events you planned for it stay in your week.
      </Confirm>
    </main>
  );
}
