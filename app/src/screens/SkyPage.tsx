import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { daysBetween, formatDate, toDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import { forPictures, phrase, themes as findThemes } from '../core/patterns.ts';
import type { Measure } from '../core/ratings.ts';
import { alongScale, alongTime, aroundThemes, countWords, FEWEST_DAYS, FEWEST_RATED, type Arrangement, type Gathering, type Size, type Speck } from '../core/sky.ts';
import { CloseIcon } from '../ui/icons.tsx';
import { PageBar } from '../ui/PageBar.tsx';
import { isLight, mix, SkyEngine, themeColors, type Color } from '../ui/skyEngine.ts';

/** More words than this do not fit around each other on a phone. */
const MOST_THEMES = 8;
const DAY = 86_400_000;
const shortDate = (date: string) => formatDate(date, { month: 'short', day: 'numeric' });
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** A theme, and how it reads in a sentence. */
interface Word extends Gathering {
  id: string;
  about: string;
}

interface Sky {
  /** Oldest first, without those flagged for care. */
  entries: Entry[];
  /** Whether anything was written that is not shown. */
  kept: boolean;
  specks: Speck[];
  themes: Word[];
  /** Only those that were rated at least once. */
  measures: Measure[];
  /** By measure, then by date. */
  ratings: Map<string, Map<string, number>>;
}

/** The journal as particles: every entry is a small moon of dust. */
export function SkyPage() {
  const { journal, ratings } = useApp();
  const nav = useNav();
  const today = useDate();
  const [sky] = useLoad(async (): Promise<Sky> => {
    const all = await journal.list();
    const entries = (await forPictures(all)).reverse();
    entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const place = new Map(entries.map(({ id }, i) => [id, i]));
    const byMeasure = new Map<string, Map<string, number>>();
    for (const { measureId, date, value } of await ratings.between()) {
      byMeasure.set(measureId, (byMeasure.get(measureId) ?? new Map()).set(date, value));
    }
    return {
      entries,
      kept: all.length > entries.length,
      specks: entries.map(({ id, date, text }) => ({ id, day: daysBetween(entries[0]!.date, date), words: countWords(text) })),
      themes: findThemes(entries, MOST_THEMES).map((theme) => ({
        id: theme.id,
        label: theme.label,
        about: phrase(theme, entries),
        entries: theme.entryIds.flatMap((id) => place.get(id) ?? []).sort((a, b) => a - b),
      })).filter((theme) => theme.entries.length > 0),
      measures: (await ratings.measures()).filter(({ id }) => byMeasure.has(id)),
      ratings: byMeasure,
    };
  }, [nav.changes]);

  if (!sky) return null;
  if (sky.entries.length === 0) {
    return (
      <main className="screen plain">
        <PageBar label="Sky" />
        <h1>{sky.kept ? 'Your sky' : 'Still dark'}</h1>
        <p className="muted">
          {sky.kept ? 'There is nothing to draw here yet. Everything you wrote is in your journal.' : 'Every entry you write becomes a small moon here. The more you write, the fuller it is.'}
        </p>
      </main>
    );
  }
  return <Picture sky={sky} today={today} />;
}

function Picture({ sky, today }: { sky: Sky; today: string }) {
  const { entries, specks, themes, measures } = sky;
  const nav = useNav();
  const first = entries[0]!.date;
  const last = Math.max(0, daysBetween(first, today), specks.at(-1)!.day);

  const [by, setBy] = useState('time');
  const [day, setDay] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  /** By id: an entry that was opened from here can be deleted there, and then the positions shift. */
  const [chosenId, setChosenId] = useState<string | null>(null);
  const place = chosenId === null ? -1 : entries.findIndex(({ id }) => id === chosenId);
  const chosen = place < 0 ? null : place;
  /** The theme that stands out. */
  const [wordLabel, setWordLabel] = useState<string | null>(null);
  const found = wordLabel === null ? -1 : themes.findIndex(({ label }) => label === wordLabel);
  const word = found < 0 ? null : found;
  const [asList, setAsList] = useState(false);
  const [size, setSize] = useState<Size>();
  const measure = measures.find(({ id }) => id === by);
  const rated = measure && sky.ratings.get(measure.id)!;
  const average = rated && rated.size >= FEWEST_RATED ? [...rated.values()].reduce((a, b) => a + b, 0) / rated.size : null;

  const page = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLCanvasElement>(null);
  const grains = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLSpanElement>(null);
  const slip = useRef<HTMLElement>(null);
  const engine = useRef<SkyEngine>(null);
  /** The engine outlives a change of the journal. */
  const latest = useRef(sky);
  latest.current = sky;
  const drawn = useRef<{ by: string; specks: Speck[] }>(null);

  const arrangement = useMemo((): Arrangement | null => {
    if (!size) return null;
    if (measure) {
      const values = entries.map(({ date }) => rated!.get(date) ?? null);
      return alongScale(specks, { low: measure.low, high: measure.high, values, average }, themes, size, last);
    }
    if (by === 'themes') return aroundThemes(specks, themes, last, size);
    return alongTime(specks, last, size, monthMarks(first, last));
  }, [sky, by, size, last]);

  // The page comes back with the state it had when an entry was opened, and with a new engine.
  useLayoutEffect(() => {
    if (asList) return;
    const one = new SkyEngine({
      page: page.current!,
      stage: stage.current!,
      lines: lines.current!,
      grains: grains.current!,
      labels: labels.current!,
      sheet: sheet.current!,
      onChoose: (entry) => {
        setChosenId(entry === null ? null : latest.current.entries[entry]!.id);
        if (entry === null) setWordLabel(null);
      },
      onTheme: (theme) => {
        setChosenId(null);
        const { label } = latest.current.themes[theme]!;
        setWordLabel((now) => (now === label ? null : label));
      },
      onDay: (next) => (next === null ? (setPlaying(false), setDay(null)) : setDay(next)),
    });
    engine.current = one;
    drawn.current = null;
    const watch = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = stage.current!;
      one.measure();
      setSize((now) => (now?.width === width && now.height === height ? now : { width, height }));
    });
    watch.observe(stage.current!);
    watch.observe(page.current!);
    return () => {
      watch.disconnect();
      one.end();
      engine.current = null;
      setPlaying(false);
    };
  }, [asList]);

  useLayoutEffect(() => {
    if (!arrangement || !engine.current || asList) return;
    const before = drawn.current;
    drawn.current = { by, specks };
    if (before?.specks !== specks) engine.current.setDay(day ?? Infinity);
    engine.current.show(specks, arrangement, tintsFor(sky, measure), before && before.by !== by ? 'drift' : 'fit');
  }, [arrangement, asList]);

  useLayoutEffect(() => {
    engine.current?.light(word, word === null ? [] : (themes[word]?.entries ?? []));
  }, [word, arrangement, asList]);
  useLayoutEffect(() => {
    engine.current?.choose(chosen, slip.current);
  }, [chosen, arrangement, asList]);

  function moveTo(next: number) {
    engine.current?.pause();
    setPlaying(false);
    setChosenId(null);
    setDay(next >= last ? null : next);
    engine.current?.setDay(next >= last ? Infinity : next);
  }
  function play() {
    if (playing) {
      engine.current?.pause();
      return setPlaying(false);
    }
    const from = day === null ? -1 : day;
    setChosenId(null);
    setPlaying(true);
    setDay(Math.max(0, from));
    engine.current?.play(from, last, Math.min(16, Math.max(3, entries.length * 0.24)) * ((last - from) / (last + 1)));
  }
  function arrange(next: string) {
    setChosenId(null);
    setBy(next);
  }

  const lit = word === null ? undefined : themes[word];
  const until = day === null ? entries.length : specks.filter((speck) => speck.day <= day).length;
  const open = (entry: number) => nav.open({ name: 'entry', entryId: entries[entry]!.id });
  const chips = [{ id: 'time', name: 'Time' }, { id: 'themes', name: 'Themes' }, ...measures];
  return (
    <main className={asList ? 'screen plain sky' : 'screen plain sky picture'} ref={page}>
      <canvas ref={lines} className="sky-layer" aria-hidden="true" hidden={asList} />
      <canvas ref={grains} className="sky-layer" aria-hidden="true" hidden={asList} />
      <PageBar label="Sky">
        <button className="button quiet" onClick={() => (setChosenId(null), setAsList(!asList))}>
          {asList ? 'Picture' : 'List'}
        </button>
      </PageBar>
      <h1 className="headline">{measure ? <>{measure.name}, <em className="work">entry by entry.</em></> : by === 'themes' ? <>What <em className="work">keeps coming back.</em></> : <>{count(until, 'entry', 'entries')}, <em className="work">one thread.</em></>}</h1>
      <div className="sky-chips" role="group" aria-label="Arrange by">
        {chips.map(({ id, name }) => (
          <button key={id} aria-pressed={by === id} onClick={(event) => (arrange(id), event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }))}>
            {id !== 'time' && id !== 'themes' && <i style={{ background: `var(--m${measures.find((one) => one.id === id)!.slot})` }} />}
            {name}
          </button>
        ))}
      </div>
      {asList ? (
        <List sky={sky} by={by} measure={measure} onOpen={open} />
      ) : (
        <>
          <p className="muted small sky-says">
            {lit ? wordSays(sky, lit, measure, average) : captionFor({ by, themes, measure, average, entries })}{' '}
            {lit && (
              <button className="sky-follow" onClick={() => nav.open({ name: 'word', theme: lit.id, measureId: measure?.id })}>
                Follow “{lit.label}”
              </button>
            )}
          </p>
          <div ref={stage} className="sky-stage" role="img" aria-label={summary(sky, by, measure, average, today)}>
            <div ref={labels} className="sky-labels" aria-hidden="true">
              {arrangement?.labels.map(({ text, kind, size }, i) => (
                <span key={`${by} ${i}`} className={kind} style={size ? { fontSize: size } : undefined}>
                  {text}
                </span>
              ))}
            </div>
          </div>
          <Scrubber specks={specks} first={first} last={last} day={day ?? last} count={until} playing={playing} sheet={sheet} onDay={moveTo} onPlay={play} />
          {chosen !== null && entries[chosen] && (
            <Slip key={chosen} entry={entries[chosen]} sky={sky} slip={slip} onOpen={() => open(chosen)} onClose={() => setChosenId(null)} />
          )}
        </>
      )}
    </main>
  );
}

