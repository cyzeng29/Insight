import { useRef, useState } from 'react';
import { useAction, useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { goalName, PERIOD_NAMES, type LifeItem } from '../core/life.ts';
import { cairnStones, keptUp, objectFor, objectsLine, trackCount, type Kind } from '../core/objects.ts';
import { PlusIcon } from '../ui/icons.tsx';
import { Headline } from '../ui/Notebook.tsx';
import { Cairn, Shelf, Track } from '../ui/Objects.tsx';
import { PageBar } from '../ui/PageBar.tsx';

const OBJECTS = { track: Track, shelf: Shelf, cairn: Cairn };
const ORDER: Kind[] = ['track', 'shelf', 'cairn'];

/** Everything the user keeps doing, as things that fill up. No gap is ever pointed out. */
export function ResolutionsPage() {
  const { life, settings } = useApp();
  const nav = useNav();
  const today = useDate();
  const { run } = useAction();
  const [data, reload] = useLoad(
    async () => ({ items: keptUp(await life.list()), quiet: (await settings.get('supportDate')) === today }),
    [today, nav.changes],
  );
  useOnReturn(reload);
  /** What was counted last. The number tells two in a row apart. */
  const [added, setAdded] = useState<{ id: string; turn: number }>();
  const turn = useRef(0);
  if (!data) return null;
  const items = [...data.items].sort((a, b) => ORDER.indexOf(objectFor(a)) - ORDER.indexOf(objectFor(b)));

  async function count(item: LifeItem) {
    const undo = await life.record(item.id);
    nav.say(`${item.title}: counted`, undo, true);
    await reload();
    setAdded({ id: item.id, turn: ++turn.current });
  }

  return (
    <main className="screen plain">
      <PageBar label="Life · Resolutions" />
      <Headline {...(data.quiet ? { lead: 'Your', accent: 'resolutions.' } : objectsLine(items))} tone="work" />
      {items.length === 0 && (
        <>
          <p className="muted">Things you want to keep doing, such as running twice a week or reading 12 books a year, take shape here.</p>
          <button className="button" onClick={() => nav.open({ name: 'life-item' })}>
            Add one
          </button>
        </>
      )}
      <ul className="objects">
        {items.map((item) => {
          const kind = objectFor(item);
          const Thing = OBJECTS[kind];
          const fresh = added?.id === item.id && !data.quiet;
          const { count: goal, period } = item.target!;
          const line = `${item.progress} of ${goal} ${PERIOD_NAMES[period]}`;
          const { done, of, weeks, extra } = trackCount(item, today);
          const each = kind === 'cairn' ? cairnStones(item).each : 1;
          return (
            <li key={item.id} className={`object is-${kind}`}>
              <button
                className="object-thing"
                aria-label={`${goalName(item.title, item.target!)}. ${line}${kind === 'track' && weeks > 1 ? `, ${done} of ${of} in ${weeks} weeks` : ''}`}
                onClick={() => nav.open({ name: 'life-item', itemId: item.id })}
              >
                <Thing key={fresh ? added.turn : 0} item={item} today={today} added={fresh} />
              </button>
              <div className="object-words">
                <p>
                  <b>{goalName(item.title, item.target!)}</b>
                  <span className="muted small">
                    {line}
                    {kind === 'track' && extra > 0 && ` · ${extra} on top`}
                    {each > 1 && ` · one stone is ${each} times`}
                  </span>
                </p>
                <button className="icon-button round life" aria-label={`Count ${item.title} once`} onClick={() => run(() => count(item))}>
                  <PlusIcon />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
