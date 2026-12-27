import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { formatDate } from '../core/dates.ts';
import { moonPath } from '../core/moons.ts';
import { chance, moonGrain, smoothstep } from '../core/sky.ts';
import { penStrokes, penTime, shapeAt, turned, type Panel } from '../core/story.ts';
import { angleOf, color, HUB, place, PETAL, STEP } from './Flower.tsx';
import { paintRecord, penFor, RECORD, recordColors } from './record.ts';
import { ink } from './skyEngine.ts';

/** Draws a picture as it is after this part of its time, from 0 to 1. So it can be paused, and shown at its end at once. */
export type Draw = (part: number) => void;

interface Props<K extends Panel['kind']> {
  panel: Extract<Panel, { kind: K }>;
  /** Where the page finds the drawing of the picture in front. */
  stage: RefObject<Draw | null>;
  part: () => number;
}

/** Hands the drawing to the page, and draws again for another size of the screen. */
function useDraw(stage: RefObject<Draw | null>, part: () => number, draw: Draw, ready: unknown = true) {
  useLayoutEffect(() => {
    stage.current = draw;
    draw(part());
    const again = () => draw(part());
    addEventListener('resize', again);
    return () => {
      removeEventListener('resize', again);
      stage.current = null;
    };
  }, [ready]);
}

const shortDay = (date: string) => formatDate(date, { weekday: 'short' });

/** The week on the wheel. */
export function WheelPanel({ panel: { turns }, stage, part }: Props<'wheel'>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const name = useRef<HTMLParagraphElement>(null);
  useDraw(stage, part, (now) => {
    const at = now >= 1 ? 7 : turned(now);
    paintRecord(penFor(canvas.current!, RECORD.size), turns, at, recordColors());
    const { date } = turns[Math.min(6, Math.floor(at))]!;
    const [big, small] = at >= 7 ? ['Week', `${formatDate(turns[0]!.date, { month: 'short', day: 'numeric' })} – ${formatDate(turns[6]!.date, { day: 'numeric' })}`] : [shortDay(date), formatDate(date, { month: 'short', day: 'numeric' })];
    const [first, second] = name.current!.children;
    if (first!.textContent !== big) [first!.textContent, second!.textContent] = [big, small];
  });
  const kinds = new Set(turns.flatMap(({ blocks }) => blocks.map(({ kind }) => kind)));
  return (
    <>
      <div className="story-record">
        <canvas ref={canvas} />
        <p ref={name}>
          <b />
          <span />
        </p>
      </div>
      <ul className="story-key">
        {(['work', 'life', 'phone'] as const).filter((kind) => kinds.has(kind)).map((kind) => (
          <li key={kind}>
            <i className={kind} /> {{ work: 'Work', life: 'Life', phone: 'Calendar' }[kind]}
          </li>
        ))}
        {turns.some(({ pages }) => pages.length > 0) && (
          <li>
            <i className="page" /> A page
          </li>
        )}
      </ul>
    </>
  );
}

/** The flower of the week. Every day it was leaves its outline. */
export function FlowerPanel({ panel: { measures, shapes }, stage, part }: Props<'flower'>) {
  const picture = useRef<SVGSVGElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const day = useRef<HTMLParagraphElement>(null);
  const petal = (id: string, i: number, at: number) => {
    const length = Math.max(shapeAt(shapes, id, at), 0.001) * STEP;
    return `rotate(${angleOf(i, measures.length)}) translate(0 ${-HUB}) scale(${Math.min(30, 6 + length * 0.26)} ${length})`;
  };
  useDraw(stage, part, (now) => {
    // It opens on the first day.
    const at = Math.max(0, now * (shapes.length + 0.4) - 0.4);
    const open = smoothstep(0, 0.4 / (shapes.length + 0.4), now);
    const today = Math.min(shapes.length - 1, Math.floor(at + 0.28));
    picture.current!.querySelectorAll('.story-petal').forEach((one, i) => one.setAttribute('transform', `${petal(measures[i]!.id, i, at)} scale(1 ${Math.max(0.001, open)})`));
    picture.current!.querySelectorAll<SVGElement>('.story-past').forEach((one, i) => (one.style.opacity = `${smoothstep(i + 0.5, i + 1, at)}`));
    list.current!.querySelectorAll('b').forEach((one, i) => (one.textContent = `${shapes[today]!.values.get(measures[i]!.id) ?? '–'}`));
    day.current!.querySelectorAll('span').forEach((one, i) => one.classList.toggle('is-now', i === today));
  });
  return (
    <>
      <svg ref={picture} className="story-flower" viewBox="-150 -150 300 300">
        {[HUB, HUB + 5 * STEP, HUB + 10 * STEP].map((r) => (
          <circle key={r} r={r} className="flower-line" />
        ))}
        {measures.map((measure, i) => (
          <g key={measure.id} fill={color(measure)}>
            <path className="story-petal" d={PETAL} />
            <circle {...middle(i, measures.length)} r="5" />
          </g>
        ))}
        {shapes.slice(0, -1).map(({ date }, n) => (
          <g key={date} className="story-past">
            {measures.map((measure, i) => (
              <path key={measure.id} d={PETAL} transform={petal(measure.id, i, n)} stroke={color(measure)} />
            ))}
          </g>
        ))}
      </svg>
      <p ref={day} className="story-days">
        {shapes.map(({ date }) => (
          <span key={date}>{shortDay(date)}</span>
        ))}
      </p>
      <ul ref={list} className="story-key">
        {measures.map((measure) => (
          <li key={measure.id}>
            <i style={{ background: color(measure) }} /> {measure.name} <b />
          </li>
        ))}
      </ul>
    </>
  );
}

