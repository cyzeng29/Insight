import { showSavedTheme, useAction, useApp, useNav } from '../app.ts';
import { canShare } from '../platform/device.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { Group } from '../ui/Rows.tsx';
import { fill, startEmpty } from './start.ts';

/** The last group of the settings, in lab builds only. */
export default function LabSettings() {
  const { clock, db, settings, widget } = useApp();
  const nav = useNav();
  const { run } = useAction();
  const sample = useConfirm();
  const empty = useConfirm();

  async function change(work: Promise<void>) {
    await work;
    await widget.update();
    await showSavedTheme(settings);
    nav.refresh();
  }
  async function useSample() {
    await change(fill(db, clock()));
    nav.tab('today');
  }
  async function useNothing() {
    await change(startEmpty(db));
    nav.restart();
  }

  return (
    <Group
      title="Lab"
      note={
        <>
          This is a copy for trying things out, with its own data. It never uses a server. Your plans are
          read on this device. With the made-up data, the questions were written in advance. Without it, there are none.
          {!canShare && ' This page may forget what you change when you close it.'}
        </>
      }
    >
      <button className="row" onClick={sample.open}>
        Start again with made-up data
      </button>
      <button className="row" onClick={empty.open}>
        Start empty
      </button>
      <Confirm control={sample} title="Use the made-up data?" action="Replace everything here" onConfirm={() => run(useSample)}>
        Ten made-up weeks replace everything in this copy, also what you wrote in it.
      </Confirm>
      <Confirm control={empty} title="Start empty?" action="Remove everything here" onConfirm={() => run(useNothing)}>
        This removes everything in this copy, also what you wrote in it.
      </Confirm>
    </Group>
  );
}
