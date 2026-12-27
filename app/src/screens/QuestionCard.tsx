import { useEffect, useState, type ReactNode } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { Today } from '../core/questions.ts';
import { ApiError, type ApiErrorCode } from '../platform/api.ts';
import { SupportCard } from './SupportCard.tsx';

/** What to tell people when a question could not be fetched. */
const PROBLEMS: Record<ApiErrorCode, string> = {
  offline: 'There is no connection right now. Your journal still works.',
  daily_limit: "Today's AI requests are used up. A new question can come tomorrow.",
  busy: 'Many people are asking right now. Try again in a minute.',
  bad_ai_reply: 'The AI did not come up with a good question.',
  ai_unavailable: 'The question service is not available right now.',
  unknown_install: 'The question service did not recognize this iPhone.',
  not_found: 'The question service is not available right now.',
  invalid_request: 'Something in your entries could not be sent.',
};

export function QuestionCard() {
  const { questions } = useApp();
  const nav = useNav();
  const [today, setToday] = useState<Today>();
  const [loaded, reload] = useLoad(() => questions.today());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setToday(loaded);
    setBusy(false);
  }, [loaded]);

  // Coming back to the app on a new day brings the new question.
  useEffect(() => {
    const onReturn = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, []);

  async function replace() {
    setBusy(true);
    try {
      setToday(await questions.replace());
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      nav.say(PROBLEMS[error.code]);
    } finally {
      setBusy(false);
    }
  }

  if (!today) {
    return (
      <Card>
        <p className="question muted" role="status">
          Reading your pages…
        </p>
      </Card>
    );
  }

  switch (today.state) {
    case 'support':
      return <SupportCard />;
    case 'no-entries':
      return (
        <Card>
          <p className="question">Write your first entry, and a question will grow from it.</p>
          <button className="button" onClick={() => nav.open({ name: 'write' })}>
            Write
          </button>
        </Card>
      );
    case 'off':
      return (
        <Card>
          <p className="question">Daily questions are off.</p>
          <p className="muted">They need your permission to send entries to AI.</p>
          <button className="button" onClick={() => nav.open({ name: 'settings' })}>
            Open Settings
          </button>
        </Card>
      );
    case 'problem':
      return (
        <Card>
          <p className="question">No question yet.</p>
          <p className="muted">{PROBLEMS[today.code]}</p>
          <button
            className="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              reload();
            }}
          >
            {busy ? 'Trying…' : 'Try again'}
          </button>
        </Card>
      );
    case 'ready':
      return (
        <Card>
          <p className="question">{today.question.text}</p>
          {today.sources.length > 0 && (
            <div className="sources">
              <span className="muted">From</span>
              {today.sources.map((source) => (
                <button key={source.entryId} className="link" onClick={() => nav.open({ name: 'entry', entryId: source.entryId })}>
                  {formatDate(source.date, { month: 'short', day: 'numeric' })}
                </button>
              ))}
            </div>
          )}
          <button className="button" onClick={() => nav.open({ name: 'write', questionId: today.question.id })}>
            Write
          </button>
          {today.replacementsLeft > 0 && (
            <button className="link small" disabled={busy} onClick={replace}>
              {busy ? 'Thinking…' : `Ask me something else (${today.replacementsLeft} left today)`}
            </button>
          )}
        </Card>
      );
  }
}

function Card({ children }: { children: ReactNode }) {
  return (
    <section className="paper taped" aria-label="Question of the day">
      <p className="muted small">A question for today</p>
      {children}
    </section>
  );
}
