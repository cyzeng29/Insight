import { expect, test } from 'vitest';
import { FIRST_MEASURES, type Measure, type Rating } from '../app/src/core/ratings.ts';
import { weekDates, type Occurrence } from '../app/src/core/schedule.ts';
import { drawing, energyFirst, factOf, hoursShown, ratingShown, stripLabel, stripsOf, type Answers } from '../app/src/core/strips.ts';

const DATES = weekDates('2026-12-21');
const SUNDAY = '2026-12-27';
const event = (title: string, day: number, start: number, end: number, over: Partial<Occurrence> = {}): Occurrence => ({
  eventId: title, title, kind: 'work', date: DATES[day]!, allDay: false, start, end, openEnded: false, repeats: false, ...over,
});
const MEASURES: Measure[] = FIRST_MEASURES.map((one, i) => ({ ...one, slot: i + 1, hidden: false }));
const [sleep, stress, energy] = MEASURES as [Measure, Measure, Measure];
const rate = (id: string, values: (number | null)[]): Rating[] => values.flatMap((value, i) => (value === null ? [] : [{ measureId: id, date: DATES[i]!, value }]));
const answers = (day: number, id: string, state: 'kept' | 'moved' | 'slipped', start: number | null = null): Answers => new Map([[DATES[day]!, new Map([[id, { state, start }]])]]);

test('seven rows from Monday, and free time has nothing on it', () => {
  const strips = stripsOf(DATES, [event('Study', 1, 540, 600), event('Trip', 1, 0, 1440, { allDay: true })]);
  expect(strips.map(({ date }) => date)).toEqual(DATES);
  expect(strips.map(({ pieces }) => pieces.length)).toEqual([0, 1, 0, 0, 0, 0, 0]);
});

test('only what is known not to have happened is an outline, and what was moved lies where it was', () => {
  const all = [event('Run', 2, 420, 465), event('Study', 2, 600, 660)];
  const [run, study] = stripsOf(DATES, all, { answers: answers(2, 'Run', 'slipped') })[2]!.pieces;
  expect([run!.missed, study!.missed]).toEqual([true, false]);
  expect(stripsOf(DATES, all, { answers: answers(2, 'Run', 'kept') })[2]!.pieces[0]!.missed).toBe(false);
  expect(stripsOf(DATES, all, { answers: answers(2, 'Run', 'moved', 1080) })[2]!.pieces.at(-1)).toMatchObject({ start: 1080, end: 1125, missed: false });
  // An answer about Wednesday says nothing about Thursday.
  expect(stripsOf(DATES, [event('Run', 3, 420, 465)], { answers: answers(2, 'Run', 'slipped') })[3]!.pieces[0]!.missed).toBe(false);
});

test('a night goes on in the row of the next day, with the same answer', () => {
  const strips = stripsOf(DATES, [event('Party', 4, 1320, 1500)], { answers: answers(4, 'Party', 'slipped') });
  expect(strips[4]!.pieces[0]).toMatchObject({ start: 1320, end: 1440, missed: true });
  expect(strips[5]!.pieces[0]).toMatchObject({ start: 0, end: 60, missed: true });
  expect(hoursShown(strips)).toEqual({ start: 0, end: 1440 });
});

test('things at the same time lie beside each other', () => {
  const [a, b] = stripsOf(DATES, [event('Study', 0, 540, 660), event('Call', 0, 600, 630)])[0]!.pieces;
  expect([a!.lane, b!.lane, b!.lanes]).toEqual([0, 1, 2]);
});

test('the hours begin at six, or with the first thing before that', () => {
  expect(hoursShown(stripsOf(DATES, []))).toEqual({ start: 360, end: 1440 });
  expect(hoursShown(stripsOf(DATES, [event('Swim', 0, 290, 340)]))).toEqual({ start: 240, end: 1440 });
});

test('energy comes first, and a week without it shows another rating', () => {
  const measures = energyFirst(MEASURES);
  expect(measures.map(({ id }) => id).slice(0, 3)).toEqual(['energy', 'sleep', 'stress']);
  const strips = stripsOf(DATES, [], { ratings: rate('stress', [4, 5]) });
  expect(ratingShown(measures, strips)?.id).toBe('stress');
  expect(ratingShown(measures, strips, 'sleep')?.id).toBe('sleep');
  expect(ratingShown(measures, stripsOf(DATES, []))?.id).toBe('energy');
  expect(ratingShown([], strips)).toBeUndefined();
});

test('the sentence is about one day that stands out, or there is none', () => {
  const say = (ratings: Rating[], measure: Measure | undefined, today = SUNDAY, all: Occurrence[] = []) => factOf(stripsOf(DATES, all, { ratings }), measure, today);
  expect(say(rate('energy', [4, 6, null, 3, 5, 10]), energy)).toBe('Saturday had your most energy, 10 of 10.');
  expect(say(rate('sleep', [4, 6, 9]), sleep)).toBe('Sleep was highest on Wednesday, 9 of 10.');
  expect(say(rate('balance', [4, 6, 9]), MEASURES[3])).toBe('Highest on Wednesday, 9 of 10.');
  // A low number is the pleasant end of stress.
  expect(say(rate('stress', [4, 2, 9]), stress)).toBe('Stress was lowest on Tuesday, 2 of 10.');
  expect(say(rate('energy', [4, 6, 3]), energy, DATES[2])).toBe('Tuesday had your most energy so far, 6 of 10.');
  // Two days are as high as each other, or only two were rated.
  expect(say(rate('energy', [8, 8, 3]), energy)).toBeUndefined();
  expect(say(rate('energy', [8, 3]), energy)).toBeUndefined();
  expect(say([], undefined)).toBeUndefined();

  const busy = [event('Lab', 3, 540, 900), event('Call', 3, 600, 630), event('Study', 1, 540, 720)];
  expect(say([], energy, SUNDAY, busy)).toBe('Thursday had the most planned, 6 h.');
  expect(say([], energy, SUNDAY, [...busy, event('Prep', 2, 540, 870)])).toBeUndefined();
  expect(say([], energy, SUNDAY, [...busy, event('Drinks', 2, 1200, 1260, { openEnded: true })])).toBeUndefined();
});

test('every row can be heard', () => {
  const strips = stripsOf(DATES, [event('Run', 1, 420, 465, { kind: 'life' }), event('I want to kill myself', 1, 600, 660)], {
    answers: answers(1, 'Run', 'slipped'), ratings: rate('energy', [null, 7]),
  });
  expect(stripLabel(strips[1]!, energy)).toBe('Tuesday, December 22. Run, life, 7:00 AM to 7:45 AM, didn’t happen. Work, 10:00 AM to 11:00 AM. Energy 7 of 10.');
  expect(stripLabel(strips[0]!, energy)).toBe('Monday, December 21. Nothing planned. Energy not rated.');
  expect(stripLabel(strips[0]!)).toBe('Monday, December 21. Nothing planned.');
});

test('the drawing goes from day to day, then come the ratings, then the sentence', () => {
  const all = (now: number) => [...DATES.map((_, i) => drawing.row(now, i)), ...DATES.map((_, i) => drawing.value(now, i)), drawing.fact(now)];
  expect(all(0).every((one) => one === 0)).toBe(true);
  expect(all(1).every((one) => one === 1)).toBe(true);
  expect(drawing.row(0.73, 6)).toBe(1);
  expect(drawing.value(0.73, 0)).toBe(0);
  expect(drawing.fact(0.93)).toBe(0);
});
