import { useAction, useApp, useLoad, useNav } from '../app.ts';
import { formatDate, localDate } from '../core/dates.ts';
import { entryDate } from '../core/journal.ts';
import { mayShow } from '../core/patterns.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Echoes, Followable } from '../ui/Echoes.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { Notebook } from '../ui/Notebook.tsx';
import { PressedDay } from '../ui/PressedFlower.tsx';
import { ThenAndNow } from './ThenAndNow.tsx';

export function EntryPage({ entryId }: { entryId: string }) {
  const { clock, journal, questions, ratings, settings, widget } = useApp();
  const nav = useNav();
  const confirm = useConfirm();
  const { run } = useAction();
  const [data] = useLoad(async () => {
    const entry = await journal.get(entryId);
    if (!entry) return null;
    const support = (await settings.get('supportDate')) === localDate(clock());
    return {
      entry,
      question: entry.questionId ? await questions.get(entry.questionId) : null,
      other: await questions.otherAnswer(entry),
      measures: await ratings.measures(),
      // Nothing is added to a hard page, or on a hard day.
      values: support || !mayShow(entry) ? new Map<string, number>() : await ratings.on(entryDate(entry)),
    };
  }, [entryId]);
  if (!data) return null;
  const { entry, question, other, measures, values } = data;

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
        heading={other ? 'Then and now' : formatDate(entryDate(entry), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        question={question?.text}
      >
        <ThenAndNow entry={entry} other={other}>
          <p className="written">
            <Followable entry={entry} />
          </p>
        </ThenAndNow>
        <PressedDay measures={measures} values={values} date={entryDate(entry)} />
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
