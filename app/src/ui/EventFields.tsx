import { useId } from 'react';
import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
import { formatDate } from '../core/dates.ts';
import { firstDate } from '../core/events.ts';
import { dayName } from '../core/words.ts';
import type { Kind } from '../core/schedule.ts';
import type { Draft } from '../core/plan.ts';

type Input = Draft['input'];

interface Props {
  value: Input;
  onChange: (next: Input) => void;
  /** Hidden when only one date of a repeat is being changed. */
  repeat?: boolean;
}

/** The fields of an event, for writing one by hand and for correcting the AI. */
export function EventFields({ value, onChange, repeat = true }: Props) {
  const set = (change: Partial<Input>) => onChange({ ...value, ...change });
  const toggleDay = (day: Weekday) =>
    set({ repeatDays: WEEKDAYS.filter((one) => (one === day) !== value.repeatDays.includes(one)) });

  const first = repeat && value.date ? firstDate({ date: value.date, repeatDays: value.repeatDays }) : value.date;

  return (
    <div className="stack">
      <label className="field">
        <span>What</span>
        <input maxLength={120} value={value.title} onChange={(event) => set({ title: event.target.value })} />
      </label>
      <KindPicker value={value.kind} onChange={(kind) => set({ kind })} />
      <label className="field">
        <span>{value.repeatDays.length > 0 && repeat ? 'Starting' : 'Day'}</span>
        <input type="date" value={value.date ?? ''} onChange={(event) => set({ date: event.target.value || null })} />
      </label>
      <label className="row">
        <span>All day</span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={value.allDay}
          onChange={(event) => set({ allDay: event.target.checked })}
        />
      </label>
      {!value.allDay && (
        <div className="pair">
          <label className="field">
            <span>From</span>
            <input type="time" value={value.startTime ?? ''} onChange={(event) => set({ startTime: event.target.value || null })} />
          </label>
          <label className="field">
            <span>To (optional)</span>
            <input type="time" value={value.endTime ?? ''} onChange={(event) => set({ endTime: event.target.value || null })} />
          </label>
        </div>
      )}
      {repeat && (
        <fieldset className="plain-set">
          <legend>Repeat every week on</legend>
          <div className="days">
            {WEEKDAYS.map((day) => (
              <label key={day}>
                <input type="checkbox" checked={value.repeatDays.includes(day)} onChange={() => toggleDay(day)} aria-label={dayName(day)} />
                <span aria-hidden="true">{dayName(day)[0]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {first && first !== value.date && (
        <p className="muted small">The first one is {formatDate(first, { weekday: 'long', month: 'short', day: 'numeric' })}.</p>
      )}
      {repeat && value.repeatDays.length > 0 && (
        <label className="field">
          <span>Until (optional)</span>
          <input type="date" value={value.repeatUntil ?? ''} onChange={(event) => set({ repeatUntil: event.target.value || null })} />
        </label>
      )}
    </div>
  );
}

export function KindPicker({ value, onChange }: { value: Kind; onChange: (kind: Kind) => void }) {
  return (
    <Choice
      label="Kind"
      options={[
        ['work', 'Work'],
        ['life', 'Life'],
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  options: [value: T, name: string][];
  value: T;
  onChange: (value: T) => void;
}

/** A row of options of which one is chosen. */
export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className="hidden">{label}</legend>
      {options.map(([option, text]) => (
        <label key={option}>
          <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
          <span>{text}</span>
        </label>
      ))}
    </fieldset>
  );
}
