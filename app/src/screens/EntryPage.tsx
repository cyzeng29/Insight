import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import { entryDate } from '../core/journal.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { BackIcon } from '../ui/icons.tsx';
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
      <header className="bar">
        <button className="icon-button" aria-label="Back" onClick={nav.back}>
          <BackIcon />
        </button>
        <button className="button quiet" onClick={() => nav.open({ name: 'edit', entryId })}>
          Edit
        </button>
      </header>
      <Notebook
        label="Entry"
        heading={formatDate(entryDate(entry), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        question={question?.text}
      >
        <p className="written">{entry.text}</p>
      </Notebook>
      <button className="button danger" onClick={confirm.open}>
        Delete entry
      </button>
      <Confirm control={confirm} title="Delete this entry?" action="Delete" onConfirm={() => run(remove, 'This could not be deleted. Please try again.')}>
        This cannot be undone.
      </Confirm>
    </main>
  );
}
