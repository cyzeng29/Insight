import { useId } from 'react';
import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
import { formatDate } from '../core/dates.ts';
import { firstDate } from '../core/events.ts';
import { dayName } from '../core/words.ts';
import type { Kind } from '../core/schedule.ts';
import type { Draft } from '../core/plan.ts';
import { Picker, SwitchRow, TitleField } from './Rows.tsx';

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
  const day = value.repeatDays.length > 0 && repeat ? 'Starting' : 'Day';

  return (
    <div className="stack">
      <div className="rows glass">
        <TitleField label="What" placeholder="What is it?" value={value.title} onChange={(title) => set({ title })} />
        <KindPicker value={value.kind} onChange={(kind) => set({ kind })} />
      </div>
      <div className="rows glass">
        <div className="row">
          <span aria-hidden="true">{day}</span>
          <Picker type="date" label={day} empty="Pick a day" value={value.date} onChange={(date) => set({ date })} />
        </div>
        <SwitchRow label="All day" checked={value.allDay} onChange={(allDay) => set({ allDay })} />
        {!value.allDay && (
          <div className="row">
            <span aria-hidden="true">Time</span>
            <span className="from-to">
              <Picker type="time" label="From" empty="Start" value={value.startTime} onChange={(startTime) => set({ startTime })} />
              <span aria-hidden="true">to</span>
              <Picker type="time" label="To (optional)" empty="End" value={value.endTime} onChange={(endTime) => set({ endTime })} />
            </span>
          </div>
        )}
      </div>
      {repeat && (
        <div className="rows glass">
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
          {value.repeatDays.length > 0 && (
            <div className="row">
              <span aria-hidden="true">Until</span>
              <Picker type="date" label="Until (optional)" empty="No end" value={value.repeatUntil} onChange={(repeatUntil) => set({ repeatUntil })} />
            </div>
          )}
        </div>
      )}
      {first && first !== value.date && (
        <p className="muted small">The first one is {formatDate(first, { weekday: 'long', month: 'short', day: 'numeric' })}.</p>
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
