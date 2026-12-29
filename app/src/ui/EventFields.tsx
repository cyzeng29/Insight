import { useId, useRef, useState, type CSSProperties } from 'react';
import { WEEKDAYS, type Weekday } from '../../../shared/contracts.ts';
import { useApp, useLoad } from '../app.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { firstDate, isTime } from '../core/events.ts';
import type { Draft } from '../core/plan.ts';
import { dayPlan, minutesOf, overlapping, weekdayOf, type Kind, type Occurrence } from '../core/schedule.ts';
import { repeatWords, startAt, whenLine } from '../core/when.ts';
import { dayName, shortTime } from '../core/words.ts';
import { DAYS, DayStrip } from './DayStrip.tsx';
import { Picker, TitleField } from './Rows.tsx';
import { TimeSlice } from './TimeSlice.tsx';

type Input = Draft['input'];

interface Props {
  value: Input;
  onChange: (next: Input) => void;
  /** Hidden when only one date of a repeat is being changed. */
  repeat?: boolean;
  /** Its name is above already. */
  nameless?: boolean;
  /** A tap on "Every Monday" led here, so the days and the end of the repeat are open at once. */
  repeatOpen?: boolean;
  /** What is being changed. It is not in its own way. */
  itself?: (one: Occurrence) => boolean;
  /** A new one starts with its name, where that does not open a keyboard on the screen. */
  fresh?: boolean;
}

/** An event: its name, its day on a strip, its time as a piece of that day. For writing one by hand and for correcting the AI. */
export function EventFields({ value, onChange, repeat = true, nameless, repeatOpen, itself, fresh }: Props) {
  const { agenda, clock } = useApp();
  const now = clock();
  const today = localDate(now);
  const set = (change: Partial<Input>) => onChange({ ...value, ...change });
  const repeatDays = repeat ? value.repeatDays : [];
  const date = value.date ? firstDate({ date: value.date, repeatDays }) : null;

  // The strip stays where it is, unless the day is not on it.
  const start = useRef(today);
  if (date && (date < start.current || date >= addDays(start.current, DAYS))) start.current = date >= today && date < addDays(today, DAYS) ? today : addDays(date, -3);
  const from = start.current;
  const [all] = useLoad(() => agenda.between(from, addDays(from, DAYS - 1)), [from]);
  const planned = (all ?? []).filter((one) => !itself?.(one));
  const blocks = date ? dayPlan(planned, date).blocks : [];
  const complete = date && !value.allDay && value.startTime && isTime(value.startTime);
  const clashes = complete ? overlapping({ ...value, repeatDays, date, id: '', skips: [] }, planned) : [];
  const names = [...new Set(clashes.map((one) => one.title))];

  /** A repeat on one weekday moves to the weekday that is tapped. */
  function pickDay(next: string) {
    const moves = repeatDays.length === 1 && !repeatDays.includes(weekdayOf(next));
    set({ date: next, ...(moves && { repeatDays: [weekdayOf(next)] }) });
  }
  /** A start behind the end takes the end along. Otherwise it would last until the next day. */
  function pickStart(startTime: string | null) {
    const passes = startTime && value.startTime && value.endTime && value.startTime < value.endTime && startTime >= value.endTime;
    if (passes) onChange(startAt(value, startTime));
    else set({ startTime });
  }
  const label = repeatDays.length > 0 ? 'Starting' : 'Day';

  return (
    <div className="event-form" data-tone={value.kind}>
      {!nameless && (
        <div className="form-head">
          <TitleField label="What" placeholder="What is it?" autoFocus={fresh && matchMedia('(pointer: fine)').matches} value={value.title} onChange={(title) => set({ title })} />
          <p className="form-line">{whenLine({ ...value, repeatDays }, today)}</p>
        </div>
      )}
      <Choice<Kind>
        className="sliding"
        label="Kind"
        options={[
          ['work', 'Work'],
          ['life', 'Life'],
        ]}
        value={value.kind}
        onChange={(kind) => set({ kind })}
      />
      <div className="form-sheet glass lead">
        <div className="form-row">
          <Picker
            type="date"
            label={label}
            empty="Pick a day"
            words={date ? formatDate(date, { month: 'long', ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }) : undefined}
            value={value.date}
            onChange={(next) => set({ date: next })}
          />
          <label className="form-all">
            <span>All day</span>
            <input type="checkbox" role="switch" className="switch" checked={value.allDay} onChange={(event) => set({ allDay: event.target.checked })} />
          </label>
        </div>
        <DayStrip value={date} from={from} today={today} planned={planned} repeatDays={repeatDays} until={value.repeatUntil} onChange={pickDay} />
        <TimeSlice
          startTime={value.startTime}
          endTime={value.endTime}
          allDay={value.allDay}
          blocks={blocks}
          clashes={clashes.map((one) => one.eventId)}
          now={date === today ? now.getHours() * 60 + now.getMinutes() : null}
          onChange={set}
        />
        {!value.allDay && (
          <div className="form-row">
            <span className="form-times">
              <Picker type="time" label="From" empty="Start" value={value.startTime} onChange={pickStart} />
              <span aria-hidden="true">to</span>
              <Picker type="time" label="To (optional)" empty="End" after={value.startTime} value={value.endTime} onChange={(endTime) => set({ endTime })} />
            </span>
          </div>
        )}
        {!value.allDay && (
          <p className="form-clash small" role="status" data-clash={names.length > 0 || undefined}>
            {names.length > 0 ? `At the same time as ${names.slice(0, 2).join(' and ')}${names.length > 2 ? `, and ${names.length - 2} more` : ''}` : after(value, blocks)}
          </p>
        )}
      </div>
      {repeat && <Repeat value={value} onChange={set} opened={repeatOpen} />}
    </div>
  );
}

