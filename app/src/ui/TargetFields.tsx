import type { Period, Target } from '../core/life.ts';
import { Choice } from './EventFields.tsx';
import { MinusIcon, PlusIcon } from './icons.tsx';

/** How often a resolution is meant to happen. */
export function TargetFields({ value, onChange }: { value: Target; onChange: (next: Target) => void }) {
  const set = (count: number) => onChange({ ...value, count });
  return (
    <div className="target" data-tone="life">
      <div className="target-count">
        <button type="button" className="icon-button" aria-label="Fewer" disabled={value.count <= 1} onClick={() => set(value.count - 1)}>
          <MinusIcon />
        </button>
        <label>
          <input
            type="number"
            inputMode="numeric"
            aria-label="How many times"
            min={1}
            max={1000}
            value={value.count || ''}
            onChange={(event) => set(Number(event.target.value))}
          />
          <span aria-hidden="true">{value.count === 1 ? 'time' : 'times'} every</span>
        </label>
        <button type="button" className="icon-button" aria-label="More" disabled={value.count >= 1000} onClick={() => set(value.count + 1)}>
          <PlusIcon />
        </button>
      </div>
      <Choice
        className="sliding"
        label="Every"
        options={[['week', 'Week'], ['month', 'Month'], ['year', 'Year']]}
        value={value.period}
        onChange={(period) => onChange({ ...value, period: period as Period })}
      />
    </div>
  );
}
