import { useEffect, useState } from 'react';
import { useApp, useLoad, useNav, type Nav } from '../app.ts';
import { editDraftKey, type Entry } from '../core/journal.ts';
import type { Questions } from '../core/questions.ts';
import { CloseIcon } from '../ui/icons.tsx';
import { Notebook } from '../ui/Notebook.tsx';

/** Carries on in the background after a save. Shows the support card if the words call for it. */
function checkIn(questions: Questions, nav: Nav, entry: Entry): void {
  void questions.afterSave(entry).then(({ support }) => {
    if (support) nav.open({ name: 'support' });
  });
}

/** A new entry, with or without a question. */
export function WritePage({ questionId, talk }: { questionId?: string; talk?: boolean }) {
  const { journal, questions } = useApp();
  const nav = useNav();
  const draftKey = questionId ? `question:${questionId}` : 'new';
  const [data] = useLoad(async () => ({
    draft: await journal.draft(draftKey),
    question: questionId ? await questions.get(questionId) : null,
  }));

  async function save(text: string) {
    const entry = await journal.create({ text, questionId: data?.question?.id, draftKey });
    nav.say('Entry saved');
    nav.back();
    checkIn(questions, nav, entry);
  }

  return data ? (
    <Editor
      title="Tonight’s page"
      heading={data.question ? 'A question for tonight' : 'A blank page'}
      question={data.question?.text}
      placeholder={talk ? 'Tap the microphone on your keyboard, and talk…' : undefined}
      draftKey={draftKey}
      initial={data.draft}
      onSave={save}
    />
  ) : null;
}

export function EditPage({ entryId }: { entryId: string }) {
  const { journal, questions } = useApp();
  const nav = useNav();
  const draftKey = editDraftKey(entryId);
  const [initial] = useLoad(async () => (await journal.draft(draftKey)) || (await journal.get(entryId))?.text || '');

  async function save(text: string) {
    await journal.update(entryId, text, draftKey);
    nav.say('Entry updated');
    nav.back();
    const entry = await journal.get(entryId);
    if (entry) checkIn(questions, nav, entry);
  }
  return initial === undefined ? null : <Editor title="Edit entry" heading="What you wrote" draftKey={draftKey} initial={initial} onSave={save} />;
}

interface EditorProps {
  title: string;
  heading: string;
  placeholder?: string;
  question?: string;
  draftKey: string;
  initial: string;
  onSave: (text: string) => Promise<void>;
}

function Editor({ title, heading, placeholder = 'Start writing…', question, draftKey, initial, onSave }: EditorProps) {
  const { journal } = useApp();
  const nav = useNav();
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (text === initial || saving) return;
    void journal.saveDraft(draftKey, text);
  }, [text]);

  return (
    <main className="screen plain writing">
      <header className="bar centered">
        <button className="icon-button round" aria-label="Back" onClick={nav.back}>
          <CloseIcon />
        </button>
        <p className="eyebrow">Journal</p>
        <button
          className="button"
          disabled={!text.trim() || saving}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave(text);
            } catch (error) {
              console.error('Save failed', error);
              setSaving(false);
              nav.say('This could not be saved. Please try again.');
            }
          }}
        >
          Save
        </button>
      </header>
      <h1>{title}</h1>
      <Notebook label={title} heading={heading} question={question}>
        <textarea aria-label="Your entry" autoFocus placeholder={placeholder} value={text} onChange={(event) => setText(event.target.value)} />
      </Notebook>
    </main>
  );
}