function middle(i: number, count: number) {
  const [cx, cy] = place(angleOf(i, count), HUB);
  return { cx, cy };
}

const WORD = { width: 353, height: 330, row: 122 };
const GRAINS = 2600;

interface Dust {
  /** Where each grain comes from, where it goes, and when it leaves. */
  from: Float32Array;
  to: Float32Array;
  leave: Float32Array;
  size: number;
}

/** The word of the week. Its grains come from the days it was written on. */
export function WordPanel({ panel: { word, dates, week }, stage, part }: Props<'word'>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [dust, setDust] = useState<Dust>();
  useLayoutEffect(() => {
    let here = true;
    const lit = dates.map((date) => week.indexOf(date));
    const font = document.fonts.load('italic 400 40px Lora', word).catch(() => {});
    // Without the font after a while, it goes on with another one.
    void Promise.race([font, new Promise((done) => setTimeout(done, 800))]).then(() => here && setDust(dustFor(word, lit)));
    return () => {
      here = false;
    };
  }, []);
  useDraw(stage, part, (now) => {
    const pen = penFor(canvas.current!, WORD.width, WORD.height);
    const { at, page } = recordColors();
    pen.textAlign = 'center';
    week.forEach((date, i) => {
      const x = dayX(i);
      const lit = dates.includes(date);
      pen.beginPath();
      pen.arc(x, WORD.row, DISC, 0, 2 * Math.PI);
      pen.fillStyle = ink(at('text'), 0.09);
      pen.fill();
      pen.font = `${lit ? 600 : 400} 11px 'DM Sans', sans-serif`;
      pen.fillStyle = ink(at(lit ? 'text' : 'muted'), 1);
      pen.fillText(formatDate(date, { weekday: 'narrow' }), x, WORD.row + 32);
    });
    if (!dust) return;
    const { from, to, leave, size } = dust;
    const written = smoothstep(0.84, 1, now);
    pen.fillStyle = ink(page, 1);
    const grain = 1.5;
    for (let i = 0; i < leave.length; i++) {
      const own = Math.max(0, Math.min(1, (now * 0.95 - leave[i]!) / 0.42));
      const go = own * own * (3 - 2 * own);
      const [ax, ay, bx, by] = [from[i * 2]!, from[i * 2 + 1]!, to[i * 2]!, to[i * 2 + 1]!];
      const drift = Math.sin(own * Math.PI);
      const x = ax + (bx - ax) * go + drift * (chance(i + 0.3) - 0.5) * 90;
      const y = ay + (by - ay) * go - drift * (10 + chance(i + 0.6) * 46);
      const loose = i % 14 === 0;
      const alpha = loose ? 0.55 : 1 - written * 0.9;
      if (alpha < 0.05) continue;
      pen.globalAlpha = alpha * (own > 0 && own < 1 ? 0.8 : 1);
      pen.fillRect(x - grain / 2, y - grain / 2, grain, grain);
    }
    pen.globalAlpha = written;
    pen.font = `italic 400 ${size}px Lora, serif`;
    pen.textBaseline = 'alphabetic';
    pen.fillText(word, 0, MIDDLE);
    pen.globalAlpha = 1;
    // The days stay lit: the words are still there.
    for (const date of dates) {
      pen.globalAlpha = smoothstep(0.1, 0.5, now);
      pen.beginPath();
      pen.arc(dayX(week.indexOf(date)), WORD.row, DISC, 0, 2 * Math.PI);
      pen.fill();
    }
    pen.globalAlpha = 1;
  }, dust);
  return <canvas ref={canvas} className="story-word" />;
}

const DISC = 9;
/** The line the word stands on. */
const MIDDLE = -12;
const dayX = (i: number) => (i - 3) * 44;

