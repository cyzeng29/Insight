import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { formatDate } from '../core/dates.ts';
import { chance, smoothstep } from '../core/grains.ts';
import { shapeAt, turned, type Panel } from '../core/story.ts';
import { paintRecord, penFor, RECORD, recordColors } from './record.ts';
import { around, Corner, Glass, Shape, Stage, Web } from './Shape.tsx';
import { ink, onLook } from './colors.ts';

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
    const offLook = onLook(again);
    return () => {
      removeEventListener('resize', again);
      offLook();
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
            <i className="page" /> Journal
          </li>
        )}
      </ul>
    </>
  );
}

/** The shape of the week, from day to day. */
export function ShapePanel({ panel: { measures, shapes }, stage, part }: Props<'shape'>) {
  const picture = useRef<HTMLDivElement>(null);
  const count = measures.length;
  useDraw(stage, part, (now) => {
    // It opens on the first day.
    const at = Math.max(0, now * (shapes.length + 0.4) - 0.4);
    const open = smoothstep(0, 0.4 / (shapes.length + 0.4), now);
    const today = Math.min(shapes.length - 1, Math.floor(at + 0.28));
    const all = (name: string) => picture.current!.querySelectorAll(name);
    const d = around(measures.map(({ id }) => shapeAt(shapes, id, at) * open));
    all('[data-shape]').forEach((one) => one.setAttribute('d', d));
    all('.corner b').forEach((one, i) => (one.textContent = `${shapes[today]!.values.get(measures[i]!.id) ?? '–'}`));
    all('.story-days span').forEach((one, i) => one.classList.toggle('is-now', i === today));
  });
  return (
    <div ref={picture} className="story-shape">
      {count > 2 ? (
        <Stage corners={measures.map(({ id, name }, i) => <Corner key={id} i={i} count={count} name={name} />)}>
          <Web count={count} />
          <Glass />
        </Stage>
      ) : (
        <Shape measures={measures} values={shapes.at(-1)!.values} />
      )}
      <p className="story-days">
        {shapes.map(({ date }) => (
          <span key={date}>{shortDay(date)}</span>
        ))}
      </p>
    </div>
  );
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
    // Anywhere on the disc of its day.
    const [way, reach] = [chance(i + 7.9) * 2 * Math.PI, Math.sqrt(chance(i + 9.2)) * DISC];
    dust.from.set([dayX(lit[turn]!) + Math.cos(way) * reach, WORD.row + Math.sin(way) * reach], i * 2);
    const [tx, ty] = inside[Math.floor(chance(i + 3.7) * inside.length)]!;
    // A few stay around the word.
    const loose = i % 14 === 0 ? 34 : 1;
    dust.to.set([tx + (chance(i + 1.1) - 0.5) * loose * 1.6, ty + (chance(i + 2.3) - 0.5) * loose], i * 2);
    dust.leave[i] = 0.04 + (turn / lit.length) * 0.26 + chance(i + 5.5) * 0.2;
  }
  return dust;
}

/** One sentence of the user's own, word by word. */
export function LinePanel({ panel: { text }, stage, part, children }: Props<'line'> & { children: ReactNode }) {
  const words = useRef<HTMLParagraphElement>(null);
  useDraw(stage, part, (now) => {
    const all = words.current!.children;
    const at = now * (all.length + 3);
    for (let i = 0; i < all.length; i++) {
      const seen = smoothstep(i, i + 3, at);
      (all[i] as HTMLElement).style.opacity = `${seen}`;
      (all[i] as HTMLElement).style.transform = seen < 1 ? `translateY(${(1 - seen) * 0.4}em)` : '';
    }
  });
  return (
    <div className="glass story-line">
      <p ref={words} className="question" aria-hidden="true">
        {text.split(' ').map((word, i) => (
          <span key={i}>{word} </span>
        ))}
      </p>
      {children}
    </div>
  );
}
