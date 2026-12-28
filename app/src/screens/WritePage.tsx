import { useState } from 'react';
import { useAction, useApp, useLoad, useNav, type Nav, type Tab } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { localDate } from '../core/dates.ts';
import { editDraftKey, type Entry } from '../core/journal.ts';
import type { Questions, Source } from '../core/questions.ts';
import { liftPage } from '../ui/dust.ts';
import { Notebook } from '../ui/Notebook.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { questionHeading, Sources } from './QuestionCard.tsx';

/** Carries on in the background after a save. Shows the support card if the words call for it. */
function checkIn(questions: Questions, nav: Nav, entry: Entry): void {
  void questions.afterSave(entry).then(({ support }) => {
    if (support) nav.open({ name: 'support' });
  });
}

/** A new entry, with or without a question. */
export function WritePage({ questionId, talk, about, ask, then }: { questionId?: string; talk?: boolean; about?: string; ask?: string; then?: Tab }) {
  const { clock, journal, questions, settings } = useApp();
  const nav = useNav();
  const draftKey = questionId ? `question:${questionId}` : 'new';
  const [data] = useLoad(async () => ({
    draft: await journal.draft(draftKey),
    question: questionId ? await questions.get(questionId) : null,
    sources: questionId ? await questions.sources(questionId) : [],
    support: (await settings.get('supportDate')) === localDate(clock()),
  }));

  async function save(text: string) {
    const entry = await journal.create({ text, questionId: data?.question?.id, draftKey });
    // Lab: the page turns to dust, which becomes tonight's moon. Not on a hard day.
    const crumble = data?.support || needsSupport(text) ? null : liftPage(entry.id);
    if (then) nav.tab(then);
    else nav.back();
    nav.say('Entry saved', undefined, !!crumble);
    crumble?.();
    checkIn(questions, nav, entry);
  }

  return data ? (
    <Editor
      title="Tonight’s page"
      heading={data.question ? questionHeading(data.sources) : about ? `About ${about}` : 'A blank page'}
      question={data.question?.text ?? ask}
      sources={data.sources}
      placeholder={talk ? 'Tap the microphone on your keyboard, and talk…' : undefined}
      draftKey={draftKey}
      draft={data.draft}
      onSave={save}
    />
  ) : null;
}

export function EditPage({ entryId }: { entryId: string }) {
  const { journal, questions } = useApp();
  const nav = useNav();
  const draftKey = editDraftKey(entryId);
  const [data] = useLoad(async () => ({
    draft: await journal.draft(draftKey),
    saved: (await journal.get(entryId))?.text ?? '',
  }));

  async function save(text: string) {
    await journal.update(entryId, text, draftKey);
    nav.say('Entry updated');
    nav.back();
    const entry = await journal.get(entryId);
    if (entry) checkIn(questions, nav, entry);
  }
  return data ? (
    <Editor title="Edit entry" heading="What you wrote" draftKey={draftKey} draft={data.draft} saved={data.saved} onSave={save} />
  ) : null;
}

interface EditorProps {
  title: string;
  heading: string;
  placeholder?: string;
  question?: string;
  sources?: Source[];
  draftKey: string;
  draft: string;
  /** The text of the entry that is being changed. */
  saved?: string;
  onSave: (text: string) => Promise<void>;
}

function Editor({ title, heading, placeholder = 'Start writing…', question, sources = [], draftKey, draft, saved = '', onSave }: EditorProps) {
  const { journal } = useApp();
  const { run, busy } = useAction();
  const [text, setText] = useState(draft || saved);

  function type(next: string) {
    setText(next);
    // Nothing is unfinished once the page is empty or back to what was saved.
    void (next.trim() && next !== saved ? journal.saveDraft(draftKey, next) : journal.removeDraft(draftKey));
  }

  return (
    <main className="screen plain writing">
      <PageBar label="Journal" close>
        <button className="button" disabled={!text.trim() || busy} onClick={() => run(() => onSave(text))}>
          Save
        </button>
      </PageBar>
      <h1>{title}</h1>
      <Notebook label={title} heading={heading} question={question}>
        <Sources sources={sources} />
        <textarea aria-label="Your entry" autoFocus placeholder={placeholder} value={text} onChange={(event) => type(event.target.value)} />
      </Notebook>
    </main>
  );
}
