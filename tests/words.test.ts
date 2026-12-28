import { expect, test } from 'vitest';
import { addDays, greeting } from '../app/src/core/dates.ts';
import { introEntry } from '../app/src/core/intro.ts';
import { markWords } from '../app/src/core/plan.ts';
import { shortDays } from '../app/src/core/words.ts';

test('the first entry holds only what was answered', () => {
  expect(introEntry({ name: 'Colin', mind: 'the new job', reflect: 'what I want' })).toBe(
    'My name is Colin.\n\nOn my mind lately: the new job\n\nI want to reflect more on: what I want',
  );
  expect(introEntry({ name: ' ', mind: 'exams', reflect: '' })).toBe('On my mind lately: exams');
  expect(introEntry({ name: 'Colin', mind: '', reflect: ' ' })).toBeNull();
});

test('greets by time of day', () => {
  expect(['04:00', '05:00', '12:00', '18:00', '23:00'].map((t) => greeting(new Date(`2026-12-27T${t}:00`)))).toEqual([
    'Evening', 'Morning', 'Afternoon', 'Evening', 'Evening',
  ]);
});

test('adds days across months and clock changes', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
  expect(addDays('2026-11-02', -2)).toBe('2026-10-31');
});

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
