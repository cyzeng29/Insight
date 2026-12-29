import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useAction, useApp, useLoad, useNav, useSetting } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { firstDate, problemWith } from '../core/events.ts';
import { goalName, lifeProblem } from '../core/life.ts';
import { place as placeDrafts } from '../core/place.ts';
import { assume, checkPlan, markWords, openQuestions, timeIdeas, type Assumed, type Draft } from '../core/plan.ts';
import { minutesOf, occurrences, overlapping, type Occurrence } from '../core/schedule.ts';
import { shortTime } from '../core/words.ts';
import { ApiError, type ApiErrorCode } from '../platform/api.ts';
import { EventFields } from '../ui/EventFields.tsx';
import { CloseIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { Picker } from '../ui/Rows.tsx';
import { TalkBar, useTalk, useVoice } from '../ui/Talk.tsx';
import { TargetFields } from '../ui/TargetFields.tsx';
import { PROBLEMS } from './EventPage.tsx';
import { LIFE_PROBLEMS } from './LifeItemPage.tsx';

const DRAFT = 'plan';
const MOST = 1000;

const AI_PROBLEMS: Partial<Record<ApiErrorCode, string>> = {
  offline: 'There is no connection right now. You can add it by hand.',
  daily_limit: "Today’s AI requests are used up. You can add it by hand.",
  busy: 'Many people are asking right now. Try again in a minute.',
};

/** Say what is coming up, then check what was understood. */
export function PlanPage() {
  const { api, clock, journal } = useApp();
  const nav = useNav();
  const [allowed] = useSetting('aiConsent');
  const [saved] = useLoad(() => journal.draft(DRAFT));
  const [typed, setTyped] = useState<string>();
  const [drafts, setDrafts] = useState<Draft[]>();
  const { run, busy } = useAction();
  const { on } = useVoice();
  const text = typed ?? saved ?? '';

  async function read() {
    if (needsSupport(text)) return nav.open({ name: 'support' });
    try {
      const now = clock();
      const today = localDate(now);
      const { items } = await api.plan({ text, today, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (items.length > 0) setDrafts(assume(checkPlan(items, text, today), today, now.getHours() * 60 + now.getMinutes()));
      else if (/\b(?:move|cancel|reschedule|delete)\b/i.test(text)) nav.say('To change a plan, open it in Week.');
      else nav.say('I found no plans in that. Try naming a day or a time.');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      nav.say(AI_PROBLEMS[error.code] ?? 'That did not work. Try again, or add it by hand.');
    }
  }

  const byHand = () => nav.swap({ name: 'new-event' });
  if (drafts) return <Heard text={text} drafts={drafts} onChange={setDrafts} />;
  if (saved === undefined || allowed === undefined) return null;
  return (
    <main className="screen plain talk-page">
      <PageBar label="Plan" close live={on === 'listening'} />
      {allowed ? (
        <>
          <h1 className="hidden">Plan</h1>
          <Say text={text} busy={busy} onText={setTyped} onRead={() => run(read, 'That did not work. Try again, or add it by hand.')} />
          <button className="soft-link center" onClick={byHand}>
            Add by hand
          </button>
        </>
      ) : (
        <>
          <h1>Plan</h1>
          <p className="muted">Planning from a sentence needs AI, which is off. You can add things by hand.</p>
          <button className="button" onClick={byHand}>
            Add by hand
          </button>
          <button className="button quiet" onClick={() => nav.open({ name: 'settings' })}>
            Open Settings
          </button>
        </>
      )}
    </main>
  );
}

interface SayProps {
  text: string;
  busy: boolean;
  onText: (text: string) => void;
  onRead: () => void;
}

/** The field for the plans, and the microphone. What was said is read as soon as it is over. */
function Say({ text, busy, onText, onRead }: SayProps) {
  const { journal } = useApp();
  const nav = useNav();
  const keep = (next: string) => void journal.saveDraft(DRAFT, next);
  const talk = useTalk({ text, onText, onKeep: keep, gap: '\n', most: MOST, onFull: () => nav.say('That is as much as fits. Read these plans first.') });
  function read() {
    // Words added now would not be part of what is being read.
    talk.close();
    keep(text);
    onRead();
  }
  const { on, problem } = useVoice();
  const live = on !== 'idle';
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (live) return void (before.current ??= text);
    const said = before.current !== null && text !== before.current && text.trim() !== '';
    before.current = null;
    // Not while it is typed in, or when the microphone gave up in the middle.
    if (said && !problem && !busy && !document.hidden && document.activeElement !== talk.field.ref.current) read();
  }, [live]);
  return (
    <>
      <textarea
        className="say"
        aria-label="Your plans"
        maxLength={MOST}
        placeholder="CS midterm Thursday at 2, standup every weekday at 9, and I want to start running again."
        readOnly={busy}
        value={text}
        {...talk.field}
      />
      {!busy && <TalkBar undo={talk.undo} />}
      <button className="button say-read" data-live={live || undefined} disabled={!text.trim() || busy} onClick={read}>
        {busy ? 'Reading…' : 'Read my plans'}
      </button>
    </>
  );
}

interface HeardProps {
  text: string;
  drafts: Draft[];
  onChange: Dispatch<SetStateAction<Draft[] | undefined>>;
}

function Heard({ text, drafts, onChange }: HeardProps) {
  const { agenda, clock, db, events: saved, journal } = useApp();
  const nav = useNav();
  const today = localDate(clock());
  const [planned = []] = useLoad(() => agenda.between(today, addDays(today, 120)));
  const { run } = useAction();
  const many = drafts.length > 1;
  const dayless = drafts.filter((draft) => openQuestions(draft).includes('date'));
  const events = drafts.filter((draft) => draft.placed).map(({ input }) => ({ ...input, date: input.date ?? '' }));

  /** One answer is enough for all plans without a day. */
  function answer(date: string) {
    const now = clock();
    const minutes = now.getHours() * 60 + now.getMinutes();
    onChange((all) => all?.map((one) => (dayless.some(({ key }) => key === one.key) ? assume([{ ...one, input: { ...one.input, date } }], today, minutes)[0]! : one)));
  }

  function confirm() {
    const problem = events.map(problemWith).find(Boolean);
    if (problem) return nav.say(PROBLEMS[problem]);
    const goalProblem = drafts.map(problemWithGoal).find(Boolean);
    if (goalProblem) return nav.say(LIFE_PROBLEMS[goalProblem]);
    void run(place);
  }

  async function place() {
    const before = new Set((await saved.list()).map((event) => event.id));
    const takeOut = await placeDrafts(db, clock, drafts);
    const added = (await saved.list()).map((event) => event.id).filter((id) => !before.has(id));
    await journal.removeDraft(DRAFT);
    const undo = async () => {
      await takeOut();
      // The sentence comes back too, unless a new one was started.
      if (!(await journal.draft(DRAFT))) await journal.saveDraft(DRAFT, text);
    };
    // Whoever planned something for today from Today sees it land on the clock. Anything else is easier to see in Week.
    const first = events.map(firstDate).sort()[0];
    if (nav.from() === 'today' && first === today) nav.tab('today', undefined, added);
    else if (first) nav.tab('week', first, added);
    else nav.tab('life');
    nav.say(drafts.length === 1 ? 'Added' : `${drafts.length} added`, undo);
  }

  /** A plan that was understood wrongly goes with one tap, and comes back with one. */
  function remove(draft: Draft, at: number) {
    onChange((now) => {
      const rest = now?.filter((one) => one.key !== draft.key);
      return rest?.length ? rest : undefined;
    });
    nav.say('Removed', async () => onChange((now = []) => [...now.slice(0, at), draft, ...now.slice(at)]));
  }

  return (
    <main className="screen plain talk-page">
      <PageBar label="Plan" close onBack={() => onChange(undefined)} />
      <h1 className="hidden">Your plans</h1>
      <div className="stack fits heard-list">
        {drafts.map((draft, at) => (
          <Card
            key={draft.key}
            draft={draft}
            planned={[...planned, ...datesOf(drafts.filter((one) => one !== draft))]}
            onChange={(change) => onChange((now) => now?.map((one) => (one.key === draft.key ? { ...one, ...change } : one)))}
            onRemove={many ? () => remove(draft, at) : undefined}
          />
        ))}
      </div>
      {dayless.length > 0 && (
        <section className="which-day" aria-label="What day?">
          <h2>{many ? `What day for ${dayless.map(({ input }) => input.title).join(', ')}?` : 'What day?'}</h2>
          <div className="picks">
            <Pick onPick={() => answer(today)}>Today</Pick>
            <Pick onPick={() => answer(addDays(today, 1))}>Tomorrow</Pick>
            <Picker type="date" label="Another day" empty="Another day" value={null} onChange={(date) => date && answer(date)} />
            {dayless.every(({ resolution }) => !resolution) && (
              <Pick onPick={() => onChange((all) => all?.map((one) => (dayless.includes(one) ? { ...one, placed: false, someday: true } : one)))}>Someday</Pick>
            )}
          </div>
        </section>
      )}
      <section className="you-said">
        <p>
          {many
            ? markWords(text.trim(), drafts.map((draft) => ({ ...draft.input, kind: sideOf(draft) }))).map(({ text: words, kind }, i) => (kind ? <u key={i} className={kind}>{words}</u> : words))
            : text.trim()}
        </p>
        <button className="soft-link" onClick={() => onChange(undefined)}>
          Change the words
        </button>
      </section>
      <button className={drafts.every((draft) => sideOf(draft) === 'life') ? 'button place life-button' : 'button place'} disabled={dayless.length > 0} onClick={confirm}>
        {many ? `Add all ${drafts.length}` : 'Add'}
      </button>
    </main>
  );
}

/** When the other plans in the same message happen, as far as that is known. */
const datesOf = (drafts: Draft[]): Occurrence[] =>
  drafts
    .filter((draft) => draft.placed && openQuestions(draft).length === 0)
    .flatMap(({ key, input }) => {
      const event = { ...input, date: input.date!, id: key, skips: [] };
      return occurrences([event], event.date, addDays(event.date, 120));
    });

const problemWithGoal = ({ resolution }: Draft) =>
  resolution &&
  lifeProblem({
    type: 'resolution',
    title: resolution.title,
    estimateMinutes: null,
    target: { count: resolution.targetCount, period: resolution.targetPeriod },
  });

/** What goes to Life has the color of life, whatever its words sound like. */
const sideOf = ({ input, placed }: Draft) => (placed ? input.kind : 'life');

interface CardProps {
  draft: Draft;
  planned: Occurrence[];
  onChange: (change: Partial<Draft>) => void;
  /** Missing when it is the only one. */
  onRemove?: () => void;
}

/** One plan as it will be: its name, its day and its time. A tap on one of them changes it. */
function Card({ draft, planned, onChange, onRemove }: CardProps) {
  const { clock } = useApp();
  const { input, resolution, placed, someday, assumed } = draft;
  const today = localDate(clock());
  const [open, setOpen] = useState<'day' | 'time' | 'all'>();
  const show = (part: 'day' | 'time' | 'all') => setOpen(open === part ? undefined : part);
  /** What the user has chosen is no guess any more. */
  const set = (next: Draft['input'], ...sure: Assumed[]) => onChange({ input: next, assumed: assumed.filter((one) => !sure.includes(one)) });
  const complete = placed && !problemWith({ ...input, date: input.date ?? '' });
  const event = complete ? { ...input, date: firstDate({ ...input, date: input.date! }), id: '', skips: [] } : null;
  const names = event ? [...new Set(overlapping(event, planned).map(({ title }) => title))] : [];
  const repeats = input.repeatDays.length > 0;
  const guess = placed && guessed(draft);

  return (
    <section className={`heard ${sideOf(draft)}`} aria-label={input.title}>
      <div className="heard-top">
        <h2>{input.title}</h2>
        {onRemove && (
          <button className="icon-button heard-remove" aria-label={`Remove ${input.title}`} onClick={onRemove}>
            <CloseIcon />
          </button>
        )}
      </div>
      {placed && input.date && (
        <div className="facts">
          <button aria-expanded={repeats ? open === 'all' : open === 'day'} onClick={() => show(repeats ? 'all' : 'day')}>
            {repeats ? everyDay(input) : dayName(input.date, today)}
          </button>
          <button aria-expanded={open === 'time'} onClick={() => show('time')}>
            {timeName(input)}
          </button>
          <button aria-label={input.kind === 'work' ? 'Work. Change to life' : 'Life. Change to work'} onClick={() => set({ ...input, kind: input.kind === 'work' ? 'life' : 'work' })}>
            <i aria-hidden="true" />
            {input.kind === 'work' ? 'Work' : 'Life'}
          </button>
        </div>
      )}
      {open === 'day' && (
        <div className="picks" role="group" aria-label="Day">
          {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => (
            <Pick key={date} label={dayName(date, today)} on={input.date === date} onPick={() => set({ ...input, date }, 'date')}>
              {date > addDays(today, 1) ? formatDate(date, { weekday: 'short' }) : dayName(date, today)}
            </Pick>
          ))}
          <Picker type="date" label="Another day" empty="Another day" value={input.date! > addDays(today, 6) ? input.date : null} onChange={(date) => date && set({ ...input, date }, 'date')} />
        </div>
      )}
      {open === 'time' && (
        <div className="picks" role="group" aria-label="Time">
          {timeIdeas(input).map((startTime) => (
            <Pick key={startTime} on={input.startTime === startTime} onPick={() => set(startAt(input, startTime), 'startTime')}>
              {shortTime(minutesOf(startTime))}
            </Pick>
          ))}
          <span className="from-to">
            <Picker type="time" label="From" empty="Start" value={input.startTime} onChange={(startTime) => set(startTime ? startAt(input, startTime) : { ...input, startTime, endTime: null, allDay: true }, 'startTime')} />
            <span aria-hidden="true">to</span>
            <Picker type="time" label="To (optional)" empty="End" value={input.endTime} onChange={(endTime) => set({ ...input, endTime }, 'startTime')} />
          </span>
          <Pick on={input.allDay} onPick={() => set({ ...input, allDay: true, startTime: null, endTime: null }, 'startTime')}>
            Any time
          </Pick>
        </div>
      )}
      {event && !input.allDay && (!onRemove || names.length > 0) && <Slice event={event} planned={planned} />}
      {names.length > 0 && <p className="muted small">At the same time as {names.join(', ')}.</p>}
      {guess && <p className="muted small">{guess}</p>}
      {resolution && <p className="muted small">{placed ? 'Also in' : 'In'} Life: {goalName(resolution.title, { count: resolution.targetCount, period: resolution.targetPeriod })}</p>}
      {!placed && !resolution && <p className="muted small">Goes to Someday in Life.</p>}
      {open === 'all' && placed && <EventFields repeatOpen={repeats} value={input} onChange={(next) => set(next, 'date', 'startTime', 'repeatUntil')} />}
      {open === 'all' && !placed && !resolution && (
        <label className="field">
          <span>What</span>
          <input maxLength={120} value={input.title} onChange={(event) => set({ ...input, title: event.target.value })} />
        </label>
      )}
      {open === 'all' && resolution && (
        <fieldset className="plain-set stack">
          <legend className="hidden">The resolution</legend>
          <label className="field">
            <span>Resolution</span>
            <input maxLength={120} value={resolution.title} onChange={(event) => onChange({ resolution: { ...resolution, title: event.target.value } })} />
          </label>
          <TargetFields
            value={{ count: resolution.targetCount, period: resolution.targetPeriod }}
            onChange={({ count, period }) => onChange({ resolution: { ...resolution, targetCount: count, targetPeriod: period } })}
          />
        </fieldset>
      )}
      <div className="heard-more">
        <button className="soft-link" aria-expanded={open === 'all'} onClick={() => show('all')}>
          {open === 'all' ? 'Done' : 'Details'}
        </button>
        {!placed && (
          <button className="soft-link" onClick={() => onChange({ placed: true, someday: false })}>
            {someday ? 'Pick a day' : 'Also pick a day'}
          </button>
        )}
        {open === 'all' && placed && resolution && (
          <button className="soft-link" onClick={() => onChange({ resolution: null })}>
            No resolution
          </button>
        )}
      </div>
    </section>
  );
}

