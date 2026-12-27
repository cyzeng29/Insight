import { useEffect, useState } from 'react';
import { useApp, useLoad, useNav, useSetting } from '../app.ts';
import { addDays, formatDate, localDate } from '../core/dates.ts';
import { firstDate, problemWith } from '../core/events.ts';
import { place as placeDrafts } from '../core/place.ts';
import { checkPlan, openQuestions, type Draft } from '../core/plan.ts';
import { overlapping, type Occurrence } from '../core/schedule.ts';
import { formatRepeat, formatTime } from '../core/words.ts';
import { ApiError, type ApiErrorCode } from '../platform/api.ts';
import { EventFields } from '../ui/EventFields.tsx';
import { BackIcon } from '../ui/icons.tsx';
import { PROBLEMS } from './EventPage.tsx';

const DRAFT = 'plan';

const AI_PROBLEMS: Partial<Record<ApiErrorCode, string>> = {
  offline: 'There is no connection right now. You can add it by hand.',
  daily_limit: "Today's AI requests are used up. You can add it by hand.",
  busy: 'Many people are asking right now. Try again in a minute.',
};

/** Say what is coming up, then check what was understood. */
export function PlanPage() {
  const { api, clock, journal } = useApp();
  const nav = useNav();
  const [allowed] = useSetting('aiConsent');
  const [saved] = useLoad(() => journal.draft(DRAFT));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>();

  useEffect(() => setText(saved ?? ''), [saved]);

  function type(next: string) {
    setText(next);
    void journal.saveDraft(DRAFT, next);
  }

  async function read() {
    setBusy(true);
    try {
      const today = localDate(clock());
      const { items } = await api.plan({ text, today, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (items.length === 0) nav.say('I found no plans in that. Try naming a day or a time.');
      else setDrafts(checkPlan(items, text, today));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      nav.say(AI_PROBLEMS[error.code] ?? 'That did not work. Try again, or add it by hand.');
    } finally {
      setBusy(false);
    }
  }

  if (drafts) return <Heard text={text} drafts={drafts} onChange={setDrafts} />;
  if (saved === undefined || allowed === undefined) return null;
  return (
    <main className="screen plain">
      <Header />
      <h1>What's coming up?</h1>
      {allowed ? (
        <>
          <section className="paper lined">
            <textarea
              aria-label="Your plans"
              autoFocus
              maxLength={1000}
              placeholder="CS midterm Thursday at 2, gym every Monday at 7 in the morning…"
              value={text}
              onChange={(event) => type(event.target.value)}
            />
          </section>
          <button className="button" disabled={!text.trim() || busy} onClick={read}>
            {busy ? 'Reading…' : 'Read my plans'}
          </button>
        </>
      ) : (
        <p>
          Planning from a sentence needs AI, which is off.{' '}
          <button className="link" onClick={() => nav.open({ name: 'settings' })}>
            Open Settings
          </button>
        </p>
      )}
      <button className="button quiet" onClick={() => nav.swap({ name: 'new-event' })}>
        Add by hand
      </button>
    </main>
  );
}

function Header({ onBack }: { onBack?: () => void }) {
  const nav = useNav();
  return (
    <header className="bar">
      <button className="icon-button" aria-label="Back" onClick={onBack ?? nav.back}>
        <BackIcon />
      </button>
    </header>
  );
}

interface HeardProps {
  text: string;
  drafts: Draft[];
  onChange: (drafts: Draft[] | undefined) => void;
}

function Heard({ text, drafts, onChange }: HeardProps) {
  const { agenda, clock, db, journal } = useApp();
  const nav = useNav();
  const [planned] = useLoad(() => {
    const today = localDate(clock());
    return agenda.between(today, addDays(today, 120));
  });
  const open = drafts.reduce((count, draft) => count + openQuestions(draft).length, 0);

  async function place() {
    const events = drafts.filter((draft) => draft.placed).map(({ input }) => ({ ...input, date: input.date ?? '' }));
    const problem = events.map(problemWith).find(Boolean);
    if (problem) return nav.say(PROBLEMS[problem]);
    const undo = await placeDrafts(db, clock, drafts);
    await journal.saveDraft(DRAFT, '');
    if (events.length > 0) nav.tab('week', events.map(firstDate).sort()[0]);
    else nav.tab('life');
    nav.say(drafts.length === 1 ? 'Added' : `${drafts.length} added`, undo);
  }

  return (
    <main className="screen plain">
      <Header onBack={() => onChange(undefined)} />
      <h1>What I understood</h1>
      <p className="muted">“{text.trim()}”</p>
      {drafts.map((draft) => (
        <Card
          key={draft.key}
          draft={draft}
          planned={planned ?? []}
          onChange={(change) => onChange(drafts.map((one) => (one.key === draft.key ? { ...one, ...change } : one)))}
          onRemove={() => {
            const rest = drafts.filter((one) => one.key !== draft.key);
            onChange(rest.length > 0 ? rest : undefined);
          }}
        />
      ))}
      <button className="button" disabled={open > 0} onClick={place}>
        {drafts.length === 1 ? 'Add it' : `Add all ${drafts.length}`}
      </button>
      {open > 0 && <p className="muted small">{open === 1 ? 'One answer is' : `${open} answers are`} still missing above.</p>}
    </main>
  );
}

interface CardProps {
  draft: Draft;
  planned: Occurrence[];
  onChange: (change: Partial<Draft>) => void;
  onRemove: () => void;
}

function Card({ draft, planned, onChange, onRemove }: CardProps) {
  const { input, resolution, placed } = draft;
  const setInput = (next: Draft['input']) => onChange({ input: next });
  const [editing, setEditing] = useState(false);
  // Answered questions stay in view, so the answer can still be changed.
  const [asked] = useState(() => openQuestions({ ...draft, placed: true }));
  const complete = placed && openQuestions(draft).length === 0;
  const clashes = complete ? overlapping({ ...input, date: input.date!, id: '', skips: [] }, planned) : [];
  const names = [...new Set(clashes.map((clash) => clash.title))];

  return (
    <section className={`card ${input.kind}`} aria-label={input.title}>
      {input.sourceText && <p className="muted small">“{input.sourceText}”</p>}
      <h2>{input.title}</h2>
      {editing ? (
        <EventFields value={input} onChange={setInput} />
      ) : (
        <>
          {placed && <p>{describe(input)}</p>}
          {placed && asked.includes('date') && (
            <label className="field ask">
              <span>What day?</span>
              <input type="date" value={input.date ?? ''} onChange={(event) => setInput({ ...input, date: event.target.value || null })} />
            </label>
          )}
          {placed && asked.includes('startTime') && (
            <label className="field ask">
              <span>What time?</span>
              <input type="time" value={input.startTime ?? ''} onChange={(event) => setInput({ ...input, startTime: event.target.value || null })} />
            </label>
          )}
        </>
      )}
      {resolution && (
        <p>
          {placed ? 'Also goes to Life' : 'Goes to Life'} as a resolution: {resolution.title},{' '}
          {resolution.targetCount === 1 ? 'once' : `${resolution.targetCount} times`} a {resolution.targetPeriod}.
        </p>
      )}
      {names.length > 0 && <p className="alert small">At the same time as {names.join(', ')}. You can still place it.</p>}
      <div className="card-actions">
        {placed ? (
          <button className="link small" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Change'}
          </button>
        ) : (
          <button className="link small" onClick={() => onChange({ placed: true })}>
            Also pick a day
          </button>
        )}
        {placed && resolution && (
          <button className="link small" onClick={() => onChange({ resolution: null })}>
            No resolution
          </button>
        )}
        <button className="link small" onClick={onRemove}>
          Remove
        </button>
      </div>
    </section>
  );
}

function describe({ kind, date, startTime, endTime, allDay, repeatDays, repeatUntil }: Draft['input']): string {
  const time = (value: string) => {
    const [hours, minutes] = value.split(':').map(Number);
    return formatTime(hours! * 60 + minutes!);
  };
  return [
    repeatDays.length > 0
      ? formatRepeat(repeatDays, repeatUntil)
      : date && formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' }),
    allDay ? 'all day' : startTime && (endTime ? `${time(startTime)} to ${time(endTime)}` : time(startTime)),
    kind === 'work' ? 'work' : 'life',
  ]
    .filter(Boolean)
    .join(' · ');
}
