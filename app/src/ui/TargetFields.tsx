import type { Period, Target } from '../core/life.ts';

/** How often a resolution is meant to happen. */
export function TargetFields({ value, onChange }: { value: Target; onChange: (next: Target) => void }) {
  return (
    <div className="pair">
      <label className="field">
        <span>How many times</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={1000}
          value={value.count || ''}
          onChange={(event) => onChange({ ...value, count: Number(event.target.value) })}
        />
      </label>
      <label className="field">
        <span>Every</span>
        <select value={value.period} onChange={(event) => onChange({ ...value, period: event.target.value as Period })}>
          <option value="week">week</option>
          <option value="month">month</option>
          <option value="year">year</option>
        </select>
      </label>
    </div>
  );
}
