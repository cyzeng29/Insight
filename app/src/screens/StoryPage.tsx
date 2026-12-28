import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useApp, useLoad, useNav } from '../app.ts';
import { addDays, localDate } from '../core/dates.ts';
import { moonPath } from '../core/moons.ts';
import { readAhead } from '../core/patterns.ts';
import { dayPlan, weekDates } from '../core/schedule.ts';
import { tellWeek, type Panel, type Story } from '../core/story.ts';
import { useLanding } from '../ui/focus.ts';
import { CloseIcon } from '../ui/icons.tsx';
import { EndPanel, FlowerPanel, LinePanel, WheelPanel, WordPanel, type Draw } from '../ui/StoryPanels.tsx';

/** The story of a week: a few pictures, one after the other. */
export function StoryPage({ monday }: { monday: string }) {
  const { agenda, clock, journal, ratings } = useApp();
  const nav = useNav();
  const [story] = useLoad(async () => {
    const entries = await journal.list();
    await readAhead(entries);
    const now = clock();
    const all = await agenda.between(monday, addDays(monday, 6));
    return tellWeek({
      monday,
      today: localDate(now),
      minutes: now.getHours() * 60 + now.getMinutes(),
      entries,
      measures: await ratings.measures(),
      ratings: await ratings.between(),
      plans: new Map(weekDates(monday).map((date) => [date, dayPlan(all, date)])),
    });
  }, [monday, nav.changes]);
  // Its pages can be gone by now.
  useEffect(() => {
    if (story?.panels.length === 0) nav.back();
  }, [story]);
  return story?.panels.length ? <Player story={story} /> : null;
}