/** Says plainly what nobody said. */
function guessed({ assumed, input }: Draft): string {
  const [day, time] = [assumed.includes('date'), assumed.includes('startTime') && !input.allDay];
  return [
    /\bevery (?:other|second|\d|two|three)\b/i.test(input.sourceText ?? '') && input.repeatDays.length === 0 && 'Only the first one. It cannot repeat this way yet.',
    day && time ? 'The day and the time are a guess. Tap one to change it.' : day ? 'The day is a guess. Tap it to change it.' : time && 'The time is a guess. Tap it to change it.',
    assumed.includes('repeatUntil') && 'The last day was not clear, so it has no end.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** The same length at another time. */
function startAt(input: Draft['input'], startTime: string): Draft['input'] {
  const length = input.startTime && input.endTime ? minutesOf(input.endTime) - minutesOf(input.startTime) : 0;
  const end = minutesOf(startTime) + length;
  const endTime = length > 0 && end < 24 * 60 ? `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` : length > 0 ? null : input.endTime;
  return { ...input, startTime, endTime, allDay: false };
}

const dayName = (date: string, today: string): string =>
  date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : formatDate(date, date < addDays(today, 7) ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' });

function everyDay({ repeatDays, repeatUntil }: Draft['input']): string {
  const names = repeatDays.map((day) => ({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' })[day]);
  const which = names.length === 7 ? 'day' : names.length === 5 && !repeatDays.includes('sat') && !repeatDays.includes('sun') ? 'weekday' : names.join(' and ').replace(/ and (?=.* and )/g, ', ');
  return `Every ${which}${repeatUntil ? ` until ${formatDate(repeatUntil, { month: 'short', day: 'numeric' })}` : ''}`;
}

/** "5 to 5:30 PM", and "11 AM to 1 PM" */
function timeName({ allDay, startTime, endTime }: Draft['input']): string {
  if (allDay || !startTime) return 'Any time';
  const from = shortTime(minutesOf(startTime));
  const to = endTime && shortTime(minutesOf(endTime));
  return to ? `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} to ${to}` : from;
}

/** The hours around it, with what is there already, so that its place is seen at once. */
function Slice({ event, planned }: { event: { date: string; startTime: string | null; endTime: string | null; title: string }; planned: Occurrence[] }) {
  const start = minutesOf(event.startTime!);
  const until = event.endTime ? minutesOf(event.endTime) : start + 30;
  const end = until > start ? until : 24 * 60;
  const middle = (start + end) / 2;
  const half = Math.max(150, (end - start) / 2 + 90);
  const from = Math.max(0, Math.min(24 * 60 - half * 2, middle - half));
  const at = (minutes: number) => `${Math.min(100, Math.max(0, ((minutes - from) / (half * 2)) * 100))}%`;
  const place = (a: number, b: number) => ({ left: at(a), right: `calc(100% - ${at(b)})` });
  const others = planned.filter((one) => one.date === event.date && !one.allDay && one.start < from + half * 2 && one.end > from);
  const step = half > 240 ? 180 : 60;
  const hours = Array.from({ length: 24 * 60 / step }, (_, i) => i * step).filter((hour) => hour >= from + 20 && hour <= from + half * 2 - 20);
  return (
    <div className="near" aria-hidden="true">
      <div className="near-track">
        {others.map((one, i) => (
          <i key={i} className={one.kind} style={place(one.start, Math.max(one.end, one.start + 15))} />
        ))}
        <b style={place(start, end)} />
      </div>
      <div className="near-hours">
        {hours.map((hour) => (
          <span key={hour} style={{ left: at(hour) }}>
            {shortTime(hour).replace(' ', '\u00a0')}
          </span>
        ))}
      </div>
    </div>
  );
}

const Pick = ({ label, on, onPick, children }: { label?: string; on?: boolean; onPick: () => void; children: ReactNode }) => (
  <button aria-label={label} aria-pressed={on} onClick={onPick}>
    {children}
  </button>
);
