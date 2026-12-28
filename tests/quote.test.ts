import { describe, expect, test } from 'vitest';
import { times } from '../app/src/core/headlines.ts';
import { addDays } from '../app/src/core/dates.ts';
import { Journal, type Entry } from '../app/src/core/journal.ts';
import { ingOf } from '../app/src/core/language.ts';
import { phrase, placesOf, themeOf, themes } from '../app/src/core/patterns.ts';
import { clip, type Piece } from '../app/src/core/quote.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import { clockAt, freshDb } from './helpers.ts';

let made = 0;
const entry = (text: string, date = '2026-01-05', aiCheck: Entry['aiCheck'] = 'settled'): Entry => ({
  id: `t${++made}`, text, date, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z`, questionId: null, tags: [], aiCheck,
});
const daily = (...texts: string[]) => texts.map((text, i) => entry(text, addDays('2026-01-05', i)));
const flat = (pieces: Piece[]) => pieces.map(({ text, mark }) => (mark === 'yes' ? `[${text}]` : mark === 'not' ? `(${text})` : text)).join('');
const quote = (text: string, id = 'run') => {
  const one = entry(text);
  return flat(clip(text, placesOf(one, id)));
};

describe('the word in its sentence', () => {
  test('finds every form, and what did not happen', () => {
    expect(quote('Woke up early. I ran by the river, running late. Then soup.')).toBe('I [ran] by the river, running late.');
    expect(quote('Didn’t run. Told myself it was too cold. Soup after.')).toBe('Didn’t (run). Told myself it was too cold.');
    expect(quote('Called Grandma’s neighbor about the study group today.', 'study group')).toBe('Called Grandma’s neighbor about the [study group] today.');
    expect(quote('It was Grandma’s birthday, and she danced.', 'grandma')).toBe('It was [Grandma]’s birthday, and she danced.');
  });

  test('takes the next sentence along when one says too little', () => {
    expect(quote('Ran! Two miles, badly. Maya cheered like it was the Olympics.')).toBe('[Ran]! Two miles, badly.');
  });

  test('puts two sentences together, near or far', () => {
    expect(quote('Slow again today, but I still ran. I would run again.')).toBe('Slow again today, but I still [ran]. I would [run] again.');
    expect(quote('Slow again today, but I still ran. Then soup and a book. I would run again.')).toBe('Slow again today, but I still [ran]. … I would [run] again.');
  });

  test('cuts a sentence that goes on and on, at whole words', () => {
    const long = `${'one more small thing and '.repeat(12)}then I ran ${'and then another small thing '.repeat(12)}.`;
    const text = quote(long);
    expect(text).toMatch(/^…\S.*\[ran\].*\S…$/);
    expect(text.length).toBeLessThan(140);
    for (const word of text.replace(/[…[\]]/g, ' ').trim().split(/\s+/)) expect(long.split(/\s+/)).toContain(word);
  });

  test('gives nothing for a page that is kept out, or without the word', () => {
    expect(placesOf(entry('I ran.', undefined, 'flagged'), 'run')).toEqual([]);
    expect(themeOf('run', [entry('I ran.', undefined, 'flagged')])).toBeNull();
    expect(clip('Soup.', [])).toEqual([]);
  });

  test('every quote of the made-up weeks shows its word, as written', async () => {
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