/** A finger that rests this long holds the picture. */
const HOLD = 220;
const FAR = 110;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function Player({ story: { panels, quiet } }: { story: Story }) {
  const nav = useNav();
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const index = Math.min(at, panels.length - 1);
  const panel = panels[index]!;
  const last = index === panels.length - 1;

  const page = useRef<HTMLElement>(null);
  const moons = useRef<SVGSVGElement>(null);
  const draw = useRef<Draw | null>(null);
  /** Seconds into this picture. */
  const time = useRef(0);
  const held = useRef(false);
  /** With the keyboard or VoiceOver, the next picture waits until it is asked for. */
  const byHand = useRef(false);
  const finger = useRef<{ x: number; y: number; at: number; way: '' | 'down' | 'side' } | null>(null);
  const handled = useRef(false);
  useLanding();

  const part = () => (still() ? 1 : Math.min(1, time.current / panel.moving));
  function go(next: number) {
    if (next >= panels.length) return;
    time.current = 0;
    if (next === index || next < 0) return show();
    setAt(next);
  }
  function show() {
    draw.current?.(part());
    const played = still() ? 1 : Math.min(1, time.current / panel.seconds);
    moons.current?.querySelectorAll('path').forEach((moon, i) => moon.setAttribute('d', moonPath(4, i < index ? 1 : i > index ? 0 : Math.max(0.12, played))));
  }

  // One clock for the picture, the moons at the top and the way to the next picture. It stops when nothing moves.
  useLayoutEffect(() => {
    show();
    if (paused || still()) return;
    let frame = 0;
    let before = 0;
    const step = (now: number) => {
      const passed = before && !held.current ? Math.min(0.05, (now - before) / 1000) : 0;
      before = now;
      time.current += passed;
      if (passed > 0) show();
      if (time.current >= panel.seconds) {
        if (!last && !byHand.current) go(index + 1);
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [index, paused, panels]);

  // Fingers: a tap goes on, holding stops the time, down closes.

  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    handled.current = false;
    finger.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, way: '' };
    held.current = true;
  }
  function move(event: PointerEvent) {
    const from = finger.current;
    if (!from) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    if (!from.way && Math.hypot(dx, dy) > 10) {
      from.way = dy > Math.abs(dx) ? 'down' : 'side';
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (from.way !== 'down') return;
    const away = Math.max(0, dy);
    page.current!.style.transition = 'none';
    page.current!.style.transform = `translateY(${away}px) scale(${1 - Math.min(0.08, away / 4000)})`;
    page.current!.style.opacity = `${1 - Math.min(0.6, away / 500)}`;
  }
  function up(event: PointerEvent) {
    const from = finger.current;
    finger.current = null;
    held.current = false;
    if (!from) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    handled.current = from.way !== '' || event.timeStamp - from.at > HOLD;
    if (from.way === 'side' && event.type === 'pointerup' && Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
    if (from.way !== 'down') return;
    if (dy > FAR && event.type === 'pointerup') return nav.back();
    page.current!.removeAttribute('style');
  }
  function tap(next: number, pointed: boolean) {
    if (handled.current) return void (handled.current = false);
    if (!pointed) byHand.current = true;
    go(next);
  }
  // The title that had the focus goes with its picture, so the keys are heard everywhere.
  useEffect(() => {
    function key(event: KeyboardEvent) {
      byHand.current = true;
      if (event.key === 'Escape') nav.back();
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (step) go(index + step);
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  const { lead, accent } = panel.line;
  const words = (
    <h1 key={index} className="headline">
      {lead} <em className="work">{accent}</em>
    </h1>
  );
  return (
    <main ref={page} className={quiet ? 'story is-quiet' : 'story'}>
      <header className="bar">
        <button className="icon-button round" aria-label="Close" onClick={nav.back}>
          <CloseIcon />
        </button>
        <svg ref={moons} className="story-moons" viewBox={`0 0 ${panels.length * 16} 10`} width={panels.length * 16} role="img" aria-label={`${index + 1} of ${panels.length}`}>
          {panels.map((_, i) => (
            <g key={i} transform={`translate(${i * 16 + 8} 5)`}>
              <circle r="4" />
              <path />
            </g>
          ))}
        </svg>
        {!still() && !last && (
          <button className="icon-button" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              {paused ? <path d="M8 4.8v14.4L19.5 12z" /> : <path d="M7.5 6h3v12h-3zM13.5 6h3v12h-3z" />}
            </svg>
          </button>
        )}
      </header>
      <div className="story-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(event) => event.preventDefault()}>
        <p className="hidden" role="status">{`${lead} ${accent} ${panel.detail} ${says(panel)}`}</p>
        <button className="story-tap back" aria-label="Back" aria-disabled={index === 0} onClick={(event) => tap(index - 1, event.detail > 0)} />
        <button className="story-tap" aria-label="Next" aria-disabled={last} onClick={(event) => tap(index + 1, event.detail > 0)} />
        <section key={index} className="story-panel">
          {panel.kind !== 'end' && words}
          <div className="story-picture">
            {panel.kind === 'wheel' && <WheelPanel panel={panel} stage={draw} part={part} />}
            {panel.kind === 'flower' && <FlowerPanel panel={panel} stage={draw} part={part} />}
            {panel.kind === 'word' && <WordPanel panel={panel} stage={draw} part={part} />}
            {panel.kind === 'line' && (
              <LinePanel panel={panel} stage={draw} part={part}>
                <p className="muted small">{panel.detail}</p>
              </LinePanel>
            )}
            {panel.kind === 'end' && (
              <EndPanel stage={draw} part={part}>
                {words}
              </EndPanel>
            )}
          </div>
          {panel.kind === 'line' ? (
            <button className="soft-link" onClick={() => nav.open({ name: 'entry', entryId: panel.entryId })}>
              Open the page
            </button>
          ) : panel.kind === 'end' ? (
            <button className={quiet ? 'button quiet' : 'button'} onClick={() => nav.swap({ name: 'write', about: 'the week', ask: quiet ? undefined : `${lead} ${accent}`, then: 'journal' })}>
              Write about it
            </button>
          ) : (
            <p className="muted story-detail">{panel.detail}</p>
          )}
        </section>
      </div>
    </main>
  );
}

/** What a picture shows beyond its words, for VoiceOver. */
function says(panel: Panel): string {
  if (panel.kind === 'word') return `“${panel.word}”`;
  if (panel.kind === 'line') return `“${panel.text}”`;
  if (panel.kind !== 'flower') return '';
  const { measures, shapes } = panel;
  return measures.map(({ id, name }) => `${name}: ${shapes.map(({ values }) => values.get(id) ?? 'not rated').join(', ')}.`).join(' ');
}
