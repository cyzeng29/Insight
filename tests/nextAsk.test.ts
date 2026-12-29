import { expect, test } from 'vitest';
import { asksOf, besideOf, marksOf, marksOn, pickAsk, type Moment } from '../app/src/core/nextAsk.ts';

/** A Wednesday morning on which everything is open. */
const all: Moment = {
  today: '2026-12-30', hour: 9, question: 'q1', rated: false, week: null, idea: true, aside: [],
  waiting: [{ eventId: 'old', date: '2026-12-28' }, { eventId: 'run', date: '2026-12-30' }],
};
const none: Moment = { ...all, question: null, waiting: [], idea: false };
const MONDAY = { today: '2026-12-28', week: '2026-12-21' };
const SUNDAY = { today: '2026-12-27', week: '2026-12-21' };
const kinds = (over: Partial<Moment>) => asksOf({ ...all, waiting: [], ...over }).map(({ kind }) => kind);
const keys = (over: Partial<Moment>) => asksOf({ ...all, ...over }).map(({ key }) => key);

test('by day: what just ended, then the question, then older plans, then an idea', () => {
  expect(keys({})).toEqual(['happened run 2026-12-30', 'question', 'happened old 2026-12-28', 'idea']);
});

test('in the evening the day comes before the question', () => {
  expect(keys({ hour: 17 })).toEqual(['happened run 2026-12-30', 'rate', 'question', 'happened old 2026-12-28', 'idea']);
  expect(kinds({ hour: 16 })).not.toContain('rate');
  expect(kinds({ hour: 21, rated: true })).toEqual(['question', 'idea']);
});

test('on Monday the week comes first, but not in the evening, and not before what just ended', () => {
  expect(kinds(MONDAY)).toEqual(['week', 'question', 'idea']);
  expect(kinds({ ...MONDAY, hour: 20 })).toEqual(['rate', 'question', 'week', 'idea']);
  expect(kinds({ ...MONDAY, waiting: [{ eventId: 'a', date: MONDAY.today }] })[0]).toBe('happened');
  expect(kinds(SUNDAY)).toEqual(['question', 'week', 'idea']);
});

test('nothing open is nothing to ask', () => {
  expect(asksOf(none)).toEqual([]);
  expect(pickAsk([], ['question'])).toBeNull();
});

test('what stands there stays while it is open, whatever else becomes open', () => {
  const morning = asksOf({ ...all, waiting: [] });
  expect(pickAsk(morning, [])!.key).toBe('question');
  // The run ended meanwhile, and it became evening.
  const later = asksOf({ ...all, hour: 18 });
  expect(pickAsk(later, ['question'])!.key).toBe('question');
  expect(pickAsk(later, [])!.key).toBe('happened run 2026-12-30');
});

test('once it is answered the next one comes, and after Undo it is back', () => {
  const seen = ['happened run 2026-12-30', 'question'];
  expect(pickAsk(asksOf({ ...all, waiting: [] }), seen)!.key).toBe('question');
  expect(pickAsk(asksOf(all), seen)!.key).toBe('happened run 2026-12-30');
});

test('each thing can be set aside, and is named in the line, but never an idea', () => {
  const evening = { ...all, waiting: all.waiting.slice(0, 1), week: '2026-12-21', hour: 18 };
  const order: string[] = [];
  let aside: string[] = [];
  for (let one; (one = pickAsk(asksOf({ ...evening, aside }), [])); ) {
    order.push(one.kind);
    aside = [...aside, ...marksOf(one.kind, evening)];
  }
  // Everything that waits goes together.
  expect(order).toEqual(['rate', 'question', 'happened', 'week', 'idea']);
  expect(besideOf({ ...evening, aside })).toEqual(['happened', 'question', 'week', 'rate']);
  expect(besideOf(evening)).toEqual([]);
});

test('something new is asked although its kind was set aside', () => {
  const aside = [...marksOf('happened', { ...all, waiting: [all.waiting[0]!] }), ...marksOf('question', all)];
  expect(keys({ aside })).toEqual(['happened run 2026-12-30', 'idea']);
  // After a ticket there is another question.
  expect(keys({ aside, waiting: [], question: 'ticket-b' })).toEqual(['question', 'idea']);
});

test('by day the rating is not asked for, but can be reached, and later also what was rated', () => {
  expect(besideOf(all)).toEqual(['rate']);
  expect(besideOf({ ...all, rated: true })).toEqual(['ratings']);
  expect(besideOf({ ...all, hour: 19 })).toEqual([]);
  expect(besideOf({ ...all, hour: 19, rated: true })).toEqual(['ratings']);
});

test('what was answered is not in the line, also if it was set aside before', () => {
  expect(besideOf({ ...none, rated: true, aside: ['question q1', 'happened run 2026-12-30', 'week 2026-12-21'] })).toEqual(['ratings']);
});

test('the next day starts anew, but a week that was seen on Sunday stays seen', () => {
  const saved = { date: '2026-12-27', marks: ['question q1', 'idea', 'week 2026-12-21'] };
  expect(marksOn(saved, '2026-12-27')).toEqual(saved.marks);
  expect(marksOn(saved, '2026-12-28')).toEqual(['week 2026-12-21']);
  expect(marksOn(null, '2026-12-28')).toEqual([]);
  expect(kinds({ ...MONDAY, aside: marksOn(saved, '2026-12-28') })).toEqual(['question', 'idea']);
});
