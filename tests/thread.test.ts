import { describe, expect, test } from 'vitest';
import { times } from '../app/src/core/headlines.ts';
import { addDays } from '../app/src/core/dates.ts';
import { Journal, type Entry } from '../app/src/core/journal.ts';
import { ingOf } from '../app/src/core/language.ts';
import { phrase, placesOf, themeOf, themes } from '../app/src/core/patterns.ts';
import { makeRope, pathOf, pushRope, settleRope, speedOf, stepRope, stepSpring } from '../app/src/core/rope.ts';
import { across, clip, hang, SLIP, type Piece } from '../app/src/core/thread.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import { clockAt, freshDb } from './helpers.ts';

let made = 0;
const entry = (text: string, date = '2026-01-05', aiCheck: Entry['aiCheck'] = 'settled'): Entry => ({
  id: `t${++made}`, text, date, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z`, questionId: null, tags: [], aiCheck,
});
const daily = (...texts: string[]) => texts.map((text, i) => entry(text, addDays('2026-01-05', i)));
const flat = (pieces: Piece[]) => pieces.map(({ text, mark }) => (mark === 'yes' ? `[${text}]` : mark === 'not' ? `(${text})` : text)).join('');
const slip = (text: string, id = 'run') => {
  const one = entry(text);
  return flat(clip(text, placesOf(one, id)));
};

describe('the word in its sentence', () => {
  test('finds every form, and what did not happen', () => {
    expect(slip('Woke up early. I ran by the river, running late. Then soup.')).toBe('I [ran] by the river, running late.');
    expect(slip('Didn’t run. Told myself it was too cold. Soup after.')).toBe('Didn’t (run). Told myself it was too cold.');
    expect(slip('Called Grandma’s neighbor about the study group today.', 'study group')).toBe('Called Grandma’s neighbor about the [study group] today.');
    expect(slip('It was Grandma’s birthday, and she danced.', 'grandma')).toBe('It was [Grandma]’s birthday, and she danced.');
  });

  test('takes the next sentence along when one says too little', () => {
    expect(slip('Ran! Two miles, badly. Maya cheered like it was the Olympics.')).toBe('[Ran]! Two miles, badly.');
  });

  test('ties two sentences together, near or far', () => {
    expect(slip('Slow again today, but I still ran. I would run again.')).toBe('Slow again today, but I still [ran]. I would [run] again.');
    expect(slip('Slow again today, but I still ran. Then soup and a book. I would run again.')).toBe('Slow again today, but I still [ran]. … I would [run] again.');
  });

  test('cuts a sentence that goes on and on, at whole words', () => {
    const long = `${'one more small thing and '.repeat(12)}then I ran ${'and then another small thing '.repeat(12)}.`;
    const text = slip(long);
    expect(text).toMatch(/^…\S.*\[ran\].*\S…$/);
    expect(text.length).toBeLessThan(140);
    for (const word of text.replace(/[…[\]]/g, ' ').trim().split(/\s+/)) expect(long.split(/\s+/)).toContain(word);
  });

  test('gives nothing for a page that is kept out, or without the word', () => {
    expect(placesOf(entry('I ran.', undefined, 'flagged'), 'run')).toEqual([]);
    expect(themeOf('run', [entry('I ran.', undefined, 'flagged')])).toBeNull();
    expect(clip('Soup.', [])).toEqual([]);
  });

  test('every slip of the made-up weeks shows its word, as written', async () => {
    const db = await freshDb();
    await fillSample(db, new Date('2026-12-27T12:00:00'));
    const entries = await new Journal(db, clockAt('2026-12-27T12:00:00')).list();
    for (const theme of themes(entries, 30)) {
      for (const id of theme.entryIds) {
        const one = entries.find((other) => other.id === id)!;
        const pieces = clip(one.text, placesOf(one, theme.id));
        expect(pieces.some(({ mark }) => mark)).toBe(true);
        const plain = one.text.replace(/\s+/g, ' ');
        for (const part of pieces.map(({ text }) => text).join('').split('…')) expect(plain).toContain(part.trim());
      }
    }
  });
});

describe('how a theme reads', () => {
  const reads = (id: string, ...texts: string[]) => {
    const entries = daily(...texts);
    return phrase(themeOf(id, entries)!, entries);
  };
  test.each([
    ['running', 'run', ['I ran.', 'A run.', 'Ran again.']],
    ['running', 'run', ['Went running.', 'The run was slow.', 'Running helps.']],
    ['cooking dinner', 'cook dinner', ['Cooked dinner', 'Cooked dinner again', 'I cook dinner']],
    ['Grandma', 'grandma', ['Saw Grandma', 'With Grandma', 'My Grandma']],
    ['the river', 'river', ['By the river', 'The river froze', 'Along the river']],
    ['your thesis', 'thesis', ['My thesis is late', 'Wrote my thesis', 'Thesis']],
    ['deadlines', 'deadline', ['A deadline', 'The deadline', 'Two deadlines']],
    ['slides', 'slide', ['Slides again', 'The slides', 'More slides']],
    ['sleep', 'sleep', ['Slept badly', 'Slept well', 'No sleep']],
    ['being tired', 'tire', ['So tired', 'Tired again', 'Tired']],
    ['stories', 'story', ['Her story', 'Another story', 'Her stories', 'A story']],
  ] as [string, string, string[]][])('%s', (expected, id, texts) => expect(reads(id, ...texts)).toBe(expected));

  test('the label stays as it was', () => expect(themeOf('run', daily('I ran.', 'Went running.', 'A run.'))!.label).toBe('run'));
  test.each([['ran', 'running'], ['planned', 'planning'], ['baked', 'baking'], ['cried', 'crying'], ['wandered', 'wandering'], ['rode', 'riding'], ['run', null], ['river', null], ['wedding', null]])(
    'the verb in %s',
    (form, expected) => expect(ingOf(form as string)).toBe(expected),
  );
  test('counts in words', () => expect([1, 2, 3, 12, 40].map(times)).toEqual(['once', 'twice', 'three times', 'twelve times', '40 times']));
});

describe('where slips hang', () => {
  test('take turns without ratings, and stay on the page', () => {
    const hung = hang(9);
    expect(hung.map(({ side }) => side).slice(0, 3)).toEqual(['left', 'right', 'left']);
    for (const { left, pin } of hung) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + SLIP).toBeLessThanOrEqual(1);
      expect(pin).toBeGreaterThan(left);
      expect(pin).toBeLessThan(left + SLIP);
    }
  });

  test('a pin sits exactly at its number, and one without a number between the others', () => {
    const hung = hang(6, [0, 10, 5, undefined, 7, undefined]);
    expect(hung.map(({ pin }) => +pin.toFixed(4))).toEqual([0, 10, 5, 6, 7, 7].map((value) => +across(value).toFixed(4)));
    for (const { left, pin } of hung) {
      expect(pin).toBeGreaterThan(left);
      expect(pin).toBeLessThan(left + SLIP);
    }
    expect(hang(2, [undefined, undefined])).toEqual(hang(2));
  });
});

describe('the thread', () => {
  const [a, b] = [{ x: 0, y: 0 }, { x: 100, y: 20 }];
  const length = ({ x, y }: ReturnType<typeof makeRope>) => x.slice(1).reduce((sum, at, i) => sum + Math.hypot(at - x[i]!, y[i + 1]! - y[i]!), 0);

  test('hangs below its pins, keeps its length and comes to rest', () => {
    const rope = makeRope(a, b, 130, 0);
    settleRope(rope, a, b);
    expect(Math.max(...rope.y)).toBeGreaterThan(35);
    expect(length(rope)).toBeCloseTo(130, -0.5);
    expect(speedOf(rope)).toBeLessThan(0.02);
    expect([rope.x[0], rope.y[0], rope.x.at(-1), rope.y.at(-1)]).toEqual([0, 0, 100, 20]);
    expect(pathOf(rope)).toMatch(/^M0.0 0.0Q.* 100.0 20.0$/);
  });

  test('sways after a push, and finds its way back', () => {
    const rope = makeRope(a, b, 130, 0.5);
    settleRope(rope, a, b);
    const before = [...rope.x];
    pushRope(rope, 3, 0);
    for (let i = 0; i < 10; i++) stepRope(rope, a, b);
    expect(rope.x[7]! - before[7]!).toBeGreaterThan(3);
    settleRope(rope, a, b);
    expect(rope.x[7]!).toBeCloseTo(before[7]!, 0);
  });

  test('stays whole when it is pulled further than it is long', () => {
    const rope = makeRope(a, b, 60, 0);
    settleRope(rope, a, b);
    expect([...rope.x, ...rope.y].every(Number.isFinite)).toBe(true);
    expect(Math.max(...rope.y)).toBeLessThan(40);
  });

  test('a spring comes home', () => {
    const spring = { at: 80, speed: 0 };
    for (let i = 0; i < 600; i++) stepSpring(spring, 0, 160, 14);
    expect(spring.at).toBeCloseTo(0, 1);
  });
});
