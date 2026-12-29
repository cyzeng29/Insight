import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app.ts';
import { introEntry } from '../core/intro.ts';

/** First launch: a few optional questions, then the choice about AI. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const { journal, settings } = useApp();
  const [hasEntries] = useLoad(async () => (await journal.list()).length > 0);
  const [answers, setAnswers] = useState({ name: '', mind: '', reflect: '' });
  const [step, setStep] = useState<'about' | 'ai'>('about');
  const { run, busy, problem } = useAction();

  async function finish(aiConsent: boolean) {
    const text = introEntry(answers);
    // Trying again after a failure must not write the entry twice.
    if (text && (await journal.list()).length === 0) await journal.create({ text, tags: ['intro'] });
    if (answers.name.trim()) await settings.set('name', answers.name.trim());
    await settings.set('aiConsent', aiConsent);
    await settings.set('onboarded', true);
    onDone();
  }

  if (hasEntries === undefined) return null;

  // Someone coming from the first version already has a journal.
  if (step === 'about' && !hasEntries) {
    const field = (key: keyof typeof answers) => ({
      value: answers[key],
      onChange: (event: { target: { value: string } }) => setAnswers({ ...answers, [key]: event.target.value }),
    });
    return (
      <main className="screen plain">
        <WelcomeBar label="1 of 2" />
        <h1>Welcome</h1>
        <p className="muted">Insight+ asks you one question a day, from your own words. These answers become your first journal entry. Skip any you like. You can edit or delete it later.</p>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            setStep('ai');
          }}
        >
          <label className="field">
            <span>What should I call you?</span>
            <input autoComplete="given-name" maxLength={40} {...field('name')} />
          </label>
          <label className="field">
            <span>What has been on your mind?</span>
            <textarea rows={3} maxLength={1000} {...field('mind')} />
          </label>
          <label className="field">
            <span>What do you want to reflect on more?</span>
            <textarea rows={3} maxLength={1000} {...field('reflect')} />
          </label>
          <button className="button">Continue</button>
        </form>
      </main>
    );
  }

  return (
    <main className="screen plain">
      <WelcomeBar label="2 of 2" />
      <h1>Your privacy</h1>
      <div className="glass sheet">
        <h2>May AI read what you write here?</h2>
        <p>
          Each time you save an entry, Insight+ sends it, with up to three others, to its own server. The server passes
          them to an AI service called Groq, which writes your next question. When you plan by typing a sentence, that
          sentence goes the same way.
        </p>
        <p>
          The Insight+ server does not keep your words. Groq may keep some requests for up to 30 days to look into faults
          or misuse.
        </p>
        <p>If you say no, your words stay on this iPhone. You can still journal, and plan by hand. You can change this in Settings.</p>
      </div>
      <button className="button" disabled={busy} onClick={() => run(() => finish(true))}>
        Yes, use AI
      </button>
      <button className="button quiet" disabled={busy} onClick={() => run(() => finish(false))}>
        No, keep AI off
      </button>
      {problem && (
        <p role="alert" className="alert">
          {problem}
        </p>
      )}
    </main>
  );
}

function WelcomeBar({ label }: { label: string }) {
  return (
    <header className="top">
      <p className="eyebrow">{label}</p>
      <span className="brand">in·sight</span>
    </header>
  );
}
