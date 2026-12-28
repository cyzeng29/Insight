import { expect, test } from 'vitest';
import { markWords } from '../app/src/core/plan.ts';
import { shortDays } from '../app/src/core/words.ts';

test('the words behind each plan are marked in the sentence', () => {
  const text = 'CS midterm Thursday at 2, and start running';
  expect(markWords(text, [{ sourceText: 'start running', kind: 'life' }, { sourceText: 'cs midterm Thursday at 2', kind: 'work' }, { sourceText: 'not there', kind: 'work' }])).toEqual([
    { text: 'CS midterm Thursday at 2', kind: 'work' },
    { text: ', and ', kind: null },
    { text: 'start running', kind: 'life' },
  ]);
  expect(markWords('gym', [])).toEqual([{ text: 'gym', kind: null }]);
});

test('repeats are written short', () => {
  expect(shortDays(['mon', 'tue', 'wed', 'thu', 'fri'])).toBe('M–F');
  expect(shortDays(['sat', 'tue'])).toBe('Tue·Sat');
  expect(shortDays(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])).toBe('Daily');
});
