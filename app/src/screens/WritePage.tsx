import { useLayoutEffect, useState } from 'react';
import { useAction, useApp, useLoad, useNav, type Nav, type Tab } from '../app.ts';
import { needsSupport } from '../core/care.ts';
import { localDate } from '../core/dates.ts';
import { editDraftKey, type Entry } from '../core/journal.ts';
import type { Questions, Source } from '../core/questions.ts';
import { liftPage } from '../ui/dust.ts';
import { FaceDown, layDown, type FaceDownStart } from '../ui/FaceDown.tsx';
import { FaceDownIcon } from '../ui/icons.tsx';
import { Notebook } from '../ui/Notebook.tsx';
import { voice } from '../platform/speech.ts';
import { PageBar } from '../ui/PageBar.tsx';
import { TalkBar, useTalk } from '../ui/Talk.tsx';
import { Before } from './ThenAndNow.tsx';
import { questionHeading, Sources } from './QuestionCard.tsx';

/** Carries on in the background after a save. Shows the support card if the words call for it. */
function checkIn(questions: Questions, nav: Nav, entry: Entry): void {
  void questions.afterSave(entry).then(({ support }) => {
    if (support) nav.open({ name: 'support' });
  });
}

/** A new entry, with or without a question. */
export function WritePage({ questionId, about, ask, then }: { questionId?: string; about?: string; ask?: string; then?: Tab }) {
  const { clock, journal, questions, settings, stillTrue } = useApp();
  const nav = useNav();
  const draftKey = questionId ? `question:${questionId}` : 'new';
  const [data] = useLoad(async () => ({
    draft: await journal.draft(draftKey),
    /** The old answer that is not true anymore. */
    changed: questionId ? await stillTrue.changing(questionId) : null,
    question: questionId ? await questions.get(questionId) : null,
    sources: questionId ? await questions.sources(questionId) : [],
    before: questionId ? ((await questions.past()).find(({ answers }) => answers.some((one) => one.questionId === questionId))?.answers[0] ?? null) : null,
    support: (await settings.get('supportDate')) === localDate(clock()),
  }));

  async function save(text: string) {
    const entry = await journal.create({ text, questionId: data?.question?.id, draftKey });
    // The entry is safe by now. Only the mark would be missing.
    if (data?.changed) await stillTrue.changed(data.changed, entry).catch((error) => console.error('The mark was not saved', error));
    // Lab: the page turns to dust, which becomes the newest part of the wave. Not on a hard day.
    const crumble = data?.support || data?.before || needsSupport(text) ? null : liftPage(entry.id);
    // Answered before: straight to the page that shows both.
    if (data?.before) nav.swap({ name: 'entry', entryId: entry.id });
    else if (then) nav.tab(then);
    else nav.back();
    nav.say('Entry saved', undefined, !!crumble);
    crumble?.();
    checkIn(questions, nav, entry);
  }

  return data ? (
    <Editor
      title="New entry"
      heading={data.changed ? 'What changed?' : data.before ? 'A question from before' : data.question ? questionHeading(data.sources) : about ? `About ${about}` : 'A blank page'}
      question={data.question?.text ?? ask}
      sources={data.sources}
      before={data.changed ?? data.before}
      changed={!!data.changed}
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
  question?: string;
  sources?: Source[];
  /** What was written to the same question before. */
  before?: Entry | null;
  /** The new page is about what changed since then. */
  changed?: boolean;
  draftKey: string;
  draft: string;
  /** The text of the entry that is being changed. */
  saved?: string;
  onSave: (text: string) => Promise<void>;
}

function Editor({ title, heading, question, sources = [], before, changed, draftKey, draft, saved = '', onSave }: EditorProps) {
  const { journal } = useApp();
  const { run, busy } = useAction();
  const [text, setText] = useState(draft || saved);
  const [faceDown, setFaceDown] = useState<FaceDownStart>();
  // Nothing is unfinished once the page is empty or back to what was saved.
  const keep = (next: string) => void (next.trim() && next !== saved ? journal.saveDraft(draftKey, next) : journal.removeDraft(draftKey));
  const talk = useTalk({ text, onText: setText, onKeep: keep, gap: '\n\n' });
  // Writing goes on where it stopped.
  useLayoutEffect(() => {
    const field = talk.field.ref.current;
    field?.setSelectionRange(text.length, text.length);
    if (field) field.scrollTop = field.scrollHeight;
  }, []);

  async function save() {
    talk.close();
    try {
      await onSave(text);
    } catch (error) {
      // The page stays open, and so does its draft.
      keep(text);
      throw error;
    }
  }

  return (
    <main className="screen plain writing">
      <PageBar label="Journal" close>
        <button className="button" disabled={!text.trim() || busy} onClick={() => run(save)}>
          Save
        </button>
      </PageBar>
      <h1 className="hidden">{title}</h1>
      <Notebook label={title} heading={heading} question={question}>
        {before ? <Before entry={before} open={changed} /> : <Sources sources={sources} />}
        <textarea aria-label="Your entry" placeholder="Start writing…" value={text} {...talk.field} />
      </Notebook>
      <TalkBar undo={talk.undo}>
        <button
          onClick={() => {
            talk.toEnd();
            setFaceDown(layDown());
          }}
        >
          <FaceDownIcon /> Face down
        </button>
      </TalkBar>
      {faceDown && (
        <FaceDown
          start={faceDown}
          onClose={() => {
            faceDown.tilt.stop();
            // Closed before the phone was turned over: nothing was said.
            if (!voice.active) talk.toEnd(false);
            setFaceDown(undefined);
          }}
        />
      )}
    </main>
  );
}