function dustFor(word: string, lit: number[]): Dust {
  const paper = document.createElement('canvas');
  [paper.width, paper.height] = [WORD.width, 220];
  const pen = paper.getContext('2d', { willReadFrequently: true })!;
  const font = (size: number) => (pen.font = `italic 400 ${size}px Lora, serif`);
  font(100);
  const size = Math.min(104, (100 * (WORD.width - 24)) / pen.measureText(word).width);
  font(size);
  pen.textAlign = 'center';
  pen.fillText(word, WORD.width / 2, 140);
  const { data } = pen.getImageData(0, 0, paper.width, paper.height);
  const inside: [number, number][] = [];
  for (let y = 0; y < paper.height; y++) for (let x = 0; x < paper.width; x++) if (data[(y * paper.width + x) * 4 + 3]! > 110) inside.push([x - WORD.width / 2, y - 140 + MIDDLE]);
  const count = inside.length > 0 ? GRAINS : 0;
  const dust: Dust = { from: new Float32Array(count * 2), to: new Float32Array(count * 2), leave: new Float32Array(count), size };
  for (let i = 0; i < count; i++) {
    const turn = i % lit.length;
    const { x, y } = moonGrain(Math.floor(i / lit.length), Math.ceil(count / lit.length), turn);
    const reach = Math.min(1, 1 / Math.max(1, Math.hypot(x, y)));
    dust.from.set([dayX(lit[turn]!) + x * reach * DISC, WORD.row + y * reach * DISC], i * 2);
    const [tx, ty] = inside[Math.floor(chance(i + 3.7) * inside.length)]!;
    // A few stay around the word.
    const loose = i % 14 === 0 ? 34 : 1;
    dust.to.set([tx + (chance(i + 1.1) - 0.5) * loose * 1.6, ty + (chance(i + 2.3) - 0.5) * loose], i * 2);
    dust.leave[i] = 0.04 + (turn / lit.length) * 0.26 + chance(i + 5.5) * 0.2;
  }
  return dust;
}

/** One sentence of the user's own, being written. */
export function LinePanel({ panel: { text }, stage, part, children }: Props<'line'> & { children: ReactNode }) {
  const paper = useRef<HTMLDivElement>(null);
  const nib = useRef<SVGSVGElement>(null);
  const strokes = penStrokes(text);
  const speed = penTime(text) / (strokes.at(-1)! + 0.2);
  useDraw(stage, part, (now) => {
    // The pen comes in, writes, and leaves.
    const whole = penTime(text) + 0.6;
    const time = (now >= 1 ? whole + 9 : now * whole - 0.35) / speed;
    let last: HTMLElement | undefined;
    const letters = paper.current!.querySelectorAll<HTMLElement>('i');
    letters.forEach((letter, i) => {
      const wet = time - strokes[i]!;
      letter.style.opacity = `${Math.max(0, Math.min(1, wet / 0.09))}`;
      letter.classList.toggle('is-wet', wet > 0 && wet < 0.7);
      if (wet > 0) last = letter;
    });
    const at = last ?? letters[0]!;
    const i = [...letters].indexOf(at);
    const into = last ? Math.max(0, Math.min(1, (time - strokes[i]!) / 0.06)) : 0;
    const x = at.offsetLeft + at.offsetWidth * into;
    const lifted = at.textContent === ' ' ? 5 : 0;
    const y = at.offsetTop + at.offsetHeight * 0.72 - lifted - (last ? 4 * Math.abs(Math.sin(time * 19)) : 14);
    nib.current!.style.transform = `translate(${x}px, ${y}px)`;
    nib.current!.style.opacity = `${Math.min(1, now * 12) * (1 - smoothstep(0.95, 1, now))}`;
  });
  return (
    <div className="paper taped story-line" ref={paper}>
      <p className="question" aria-hidden="true">
        {[...text].map((letter, i) => (
          <i key={i}>{letter}</i>
        ))}
      </p>
      {children}
      <svg ref={nib} className="story-pen" viewBox="0 0 60 90" width="60" height="90" aria-hidden="true">
        <path d="M0 90 L3.5 77 L10.5 81.5 Z" />
        <path d="M3.5 77 L44 12 A4.2 4.2 0 0 1 51 16.5 L10.5 81.5 Z" />
        <path d="M33 29.6 L40 34.1" />
      </svg>
    </div>
  );
}

const MOON = 150;

/** The next moon, still dark, with something to take along. */
export function EndPanel({ stage, part, children }: Omit<Props<'end'>, 'panel'> & { children: ReactNode }) {
  const light = useRef<SVGPathElement>(null);
  useDraw(stage, part, (now) => light.current!.setAttribute('d', moonPath(MOON, 0.075 * (1 - (1 - now) ** 3))));
  return (
    <div className="story-moon">
      <svg viewBox="-158 -158 316 316" aria-hidden="true">
        <circle r={MOON + 5} />
        <circle r={MOON} />
        <path ref={light} />
      </svg>
      {children}
    </div>
  );
}

