import { useState } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { MOST_MEASURES, type Measure, type NewMeasure } from '../core/ratings.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Choice } from '../ui/EventFields.tsx';
import { color } from '../ui/Shape.tsx';
import { PageBar } from '../ui/PageBar.tsx';

/** What is rated, and what is not anymore. */
export function MeasuresPage() {
  const { ratings } = useApp();
  const nav = useNav();
  const { run } = useAction();
  const [all, reload] = useLoad(() => ratings.measures({ hidden: true }), [nav.changes]);
  const shown = all?.filter((one) => !one.hidden) ?? [];
  const hidden = all?.filter((one) => one.hidden) ?? [];
  const full = shown.length >= MOST_MEASURES;

  async function bringBack({ id, name }: Measure) {
    await ratings.bringBack(id);
    nav.say(`Brought back “${name}”`, () => ratings.hide(id));
    await reload();
  }

  return (
    <main className="screen plain">
      <PageBar label="Check-in" />
      <h1>What you rate</h1>
      {shown.length > 0 && <ul className="glass measures">
        {shown.map((measure) => (
          <li key={measure.id}>
            <button onClick={() => nav.open({ name: 'measure', measureId: measure.id })}>
              <i className="spot" style={{ background: color(measure) }} />
              <span className="serif">{measure.name}</span>
              {measure.low && measure.high && (
                <span className="muted small">
                  {measure.low} to {measure.high.toLowerCase()}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>}
      {all &&
        (full ? (
          <p className="muted small">Six is the most at once. Stop asking for one to make room.</p>
        ) : (
          <button className="button quiet" onClick={() => nav.open({ name: 'measure' })}>
            Add something
          </button>
        ))}
      {hidden.length > 0 && (
        <section className="group" aria-labelledby="hidden-measures">
          <h2 id="hidden-measures">Not asked anymore</h2>
          <ul className="glass measures">
            {hidden.map((measure) => (
              <li key={measure.id}>
                <button onClick={() => nav.open({ name: 'measure', measureId: measure.id })}>
                  <span className="serif">{measure.name}</span>
                </button>
                {!full && (
                  <button className="soft-link" aria-label={`Bring back ${measure.name}`} onClick={() => run(() => bringBack(measure))}>
                    Bring back
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

const EMPTY: NewMeasure = { name: '', low: '', high: '', better: 'high' };

export function MeasurePage({ measureId }: { measureId?: string }) {
  const { ratings } = useApp();
  const [measure] = useLoad(
    async () => (measureId ? ((await ratings.measures({ hidden: true })).find(({ id }) => id === measureId) ?? null) : null),
    [measureId],
  );
  return measure === undefined ? null : <MeasureForm measure={measure} />;
}

function MeasureForm({ measure }: { measure: Measure | null }) {
  const { ratings } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [input, setInput] = useState<NewMeasure>(measure ?? EMPTY);
  const set = (change: Partial<NewMeasure>) => setInput({ ...input, ...change });
  const done = (message: string, undo?: () => Promise<void>) => {
    nav.back();
    nav.say(message, undo);
  };

  function save() {
    if (!input.name.trim()) return nav.say('Give it a name first.');
    void run(async () => {
      if (measure) await ratings.change(measure.id, input);
      else await ratings.add(input);
      done(measure ? 'Changed' : 'Added');
      if (needsSupport([input.name, input.low, input.high].join('. '))) nav.open({ name: 'support' });
    });
  }

  return (
    <main className="screen plain">
      <PageBar label="What you rate">
        <button className="button" onClick={save}>
          Save
        </button>
      </PageBar>
      <h1>{measure ? 'Edit' : 'Add something'}</h1>
      <div className="stack">
        <label className="field">
          <span>Name</span>
          <input maxLength={22} placeholder="Time outside" value={input.name} onChange={(event) => set({ name: event.target.value })} />
        </label>
        <div className="pair">
          <label className="field">
            <span>What 0 means</span>
            <input maxLength={20} placeholder="None" value={input.low} onChange={(event) => set({ low: event.target.value })} />
          </label>
          <label className="field">
            <span>What 10 means</span>
            <input maxLength={20} placeholder="All day" value={input.high} onChange={(event) => set({ high: event.target.value })} />
          </label>
        </div>
        <div>
          <p className="field-name" aria-hidden="true">
            Which end feels better
          </p>
          <Choice
            label="Which end feels better"
            options={[
              ['low', 'Near 0'],
              ['high', 'Near 10'],
            ]}
            value={input.better}
            onChange={(better) => set({ better })}
          />
        </div>
      </div>
      {measure && !measure.hidden && (
        <button
          className="button quiet"
          onClick={() =>
            run(async () => {
              await ratings.hide(measure.id);
              done(`Stopped asking about “${measure.name}”`, () => ratings.bringBack(measure.id));
            })
          }
        >
          Stop asking, keep its history
        </button>
      )}
      {measure && (
        <button className="button danger" onClick={confirm.open}>
          Remove
        </button>
      )}
      <Confirm
        control={confirm}
        title={`Remove “${measure?.name}”?`}
        action="Remove for good"
        onConfirm={() =>
          run(async () => {
            await ratings.remove(measure!.id);
            done('Removed');
          }, 'This could not be removed. Please try again.')
        }
      >
        Every number you gave it is deleted too. This cannot be undone.
      </Confirm>
    </main>
  );
}
