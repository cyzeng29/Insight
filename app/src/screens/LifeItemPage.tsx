import { useState } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { lifeProblem, type LifeInput, type LifeItem, type Period } from '../core/life.ts';
import { DEFAULT_ESTIMATE } from '../core/suggest.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Choice } from '../ui/EventFields.tsx';
import { TargetFields } from '../ui/TargetFields.tsx';
import { BackIcon } from '../ui/icons.tsx';

export const LIFE_PROBLEMS = {
  title: 'Say what it is first.',
  estimate: 'The time it takes should be between 1 minute and 12 hours.',
  target: 'The goal should be a whole number from 1 to 1000.',
};
const EMPTY: LifeInput = { type: 'bucket', title: '', estimateMinutes: null, target: null };

export function LifeItemPage({ itemId }: { itemId?: string }) {
  const { life } = useApp();
  const [item] = useLoad(async () => (itemId ? await life.get(itemId) : null), [itemId]);
  return item === undefined ? null : <LifeForm item={item} />;
}

function LifeForm({ item }: { item: LifeItem | null }) {
  const { life } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [input, setInput] = useState<LifeInput>(item ?? EMPTY);
  const set = (change: Partial<LifeInput>) => setInput({ ...input, ...change });
  const target = input.target ?? { count: 2, period: 'week' as Period };

  /** Saves what is in the fields, and then goes on. */
  function save(then: () => void | Promise<void>) {
    const next = { ...input, target: input.type === 'resolution' ? target : null };
    const problem = lifeProblem(next);
    if (problem) return nav.say(LIFE_PROBLEMS[problem]);
    void run(async () => {
      if (item) await life.change(item.id, next);
      else await life.add(next);
      await then();
    });
  }
  const done = (message: string) => {
    nav.back();
    nav.say(message);
  };

  return (
    <main className="screen plain">
      <header className="bar">
        <button className="icon-button" aria-label="Back" onClick={nav.back}>
          <BackIcon />
        </button>
        <button className="button" onClick={() => save(() => done(item ? 'Changed' : 'Added to Life'))}>
          Save
        </button>
      </header>
      <h1>{item ? 'Change' : 'Something for life'}</h1>
      <div className="stack">
        {!item && (
          <Choice
            label="Type"
            options={[
              ['bucket', 'Do it once'],
              ['resolution', 'Keep doing it'],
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
          Pick a time for it
        </button>
      )}
      {item?.type === 'bucket' && (
        <button
          className="button quiet"
          onClick={() =>
            save(async () => {
              await life.setDone(item.id, !item.doneOn);
              done(item.doneOn ? 'Back on the list' : 'Done. Well lived.');
            })
          }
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