/** The first day of each month, or of each year for a long journal. */
function monthMarks(first: string, last: number): { day: number; text: string }[] {
  const marks = [{ day: 0, text: shortDate(first) }];
  const at = toDate(first);
  const [year, month] = [at.getFullYear(), at.getMonth()];
  const step = last > 1100 ? 12 : last > 400 ? 3 : 1;
  for (let i = step - (month % step); ; i += step) {
    const next = new Date(year, month + i, 1, 12);
    const day = Math.round((next.getTime() - at.getTime()) / DAY);
    if (day >= last - last * 0.04) return marks;
    if (day - marks.at(-1)!.day > last * 0.08) {
      marks.push({ day, text: next.toLocaleDateString('en-US', step === 12 ? { year: 'numeric' } : { month: 'short' }) });
    }
  }
}

function tintsFor({ specks, entries, ratings }: Sky, measure?: Measure): Color[] {
  const colors = themeColors();
  const light = isLight();
  // Dust on a dark page, ink on a light one.
  const [old, fresh] = light ? [colors('muted'), colors('ink')] : [colors('work'), colors('paper')];
  if (!measure) return specks.map((_, i) => mix(old, fresh, specks.length > 1 ? i / (specks.length - 1) : 1));
  const strong = light ? mix(colors(`m${measure.slot}`), colors('ink'), 0.25) : colors(`m${measure.slot}`);
  const weak = mix(light ? colors('bg') : colors('paper'), strong, light ? 0.6 : 0.3);
  const byDate = ratings.get(measure.id)!;
  return entries.map(({ date }) => {
    const value = byDate.get(date);
    return value === undefined ? colors('muted') : mix(weak, strong, value / 10);
  });
}