/** What comes next on that day. */
function after({ startTime, endTime }: Input, blocks: Occurrence[]): string {
  if (!startTime) return 'No time yet';
  const next = blocks.find((one) => one.start >= minutesOf(endTime ?? startTime) && one.start >= minutesOf(startTime));
  return next ? `Then ${next.title} at ${shortTime(next.start)}` : 'Nothing planned after it';
}

/** One line, until it is needed. */
function Repeat({ value, onChange, opened = false }: { value: Input; onChange: (change: Partial<Input>) => void; opened?: boolean }) {
  const [open, setOpen] = useState(opened);
  const id = useId();
  const toggle = (day: Weekday) => onChange({ repeatDays: WEEKDAYS.filter((one) => (one === day) !== value.repeatDays.includes(one)) });
  return (
    <div className="form-sheet form-more glass">
      <button type="button" className="form-row" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>Repeat</span>
        <span className="muted">{value.repeatDays.length > 0 ? repeatWords(value.repeatDays) : 'Never'}</span>
        <ChevronIcon />
      </button>
      <div id={id} hidden={!open}>
        <fieldset className="plain-set">
          <legend className="hidden">Repeat every week on</legend>
          <div className="days">
            {WEEKDAYS.map((day) => (
              <label key={day}>
                <input type="checkbox" checked={value.repeatDays.includes(day)} onChange={() => toggle(day)} aria-label={dayName(day)} />
                <span aria-hidden="true">{dayName(day)[0]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {value.repeatDays.length > 0 && (
          <div className="form-row">
            <span aria-hidden="true">Until</span>
            <Picker type="date" label="Until (optional)" empty="No end" value={value.repeatUntil} onChange={(repeatUntil) => onChange({ repeatUntil })} />
          </div>
        )}
      </div>
    </div>
  );
}

const ChevronIcon = () => (
  <svg className="chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 4.5L6 8l3.5-3.5" />
  </svg>
);

interface ChoiceProps<T extends string> {
  label: string;
  options: [value: T, name: string][];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** A row of options of which one is chosen. */
export function Choice<T extends string>({ label, options, value, onChange, className = '' }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className={`choice ${className}`} style={{ '--n': options.length, '--at': options.findIndex(([one]) => one === value) } as CSSProperties}>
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
