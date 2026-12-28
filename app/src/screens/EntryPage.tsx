import { useState } from 'react';
import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { entryDate } from '../core/journal.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { Notebook } from '../ui/Notebook.tsx';
import { Similar, useSimilar, Written } from '../ui/Similar.tsx';

export function EntryPage({ entryId }: { entryId: string }) {
  const { journal, questions, widget } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [data] = useLoad(async () => {
    const entry = await journal.get(entryId);
    if (!entry) return null;
    return { entry, question: entry.questionId ? await questions.get(entry.questionId) : null };
  }, [entryId]);
  const similar = useSimilar(data?.entry);
  const [front, setFront] = useState(0);
  if (!data) return null;
  const { entry, question } = data;

  async function remove() {
    await journal.remove(entry.id);
    void widget.update();
    nav.say('Entry deleted');
    nav.back();
  }

  return (
    <main className="screen plain">
      <PageBar label="Journal">
        <button className="button quiet" onClick={() => nav.open({ name: 'edit', entryId })}>
          Edit
        </button>
      </PageBar>
      <h1 className="hidden">Entry</h1>
      <Notebook
        label="Entry"
        heading={formatDate(entryDate(entry), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        question={question?.text}
      >
        <p className="written">
          <Written entry={entry} lit={similar[front]?.here ?? []} />
        </p>
      </Notebook>
      <Similar found={similar} front={front} onFront={setFront} />
      <button className="button danger" onClick={confirm.open}>
        Delete entry
      </button>
      <Confirm control={confirm} title="Delete this entry?" action="Delete" onConfirm={() => run(remove, 'This could not be deleted. Please try again.')}>
        This cannot be undone.
      </Confirm>
    </main>
  );
}