interface Told {
  by: string;
  themes: Gathering[];
  measure?: Measure;
  average: number | null;
  entries: Entry[];
}

function captionFor({ by, themes, measure, average, entries }: Told): string {
  if (measure) return `Placed by rating.${average === null ? '' : ` Dashed: your average, ${average.toFixed(1)}.`}`;
  if (by === 'themes') {
    return themes.length > 0
      ? 'Clockwise, from your first entry to now.'
      : 'No word has come back often enough yet.';
  }
  return entries.length > 1 ? 'From the middle out. Longer entries, fuller moons.' : 'Your first moon. The next one will be tied to it.';
}

/** What is known about the theme that stands out. */
function wordSays({ entries, ratings }: Sky, { about, entries: mine }: Word, measure: Measure | undefined, average: number | null): string {
  const name = about[0]!.toUpperCase() + about.slice(1);
  if (!measure) return `${name}: ${count(mine.length, 'entry', 'entries')} since ${shortDate(entries[mine[0]!]!.date)}.`;
  const byDate = ratings.get(measure.id)!;
  const values = [...new Set(mine.map((i) => entries[i]!.date))].flatMap((date) => byDate.get(date) ?? []);
  if (values.length < FEWEST_DAYS) return `${name} is on too few rated days to say more.`;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return `${name}: ${mean.toFixed(1)} on average (${values.length} days).${average === null ? '' : ` All days: ${average.toFixed(1)}.`}`;
}

