import { expect, test } from 'vitest';
import { checkPlan, dayIdeas, openQuestions, timeIdeas } from '../app/src/core/plan.ts';
import type { PlanItem } from '../shared/contracts.ts';

const message = "CS midterm Thursday at 2, and I want to start running again";
const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  title: 'CS midterm', kind: 'work', sourceText: 'CS midterm Thursday at 2', date: '2026-12-31', weekday: 'thu',
  startTime: '14:00', endTime: '15:30', allDay: false, repeatDays: [], repeatUntil: null, resolution: null, unclear: [], ...over,
});
const check = (over: Partial<PlanItem> = {}) => checkPlan([item(over)], message, '2026-12-27')[0]!;

test('a clear item has nothing to ask', () => {
  const draft = check();
  expect(draft.input).toMatchObject({ title: 'CS midterm', date: '2026-12-31', startTime: '14:00', endTime: '15:30', sourceText: 'CS midterm Thursday at 2' });
  expect(openQuestions(draft)).toEqual([]);
});

test.each([
  ['the weekday disagrees with the date', { weekday: 'fri' as const }, ['date']],
  ['there is no date', { date: null, weekday: null }, ['date']],
  ['the date is in the past', { date: '2026-12-24' }, ['date']],
  ['the date does not exist', { date: '2026-02-30', weekday: null }, ['date']],
  ['the AI is unsure of the day', { unclear: ['date' as const] }, ['date']],
  ['there is no start time', { startTime: null }, ['startTime']],
  ['the time is impossible', { startTime: '26:00' }, ['startTime']],
  ['the quoted words are not in the message', { sourceText: 'dentist at noon' }, ['date', 'startTime']],
])('asks when %s', (_name, over, questions) => {
  const draft = check(over);
  expect(openQuestions(draft)).toEqual(questions);
  for (const field of questions as ('date' | 'startTime')[]) expect(draft.input[field]).toBeNull();
});

test('a missing or odd end is left open, not guessed', () => {
  expect(check({ endTime: null, unclear: ['endTime'] }).input.endTime).toBeNull();
  expect(check({ endTime: '14:00' }).input.endTime).toBeNull();
  expect(openQuestions(check({ endTime: null }))).toEqual([]);
});

test('an all-day item needs no time', () => {
  expect(openQuestions(check({ allDay: true, startTime: null, endTime: null }))).toEqual([]);
});

test('quotes match whatever their case and spacing', () => {
  expect(openQuestions(check({ sourceText: 'cs  midterm THURSDAY at 2' }))).toEqual([]);
});

test('a repeat keeps its days and starts today or later', () => {
  const draft = check({ date: null, weekday: null, repeatDays: ['mon', 'fri'] });
  expect(draft.input).toMatchObject({ date: '2026-12-28', repeatDays: ['mon', 'fri'], repeatUntil: null });
  expect(openQuestions(draft)).toEqual([]);
});

test('answering a question closes it', () => {
  const draft = check({ startTime: null });
  expect(openQuestions({ ...draft, input: { ...draft.input, startTime: '10:00' } })).toEqual([]);
});

test('a goal without a day goes to Life, with nothing to ask', () => {
  const resolution = { title: 'Run', targetCount: 2, targetPeriod: 'week' as const };
  const goal = { resolution, sourceText: 'I want to start running again', date: null, weekday: null, startTime: null, endTime: null };
  const draft = check(goal);
  expect(draft).toMatchObject({ resolution, placed: false });
  expect(openQuestions(draft)).toEqual([]);
  expect(openQuestions({ ...draft, placed: true })).toEqual(['date', 'startTime']);
  expect(check({ ...goal, date: '2026-12-31', weekday: 'thu' })).toMatchObject({ placed: true });
});

test.each(['2027-02-29', 'the end of February', '2026-01-01'])('a last date that makes no sense is asked about, not turned into "forever": %s', (repeatUntil) => {
  const draft = check({ date: '2026-12-28', weekday: 'mon', repeatDays: ['mon'], repeatUntil });
  expect(draft.input.repeatUntil).toBeNull();
  expect(openQuestions(draft)).toEqual(['repeatUntil']);
  expect(openQuestions({ ...draft, input: { ...draft.input, repeatUntil: '2027-02-28' } })).toEqual([]);
  expect(openQuestions({ ...draft, input: { ...draft.input, repeatDays: [] } })).toEqual([]);
  // "No end"
  expect(openQuestions({ ...draft, untilUnclear: false })).toEqual([]);
});

test('likely answers come from the words of the message', () => {
  const input = (sourceText: string) => checkPlan([item({ sourceText, date: null, startTime: null })], sourceText, '2026-12-28')[0]!.input;
  expect(timeIdeas(input('run every Tuesday at 7'))).toEqual(['07:00', '19:00']);
  expect(timeIdeas(input('call Dad at eight thirty'))).toEqual(['08:30', '20:30']);
  expect(timeIdeas(input('coffee Friday morning'))).toEqual(['08:00', '09:00', '10:00']);
  expect(timeIdeas(input('coffee Friday'))).toEqual([]);
  expect(dayIdeas(input('coffee'), '2026-12-28')).toEqual(['2026-12-28', '2026-12-29']);
  expect(dayIdeas(input('museum this weekend'), '2026-12-28')).toEqual(['2027-01-02', '2027-01-03']);
});
