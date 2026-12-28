import type { Period, Target } from '../core/life.ts';
import { MinusIcon, PlusIcon } from './icons.tsx';
import { PickOne } from './Rows.tsx';

/** How often a resolution is meant to happen. */
export function TargetFields({ value, onChange }: { value: Target; onChange: (next: Target) => void }) {
  const set = (count: number) => onChange({ ...value, count });
  return (
    <div className="rows glass">
      <div className="row">
        <span aria-hidden="true">How many times</span>
        <span className="stepper">
          <button className="icon-button" aria-label="Fewer" disabled={value.count <= 1} onClick={() => set(value.count - 1)}>
            <MinusIcon />
          </button>
          <input
            type="number"
            inputMode="numeric"
            aria-label="How many times"
            min={1}
            max={1000}
            value={value.count || ''}
            onChange={(event) => set(Number(event.target.value))}
          />
          <button className="icon-button" aria-label="More" disabled={value.count >= 1000} onClick={() => set(value.count + 1)}>
            <PlusIcon />
          </button>
        </span>
      </div>
      <div className="row">
        <span aria-hidden="true">Every</span>
        <PickOne
          label="Every"
          options={[['week', 'Week'], ['month', 'Month'], ['year', 'Year']]}
          value={value.period}
          onChange={(period) => onChange({ ...value, period: period as Period })}
        />
      </div>
    </div>
  );
}