/** What the picture shows, for VoiceOver. */
function summary({ entries, themes, ratings }: Sky, by: string, measure: Measure | undefined, average: number | null, today: string): string {
  const all = `${count(entries.length, 'entry', 'entries')} as small moons`;
  if (measure) {
    const byDate = ratings.get(measure.id)!;
    const rated = entries.filter(({ date }) => byDate.has(date)).length;
    return `${all}, placed by ${measure.name} from 0, ${measure.low}, to 10, ${measure.high}. ${rated} of them are from rated days.${average === null ? '' : ` Your average is ${average.toFixed(1)}.`}`;
  }
  if (by === 'themes') {
    if (themes.length === 0) return `${all}. No theme yet.`;
    return `${all}, gathered around what you write about: ${themes.map((theme) => `${theme.label}, ${theme.entries.length}`).join('; ')}.`;
  }
  return `${all} on a spiral, from ${shortDate(entries[0]!.date)} to ${shortDate(today)}.`;
}

interface ScrubberProps {
  specks: Speck[];
  first: string;
  last: number;
  day: number;
  count: number;
  playing: boolean;
  sheet: React.Ref<HTMLSpanElement>;
  onDay: (day: number) => void;
  onPlay: () => void;
}

/** All days from the first entry to now, with a sheet of paper that can be moved along them. */
function Scrubber({ specks, first, last, day, count: shown, playing, sheet, onDay, onPlay }: ScrubberProps) {
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const long = Math.max(...specks.map(({ words }) => words));
  const date = new Date(toDate(first).getTime() + day * DAY);
  const text = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  function follow(event: PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointermove' && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { left, width } = event.currentTarget.getBoundingClientRect();
    onDay(Math.round(Math.max(0, Math.min(1, (event.clientX - left) / width)) * last));
  }
  if (last === 0) return <span ref={sheet} className="sky-sheet alone" />;
  return (
    <div className="sky-time">
      {!still && (
        <button className="icon-button" aria-label={playing ? 'Pause' : 'Watch it grow'} onClick={onPlay}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 4.8v14.4L19.5 12z" />}
          </svg>
        </button>
      )}
      <div className="sky-days" onPointerDown={follow} onPointerMove={follow} style={{ '--at': day / last } as CSSProperties}>
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" strokeWidth={Math.max(0.35, Math.min(2, 130 / specks.length))} aria-hidden="true">
          {specks.map(({ id, day: at, words }) => {
            const tall = 3 + 13 * Math.sqrt(words / long);
            return <path key={id} className={at <= day ? 'past' : undefined} d={`M ${(at / last) * 100} ${10 - tall / 2} v ${tall}`} />;
          })}
        </svg>
        <span ref={sheet} className="sky-sheet" />
        <input
          type="range"
          min={0}
          max={last}
          value={day}
          aria-label="Until"
          aria-valuetext={`${text}, ${count(shown, 'entry', 'entries')}`}
          onChange={(event) => onDay(Number(event.target.value))}
        />
      </div>
      <p className="small muted">{day >= last && !playing ? 'now' : text}</p>
    </div>
  );
}

