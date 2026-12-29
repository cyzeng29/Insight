import { useEffect } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, useNow, useOnReturn } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { formatDate } from '../core/dates.ts';
import type { Source } from '../core/questions.ts';
import { ApiError, type ApiErrorCode } from '../platform/api.ts';
import { voice } from '../platform/speech.ts';
import { MicIcon } from '../ui/icons.tsx';
import { Notebook } from '../ui/Notebook.tsx';
import { useVoice } from '../ui/Talk.tsx';
import { SupportCard } from './SupportCard.tsx';

/** What to tell people when a question could not be fetched. */
const PROBLEMS: Record<ApiErrorCode, string> = {
  offline: 'There is no connection right now. Your journal still works.',
  daily_limit: 'Today’s AI requests are used up. A new question can come tomorrow.',
  busy: 'Many people are asking right now. Try again in a minute.',
  bad_ai_reply: 'The AI did not come up with a good question.',
  ai_unavailable: 'The question service is not available right now.',
  unknown_install: 'The question service did not recognize this iPhone. Please try again.',
  not_found: 'The question service is not available right now.',
  invalid_request: 'The question service could not read your entries.',
};

function useQuestion() {
  const { journal, questions, settings } = useApp();
  const nav = useNav();
  const date = useDate();
  const { run, busy } = useAction();
  // Something from Life can end while the app is open. Nothing to ask about is the same as not known yet.
  const [due] = useLoad(() => questions.due(), [Math.floor(useNow().getTime() / 60_000), nav.changes]);
  const [data, reload] = useLoad(async () => {
    const today = await questions.today();
    // Another question needs an entry to grow from.
    const canAsk =
      today.state === 'ready' &&
      (await settings.get('aiConsent')) &&
      (await journal.list()).some((entry) => !needsSupport(entry.text));
    const left = today.state === 'ready' ? today.replacementsLeft : 0;
    const entries = today.state === 'ready' ? await journal.list() : [];
    const answer = today.state === 'ready' ? entries.find(({ questionId }) => questionId === today.question.id) : undefined;
    return { date, today, canAsk: canAsk && left > 0, last: canAsk && left === 0, answer, past: today.state !== 'support' && (await questions.past()).length > 0 };
  }, [date, due ?? '']);
  useOnReturn(reload);

  async function replace() {
    try {
      await questions.replace();
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return nav.say(PROBLEMS[error.code]);
    }
    await reload();
  }
  return {
    // Yesterday's question does not stay under today's date.
    today: data?.date === date ? data.today : undefined,
    canAsk: data?.canAsk,
    last: data?.last,
    /** The newest answer to it. */
    answer: data?.answer,
    past: data?.past,
    busy,
    replace: () => run(replace, 'That did not work. Please try again.'),
    retry: () => run(reload),
  };
}

/** The question on Today: below the dial. `onSupport` lets Today put the support card at its top. */
export function QuestionCard({ onSupport }: { onSupport: () => void }) {
  const nav = useNav();
  const { today, answer, past, busy, retry } = useQuestion();
  const support = today?.state === 'support';
  useEffect(() => {
    if (support) onSupport();
  }, [support]);
  if (support) return <SupportCard />;
  return (
    <section className="paper note" aria-label="Question of the day">
      <p className="eyebrow">{today?.state === 'off' ? 'Today’s page' : 'Today’s question'}</p>
      {!today && (
        <p className="question muted" role="status">
          Finding a question…
        </p>
      )}
      {today?.state === 'ready' && (
        <button className="question whole" onClick={() => nav.open(answer ? { name: 'entry', entryId: answer.id } : { name: 'write', questionId: today.question.id })}>
          {today.question.text}
        </button>
      )}
      {today?.state === 'no-entries' && (
        <button className="question whole" onClick={() => nav.open({ name: 'write' })}>
          Write an entry, and a question will grow from it.
        </button>
      )}
      {today?.state === 'off' && (
        <>
          <button className="question" onClick={() => nav.open({ name: 'write' })}>
            What do you want to keep from today?
          </button>
          <p className="muted small">Daily questions are off. They need your permission to send entries to AI.</p>
          <button className="soft-link" onClick={() => nav.open({ name: 'settings' })}>
            Open Settings
          </button>
        </>
      )}
      {today?.state === 'problem' && (
        <>
          <p className="question">No question yet.</p>
          <p className="muted small">{PROBLEMS[today.code]}</p>
          <button className="button" disabled={busy} onClick={retry}>
            {busy ? 'Trying…' : 'Try again'}
          </button>
        </>
      )}
      {answer && <p className="muted small">You answered this.</p>}
      {today && past && (
        <button className="soft-link" onClick={() => nav.open({ name: 'past-questions' })}>
          Past questions
        </button>
      )}
    </section>
  );
}

/** The label above a question on a page. */
export const questionHeading = ({ length }: Source[]): string =>
  length === 0 ? 'Today’s question' : length === 1 ? 'A question from one entry' : `A question from ${length} entries`;

/** The dates of the entries a question came from. */
export function Sources({ sources }: { sources: Source[] }) {
  const nav = useNav();
  if (sources.length === 0) return null;
  return (
    <p className="sources">
      from
      {sources.map(({ entryId, date }) => (
        <button key={entryId} onClick={() => nav.open({ name: 'entry', entryId })}>
          {formatDate(date, { month: 'short', day: 'numeric' })}
        </button>
      ))}
    </p>
  );
}

/** The question in the journal: a page, ready to be written on. */
export function QuestionPage() {
  const nav = useNav();
  const { today, canAsk, last, answer, past, busy, replace } = useQuestion();
  const { way } = useVoice();
  if (!today) {
    return (
      <Notebook label="Today’s page" heading="Today’s question">
        <p className="placeholder" role="status">
          Finding a question…
        </p>
      </Notebook>
    );
  }

  const ready = today.state === 'ready' ? today : null;
  const write = () => nav.open({ name: 'write', questionId: ready?.question.id });
  const more = answer && (() => nav.open({ name: 'edit', entryId: answer.id }));
  const talk = () => {
    // It has to start inside this tap. The page takes over the words, behind those that are there.
    voice.start();
    (more ?? write)();
  };
  return (
    <>
      <Notebook
        label="Today’s page"
        heading={ready ? questionHeading(ready.sources) : 'A blank page'}
        question={ready?.question.text}
      >
        {ready && <Sources sources={ready.sources} />}
        {answer ? (
          <button className="your-answer" onClick={() => nav.open({ name: 'entry', entryId: answer.id })}>
            <span className="eyebrow">Your answer</span>
            <span>{answer.text}</span>
          </button>
        ) : (
          <button className="placeholder" onClick={write}>
            Start writing…
          </button>
        )}
        <div className="page-foot">
          <button className="button" onClick={more ?? write}>
            {answer ? 'Write more' : 'Write'}
          </button>
          {way && (
            <button className="talk" onClick={talk}>
              <MicIcon /> Talk
            </button>
          )}
        </div>
      </Notebook>
      {(ready || past) && (
        <div className="under">
          {ready && last && (
            <p className="muted small no-more" role="status">
              No more new questions today
            </p>
          )}
          {ready && canAsk && (
            <button className="soft-link" disabled={busy} onClick={replace}>
              {busy ? 'Thinking…' : 'Another question'}
            </button>
          )}
          {past && (
            <button className="soft-link" onClick={() => nav.open({ name: 'past-questions' })}>
              Past questions
            </button>
          )}
          {ready && (
            <button className="soft-link" onClick={() => nav.open({ name: 'write' })}>
              Blank page
            </button>
          )}
        </div>
      )}
    </>
  );
}
