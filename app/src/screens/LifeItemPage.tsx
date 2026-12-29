import { useState } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { lifeProblem, type LifeInput, type LifeItem, type Period } from '../core/life.ts';
import { DEFAULT_ESTIMATE } from '../core/suggest.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Choice } from '../ui/EventFields.tsx';
import { BackIcon } from '../ui/icons.tsx';

const PROBLEMS = {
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
  const [input, setInput] = useState<LifeInput>(item ?? EMPTY);
  const set = (change: Partial<LifeInput>) => setInput({ ...input, ...change });
  const target = input.target ?? { count: 2, period: 'week' as Period };

  async function save() {
    const next = { ...input, target: input.type === 'resolution' ? target : null };
    const problem = lifeProblem(next);
    if (problem) return nav.say(PROBLEMS[problem]);
    if (item) await life.change(item.id, next);
    else await life.add(next);
    nav.back();
    nav.say(item ? 'Changed' : 'Added to Life');
  }

  return (
    <main className="screen plain">
      <header className="bar">
        <button className="icon-button" aria-label="Back" onClick={nav.back}>
          <BackIcon />
        </button>
        <button className="button" onClick={save}>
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
        {input.type === 'resolution' && (
          <div className="pair">
            <label className="field">
              <span>How many times</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                value={target.count || ''}
                onChange={(event) => set({ target: { ...target, count: Number(event.target.value) } })}
              />
            </label>
            <label className="field">
              <span>Every</span>
              <select value={target.period} onChange={(event) => set({ target: { ...target, period: event.target.value as Period } })}>
                <option value="week">week</option>
                <option value="month">month</option>
                <option value="year">year</option>
              </select>
            </label>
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
        <button className="button quiet" onClick={() => nav.swap({ name: 'new-event', item })}>
          Pick a time for it
        </button>
      )}
      {item?.type === 'bucket' && (
        <button
          className="button quiet"
          onClick={async () => {
            await life.setDone(item.id, !item.doneOn);
            nav.back();
            nav.say(item.doneOn ? 'Back on the list' : 'Done. Well lived.');
          }}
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
        onConfirm={async () => {
          await life.remove(item!.id);
          nav.back();
          nav.say('Deleted');
        }}
      >
        Its progress is deleted too. Events you planned for it stay in your week.
      </Confirm>
    </main>
  );
}