function Slip({ entry, sky, slip, onOpen, onClose }: { entry: Entry; sky: Sky; slip: React.Ref<HTMLElement>; onOpen: () => void; onClose: () => void }) {
  return (
    <section ref={slip} className="paper sky-slip" aria-label="Entry">
      <button className="whole" onClick={onOpen}>
        <span className="eyebrow">{longDate(entry.date)}</span>
        <span className="sky-text">{entry.text}</span>
      </button>
      <RatingsOf entry={entry} sky={sky} />
      <button className="icon-button" aria-label="Close" onClick={onClose}>
        <CloseIcon />
      </button>
    </section>
  );
}

function RatingsOf({ entry, sky }: { entry: Entry; sky: Sky }) {
  const rated = sky.measures.flatMap((one) => ({ ...one, value: sky.ratings.get(one.id)!.get(entry.date) })).filter(({ value }) => value !== undefined);
  if (rated.length === 0) return null;
  return (
    <span className="sky-ratings">
      {rated.map(({ id, name, slot, value }) => (
        <span key={id}>
          <i style={{ background: `var(--m${slot})` }} />
          {name} <b>{value}</b>
        </span>
      ))}
    </span>
  );
}

const longDate = (date: string) => formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' });

/** The same entries in the same groups, as text. */
function List({ sky, by, measure, onOpen }: { sky: Sky; by: string; measure?: Measure; onOpen: (entry: number) => void }) {
  const { entries, themes, ratings } = sky;
  const all = entries.map((_, i) => i).reverse();
  const groups: { title: ReactNode; entries: number[] }[] = [];
  if (measure) {
    const byDate = ratings.get(measure.id)!;
    for (let value = 10; value >= 0; value--) groups.push({ title: `${measure.name} ${value}`, entries: all.filter((i) => byDate.get(entries[i]!.date) === value) });
    groups.push({ title: 'Not rated', entries: all.filter((i) => !byDate.has(entries[i]!.date)) });
  } else if (by === 'themes' && themes.length > 0) {
    const used = new Set(themes.flatMap((theme) => theme.entries));
    for (const theme of themes) groups.push({ title: <em>{theme.label}</em>, entries: [...theme.entries].reverse() });
    groups.push({ title: 'Everything else', entries: all.filter((i) => !used.has(i)) });
  } else groups.push({ title: 'Newest first', entries: all });
  return groups
    .filter((group) => group.entries.length > 0)
    .map((group, k) => (
      <section key={k} className="sky-list">
        <h2>
          {group.title} <span className="muted small">{count(group.entries.length, 'entry', 'entries')}</span>
        </h2>
        {group.entries.map((i) => (
          <button key={i} className="entry-row" onClick={() => onOpen(i)}>
            <span className="eyebrow">{longDate(entries[i]!.date)}</span>
            <p>{entries[i]!.text}</p>
          </button>
        ))}
      </section>
    ));
}
