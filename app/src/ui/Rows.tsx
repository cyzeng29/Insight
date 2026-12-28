import type { ChangeEvent, MouseEvent, ReactNode } from 'react';
import { formatDate } from '../core/dates.ts';
import { minutesOf } from '../core/schedule.ts';
import { formatTime } from '../core/words.ts';

interface GroupProps {
  title?: string;
  /** To name something inside after the title. */
  titleId?: string;
  /** What to know about it, below. */
  note?: ReactNode;
  children: ReactNode;
}

/** Rows on one sheet of glass, with a small title above. */
export function Group({ title, titleId, note, children }: GroupProps) {
  return (
    <section className="rows-group">
      {title && <h2 id={titleId}>{title}</h2>}
      <div className="rows glass">{children}</div>
      {note && <p className="muted small">{note}</p>}
    </section>
  );
}

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}

export function SwitchRow({ label, checked, onChange }: SwitchProps) {
  return (
    <label className="row">
      <span>{label}</span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

interface TitleProps {
  label: string;
  placeholder: string;
  maxLength?: number;
  value: string;
  onChange: (next: string) => void;
}

/** The name of something, large, as it will be read. */
export function TitleField({ label, placeholder, maxLength = 120, value, onChange }: TitleProps) {
  return (
    <input className="title-field" aria-label={label} placeholder={placeholder} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
  );
}

interface PickerProps {
  type: 'date' | 'time';
  label: string;
  value: string | null;
  /** What stands there before something is picked. */
  empty: string;
  onChange: (next: string | null) => void;
}

/** A day or a time as a small button in plain words. The browser's own field lies over it, and opens the picker. */
export function Picker({ type, label, value, empty, onChange }: PickerProps) {
  const words = !value ? empty : type === 'time' ? formatTime(minutesOf(value)) : formatDate(value, { weekday: 'short', month: 'short', day: 'numeric' });
  function open({ currentTarget }: MouseEvent<HTMLInputElement>) {
    // An iPhone opens it anyway. With a mouse, only a small icon would.
    if (!matchMedia('(pointer: fine)').matches) return;
    try {
      currentTarget.showPicker();
    } catch {
      // Not allowed inside another page. It can still be typed.
    }
  }
  return (
    <span className="value-pill" data-empty={!value || undefined}>
      <span aria-hidden="true">{words}</span>
      <input type={type} aria-label={label} value={value ?? ''} onClick={open} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value || null)} />
    </span>
  );
}

interface SelectProps {
  label: string;
  value: string;
  options: [value: string, name: string][];
  onChange: (next: string) => void;
}

/** One of a few, as a small button that opens the iPhone's own menu. */
export function PickOne({ label, value, options, onChange }: SelectProps) {
  return (
    <span className="value-pill pick-one">
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([one, name]) => (
          <option key={one} value={one}>
            {name}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3.5 4.75L6 2.25l2.5 2.5M3.5 7.25L6 9.75l2.5-2.5" />
      </svg>
    </span>
  );
}
