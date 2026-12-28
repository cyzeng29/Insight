import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formatDate } from '../core/dates.ts';
import { change, says, type Moment, type Wave } from '../core/wave.ts';
import { dustState, watchDust } from './dust.ts';
import { WaveEngine } from './waveEngine.ts';

interface Props {
  wave: Wave;
  onOpen: (entryId: string) => void;
}

const day = (date: string, wave: Wave) => {
  const other = wave.moments[0]!.date.slice(0, 4) !== wave.moments.at(-1)!.date.slice(0, 4);
  return formatDate(date, { month: 'short', day: 'numeric', ...(other ? { year: 'numeric' } : {}) });
};
/** It rises only the first time, and not whenever the tab is opened. */
let risen = false;

/** The whole journal as one wave. It is high where the writing changed the most. */
export function WavePanel({ wave, onOpen }: Props) {
  const { moments, peaks, calm } = wave;
  const [asList, setAsList] = useState(false);
  const [picked, setPicked] = useState<string>();
  const { coming, landed } = useSyncExternalStore(watchDust, dustState);
  const newest = moments.at(-1)!;
  const arriving = newest.entries.some(({ id }) => id === coming);
  const chosen = moments.find(({ date }) => date === picked) ?? peaks[0] ?? newest;
  const index = moments.indexOf(chosen);

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const engine = useRef<WaveEngine>(null);
  const open = ({ main }: Moment) => onOpen(main.id);
  const act = useRef({ choose: (_: number) => {}, open: (_: number) => {} });
  act.current = { choose: (i) => setPicked(moments[i]!.date), open: (i) => open(moments[i]!) };

  useLayoutEffect(() => {
    if (asList) return;
    const one = new WaveEngine({
      stage: stage.current!, canvas: canvas.current!, mark: mark.current!, names: names.current!,
      onChoose: (i) => act.current.choose(i), onOpen: (i) => act.current.open(i),
    });
    engine.current = one;
    return () => {
      one.end();
      engine.current = null;
    };
  }, [asList]);
  useLayoutEffect(() => {
    engine.current?.show(wave, index, { grow: !risen && !arriving, waiting: arriving });
    risen = true;
  }, [wave, asList]);
  useLayoutEffect(() => engine.current?.choose(index), [index]);
  // A page that was just written becomes the newest part, and is the one that is shown.
  useEffect(() => {
    if (coming) return;
    engine.current?.land();
    if (landed && newest.entries.some(({ id }) => id === landed)) setPicked(newest.date);
  }, [coming, landed, newest]);

  return (
    <section className="glass wave" aria-labelledby="wave">
      <header>
        <h2 id="wave">Your writing</h2>
        <button className="soft-link" onClick={() => setAsList(!asList)}>
          {asList ? 'Wave' : 'List'}
        </button>
      </header>
      <p className="muted small">{calm ? 'This wave grows as you write.' : 'Peaks are big changes in how it sounds.'}</p>
      {asList ? (
        <List wave={wave} onOpen={open} />
      ) : (
        <>
          <div ref={stage} className="wave-stage" data-newest={newest.entries.map(({ id }) => id).join(' ')}>
            <canvas ref={canvas} aria-hidden="true" />
            <i ref={mark} className="wave-mark" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={moments.length - 1}
              value={index}
              aria-label="How your writing sounds, day by day"
              aria-valuetext={`${formatDate(chosen.date, { month: 'long', day: 'numeric' })}, ${says(chosen, calm).toLowerCase()}`}
              onChange={(event) => act.current.choose(Number(event.target.value))}
            />
            <div ref={names} className="wave-names">
              {peaks.map((peak) => (
                <button key={peak.date} aria-pressed={peak === chosen} onClick={() => (peak === chosen ? open(peak) : setPicked(peak.date))}>
                  <b>{day(peak.date, wave)}</b>
                  {change(peak)}
                </button>
              ))}
            </div>
          </div>
          <div className="wave-scale">
            <span>{day(moments[0]!.date, wave)}</span>
            {!calm && (
              <span className="wave-legend">
                heavier <i aria-hidden="true" /> lighter
              </span>
            )}
            <span>Today</span>
          </div>
          <Reading moment={chosen} wave={wave} onOpen={() => open(chosen)} />
        </>
      )}
    </section>
  );
}

/** What the chosen day says, in words. It opens the entry. */
function Reading({ moment, wave, onOpen }: { moment: Moment; wave: Wave; onOpen: () => void }) {
  return (
    <button className="wave-day" onClick={onOpen}>
      <span className="eyebrow">{formatDate(moment.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
      <span>{says(moment, wave.calm)}</span>
      <span className="wave-words">{moment.words.length > 0 && !wave.calm ? moment.words.join(', ') : moment.main.text}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}

const AT_ONCE = 12;

function List({ wave, onOpen }: { wave: Wave; onOpen: (moment: Moment) => void }) {
  const [many, setMany] = useState(AT_ONCE);
  const all = [...wave.moments].reverse();
  return (
    <>
      <ol className="wave-list">
        {all.slice(0, many).map((moment) => (
          <li key={moment.date}>
            <Reading moment={moment} wave={wave} onOpen={() => onOpen(moment)} />
          </li>
        ))}
      </ol>
      {all.length > many && (
        <button className="soft-link" onClick={() => setMany(many + 40)}>
          Show more
        </button>
      )}
    </>
  );
}
