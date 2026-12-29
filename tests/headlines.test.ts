import { expect, test } from 'vitest';
import { todayLine, weekLine } from '../app/src/core/headlines.ts';
import { markWords } from '../app/src/core/plan.ts';
import type { DayPlan, Occurrence } from '../app/src/core/schedule.ts';
import { shortDays } from '../app/src/core/words.ts';

const one = (kind: Occurrence['kind'], start = 540, end = 600): Occurrence => ({
  eventId: `${kind}${start}`, title: 'x', kind, date: '2026-12-28', allDay: false, start, end, openEnded: false, repeats: false,
});
const plan = (...blocks: Occurrence[]): DayPlan => ({ allDay: [], blocks });
const text = ({ lead, accent }: { lead: string; accent: string }) => `${lead} ${accent}`;

test('Today counts what is for work and what is for you', () => {
  expect(text(todayLine(plan(one('work'), one('work'), one('work'), one('life'))))).toBe('Three things for work, one for you.');
  expect(text(todayLine(plan(one('work'))))).toBe('One thing for work, none for you yet.');
  expect(text(todayLine(plan(one('life'), one('life'))))).toBe('Nothing for work, two for you.');
  expect(text(todayLine(plan(one('phone'), one('phone'))))).toBe('Two things in your calendar, none for you yet.');
  expect(text(todayLine(plan(one('work'), one('phone'), one('life'))))).toBe('One thing for work, one in your calendar, one for you.');
  expect(text(todayLine(plan()))).toBe('Nothing planned, the day is yours.');
});

test('Week names the heaviest day', () => {
  const week = (...minutes: number[]) =>
    new Map(minutes.map((m, i) => [`2026-12-${28 + i}`, plan(...(m ? [one('work', 0, m)] : []))]));
  expect(text(weekLine(week(60, 300, 60), '2026-12-28'))).toBe('Tuesday is the heavy one.');
  expect(text(weekLine(week(300, 60), '2026-12-30'))).toBe('Monday was the heavy one.');
  expect(text(weekLine(week(0, 60), '2026-12-28'))).toBe('Tuesday is the only busy one.');
  expect(text(weekLine(week(60, 60), '2026-12-28'))).toBe('An even week.');
  expect(text(weekLine(week(0, 0), '2026-12-28'))).toBe('A clear week, so far.');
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
