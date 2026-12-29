import { useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useAction, useApp, useLoad, useNav, useSetting } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { firstDate, problemWith } from '../core/events.ts';
import { goalName, lifeProblem } from '../core/life.ts';
import { place as placeDrafts } from '../core/place.ts';
import { checkPlan, dayIdeas, markWords, openQuestions, timeIdeas, type Draft } from '../core/plan.ts';
import { minutesOf, occurrences, overlapping, type Occurrence } from '../core/schedule.ts';
import { formatTime, shortDays } from '../core/words.ts';
import { ApiError, type ApiErrorCode } from '../platform/api.ts';
import { EventFields } from '../ui/EventFields.tsx';
import { ArrowIcon, CloseIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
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
      const today = localDate(clock());
      const { items } = await api.plan({ text, today, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (items.length === 0) nav.say('I found no plans in that. Try naming a day or a time.');
      else setDrafts(checkPlan(items, text, today));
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

/** The field for the plans, and the microphone. */
function Say({ text, busy, onText, onRead }: SayProps) {
  const { journal } = useApp();
  const nav = useNav();
  const keep = (next: string) => void journal.saveDraft(DRAFT, next);
  const talk = useTalk({ text, onText, onKeep: keep, most: MOST, onFull: () => nav.say('That is as much as fits. Read these plans first.') });
  function read() {
    // Words added now would not be part of what is being read.
    talk.close();
    keep(text);
    onRead();
  }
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
      {!busy && <TalkBar />}
      <button className="button" disabled={!text.trim() || busy} onClick={read}>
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
  const [planned] = useLoad(() => {
    const today = localDate(clock());
    return agenda.between(today, addDays(today, 120));
  });
  const [changing, setChanging] = useState(false);
  const { run } = useAction();
  const open = drafts.reduce((count, draft) => count + openQuestions(draft).length, 0);

  const events = drafts.filter((draft) => draft.placed).map(({ input }) => ({ ...input, date: input.date ?? '' }));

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
    if (events.length > 0) nav.tab('week', events.map(firstDate).sort()[0], added);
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

  const week = drafts.some((draft) => draft.placed) ? 'my week' : 'Life';
  return (
    <main className="screen plain talk-page">
      <PageBar label="Plan" close onBack={() => onChange(undefined)} />
      <p className="say">
        {markWords(text.trim(), drafts.map((draft) => ({ ...draft.input, kind: sideOf(draft) }))).map(({ text: words, kind }, i) =>
          kind ? (
            <u key={i} className={kind}>
              {words}
            </u>
          ) : (
            words
          ),
        )}
      </p>
      <section>
        <h1 className="eyebrow">Your plans</h1>
        <div className="stack fits">
          {drafts.map((draft, at) => (
            <Card
              key={draft.key}
              draft={draft}
              planned={[...(planned ?? []), ...datesOf(drafts.filter((one) => one !== draft))]}
              changing={changing}
              onChange={(change) => onChange((now) => now?.map((one) => (one.key === draft.key ? { ...one, ...change } : one)))}
              onRemove={() => remove(draft, at)}
            />
          ))}
        </div>
      </section>
      {open > 0 && <p className="muted small center">{open === 1 ? 'One answer is' : `${open} answers are`} still missing above.</p>}
      <button className="button place" disabled={open > 0} onClick={confirm}>
        {drafts.length === 1 ? `Add to ${week}` : `Add all ${drafts.length} to ${week}`}
      </button>
      <button className="soft-link center" onClick={() => setChanging(!changing)}>
        {changing ? 'Done changing' : 'Change something'}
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

interface CardProps {
  draft: Draft;
  planned: Occurrence[];
  changing: boolean;
  onChange: (change: Partial<Draft>) => void;
  onRemove: () => void;
}

/** What goes to Life has the color of life, whatever its words sound like. */
const sideOf = ({ input, placed }: Draft) => (placed ? input.kind : 'life');

function Card({ draft, planned, changing, onChange, onRemove }: CardProps) {
  const { clock } = useApp();
  const { input, resolution, placed, someday } = draft;
  const today = localDate(clock());
  const setInput = (next: Draft['input']) => onChange({ input: next });
  // Answered questions stay in view, so the answer can still be changed.
  const [asked] = useState<string[]>(() => openQuestions({ ...draft, placed: true }));
  const complete = placed && openQuestions(draft).length === 0;
  const clashes = complete ? overlapping({ ...input, date: input.date!, id: '', skips: [] }, planned) : [];
  const names = [...new Set(clashes.map((clash) => clash.title))];

  return (
    <section className={`heard ${sideOf(draft)}`} aria-label={input.title}>
      <div className="heard-line">
        <div>
          {input.sourceText && <p className="quote">“{input.sourceText}”</p>}
          <h2>{input.title}</h2>
          {placed && <p className="muted small">{details(input)}</p>}
          {resolution && (
            <p className="life small">
              + added to Life: {goalName(resolution.title, { count: resolution.targetCount, period: resolution.targetPeriod })}
            </p>
          )}
        </div>
        <ArrowIcon />
        <Chip input={input} placed={placed} goal={!!resolution} />
        <button className="icon-button heard-remove" aria-label={`Remove ${input.title}`} onClick={onRemove}>
          <CloseIcon />
        </button>
      </div>
      {names.length > 0 && <p className="alert small">At the same time as {names.join(', ')}. You can still add it.</p>}
      {placed && !changing && asked.includes('date') && (
        <Ask label="What day?" type="date" value={input.date} onChange={(date) => setInput({ ...input, date })}>
          {dayIdeas(input, today).map((date) => (
            <Idea key={date} on={input.date === date} onPick={() => setInput({ ...input, date })}>
              {date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : formatDate(date, { weekday: 'long' })}
            </Idea>
          ))}
          {!resolution && (
            <Idea on={false} onPick={() => onChange({ placed: false, someday: true })}>
              Someday
            </Idea>
          )}
        </Ask>
      )}
      {placed && !changing && asked.includes('startTime') && (
        <Ask label="What time?" type="time" value={input.startTime} onChange={(startTime) => setInput({ ...input, startTime })}>
          {timeIdeas(input).map((startTime) => (
            <Idea key={startTime} on={input.startTime === startTime} onPick={() => setInput({ ...input, startTime })}>
              {formatTime(minutesOf(startTime)).replace(':00', '')}
            </Idea>
          ))}
        </Ask>
      )}
      {placed && !changing && asked.includes('repeatUntil') && (
        <div>
          <label className="field ask">
            <span>Until when?</span>
            <input type="date" value={input.repeatUntil ?? ''} onChange={(event) => setInput({ ...input, repeatUntil: event.target.value || null })} />
          </label>
          <label className="row">
            <span>No end</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={!draft.untilUnclear && !input.repeatUntil}
              onChange={(event) => onChange({ untilUnclear: !event.target.checked, input: { ...input, repeatUntil: null } })}
            />
          </label>
        </div>
      )}
      {changing && placed && <EventFields value={input} onChange={setInput} />}
      {changing && someday && !placed && (
        <label className="field">
          <span>What</span>
          <input maxLength={120} value={input.title} onChange={(event) => setInput({ ...input, title: event.target.value })} />
        </label>
      )}
      {changing && resolution && (
        <fieldset className="plain-set stack">
          <legend className="hidden">The resolution</legend>
          <label className="field">
            <span>Resolution</span>
            <input
              maxLength={120}
              value={resolution.title}
              onChange={(event) => onChange({ resolution: { ...resolution, title: event.target.value } })}
            />
          </label>
          <TargetFields
            value={{ count: resolution.targetCount, period: resolution.targetPeriod }}
            onChange={({ count, period }) => onChange({ resolution: { ...resolution, targetCount: count, targetPeriod: period } })}
          />
        </fieldset>
      )}
      {((changing && resolution) || (someday && !placed)) && (
        <div className="card-actions">
          {!placed && (
            <button className="link small" onClick={() => onChange({ placed: true, someday: false })}>
              {someday ? 'Pick a day' : 'Also pick a day'}
            </button>
          )}
          {placed && resolution && (
            <button className="link small" onClick={() => onChange({ resolution: null })}>
              No resolution
            </button>
          )}
        </div>
      )}
    </section>
  );
}

interface AskProps {
  label: string;
  type: 'date' | 'time';
  value: string | null;
  onChange: (value: string | null) => void;
  children: ReactNode;
}

/** A question about what was left open: likely answers for one tap, and a field for all others. */
function Ask({ label, type, value, onChange, children }: AskProps) {
  return (
    <div className="ask">
      <span aria-hidden="true">{label}</span>
      <div className="ideas" role="group" aria-label="Likely answers">
        {children}
        <input type={type} aria-label={label} data-empty={!value || undefined} value={value ?? ''} onChange={(event) => onChange(event.target.value || null)} />
      </div>
    </div>
  );
}

const Idea = ({ on, onPick, children }: { on: boolean; onPick: () => void; children: ReactNode }) => (
  <button aria-pressed={on} onClick={onPick}>
    {children}
  </button>
);

/** Where it goes: a short day above a time. */
function Chip({ input: { date, startTime, allDay, repeatDays }, placed, goal }: { input: Draft['input']; placed: boolean; goal: boolean }) {
  const { clock } = useApp();
  if (!placed) {
    return (
      <span className="chip">
        <span className="eyebrow">Life</span>
        <span>{goal ? 'Goal' : 'Someday'}</span>
      </span>
    );
  }
  // A weekday alone is only clear for the coming days.
  const soon = date && date < addDays(localDate(clock()), 7);
  const day = repeatDays.length > 0 ? shortDays(repeatDays) : date && formatDate(date, soon ? { weekday: 'short' } : { month: 'short', day: 'numeric' });
  return (
    <span className="chip">
      <span className="eyebrow">{day || 'Day?'}</span>
      <span>{allDay ? 'All day' : startTime ? formatTime(minutesOf(startTime)) : 'Time?'}</span>
    </span>
  );
}

/** What the chip leaves out. */
function details({ kind, startTime, endTime, allDay, repeatDays, repeatUntil }: Draft['input']): string {
  return [
    kind === 'work' ? 'Work' : 'Life',
    repeatDays.length > 0 && `weekly${repeatUntil ? ` until ${formatDate(repeatUntil, { month: 'short', day: 'numeric' })}` : ''}`,
    // Said out loud, so that a missing end is never a silent guess.
    !allDay && startTime && (endTime ? `to ${formatTime(minutesOf(endTime))}` : 'no end time'),
  ]
    .filter(Boolean)
    .join(' · ');
}
