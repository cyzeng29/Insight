import { expect, test } from 'vitest';
import { guess, phrase, saidIn, startTalk, takeOut, typed, type Talk } from '../app/src/core/dictation.ts';
import { seeded } from '../app/src/core/seed.ts';

/** Talking and typing in any order. What was typed is in capitals or digits, what was said in small letters. */

const WORDS = 'so then she laughed and we ran home in the rain'.split(' ');
const typedIn = (text: string) => text.replace(/[^0-9]/g, '');

test('whatever is typed while talking stays, letter by letter, and the parts stay in order', () => {
  for (let run = 0; run < 3000; run++) {
    const random = seeded(`mix ${run}`);
    const pick = (n: number) => Math.floor(random() * n);
    let text = ['', '12 34', '1 2\n\n3', '5. ', '77\n'][pick(5)]!;
    let talk: Talk = startTalk(text, pick(2) ? pick(text.length + 1) : undefined, ['', '\n', '\n\n'][pick(3)]);
    let heard: string[] = [];
    let last = 0;
    for (let i = 0; i < 12; i++) {
      const before = typedIn(talk.text);
      const kind = pick(4);
      if (kind === 0) {
        heard = [...heard, WORDS[pick(WORDS.length)]!];
        talk = guess(talk, heard.join(' '));
        expect(typedIn(talk.text)).toBe(before);
      } else if (kind === 1) {
        talk = phrase(talk, heard.join(' '));
        heard = [];
        expect(typedIn(talk.text)).toBe(before);
      } else {
        // Types something, or takes a piece out, anywhere.
        const at = pick(talk.text.length + 1);
        const gone = kind === 2 ? 0 : pick(talk.text.length - at + 1);
        const next = talk.text.slice(0, at) + (kind === 2 ? String(last++ % 10) : '') + talk.text.slice(at + gone);
        talk = typed(talk, next);
        expect(talk.text).toBe(next);
      }
      text = talk.text;
      const { began, from, to } = talk;
      expect([began >= 0, began <= from, from <= to, to <= text.length], `${run}: ${JSON.stringify(talk)}`).toEqual([true, true, true, true]);
    }
  }
});

test('Undo takes back exactly what was said, wherever it was', () => {
  for (let run = 0; run < 2000; run++) {
    const random = seeded(`undo ${run}`);
    const pick = (n: number) => Math.floor(random() * n);
    const text = ['', 'One two.', 'One two. Three', 'One\n\ntwo', 'One\n', 'One '][pick(6)]!;
    let talk = startTalk(text, pick(2) ? pick(text.length + 1) : undefined, ['', '\n\n'][pick(2)]);
    for (let i = 0; i <= pick(3); i++) talk = phrase(guess(talk, 'half'), `${WORDS[pick(9)]} ${WORDS[pick(9)]}`);
    const words = saidIn(talk);
    expect(takeOut(talk.text, words, talk.began)?.replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  }
});

test('the whole page is deleted while talking: Undo takes back only what was said after that', () => {
  let talk = guess(startTalk('Dear diary', undefined, '\n\n'), 'half a thought');
  talk = phrase(typed(talk, ''), 'half a thought that goes on');
  expect(talk.text).toBe('That goes on');
  expect(saidIn(talk)).toBe('That goes on');
});

test('words that were said and then deleted are not looked for inside of other words', () => {
  expect(takeOut('I was also there', 'so', 0)).toBeNull();
  expect(takeOut('Also so there', 'so', 0)).toBe('Also there');
});

test('of two equal pieces, Undo takes the one that was said', () => {
  // "ran home" was said at 4, and typed again at the end. One letter was typed in front since.
  expect(takeOut('XAnd ran home. Later we ran home', ' ran home', 3)).toBe('XAnd. Later we ran home');
});
