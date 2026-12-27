import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { entryDate } from '../core/journal.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Echoes, Followable } from '../ui/Echoes.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { Notebook } from '../ui/Notebook.tsx';

export function EntryPage({ entryId }: { entryId: string }) {
  const { journal, questions, widget } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [data] = useLoad(async () => {
    const entry = await journal.get(entryId);
    return entry && { entry, question: entry.questionId ? await questions.get(entry.questionId) : null };
  }, [entryId]);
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
          <Followable entry={entry} />
        </p>
      </Notebook>
      <Echoes entry={entry} />
      <button className="button danger" onClick={confirm.open}>
        Delete entry
      </button>
      <Confirm control={confirm} title="Delete this entry?" action="Delete" onConfirm={() => run(remove, 'This could not be deleted. Please try again.')}>
        This cannot be undone.
      </Confirm>
    </main>
  );
}
