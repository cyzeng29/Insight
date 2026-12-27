import { expect, test } from 'vitest';
import { addDays } from '../app/src/core/dates.ts';
import type { Entry } from '../app/src/core/journal.ts';
import { FIRST_MEASURES, type Measure, type Rating } from '../app/src/core/ratings.ts';
import type { DayPlan, Occurrence } from '../app/src/core/schedule.ts';
import { hasStory, penStrokes, penTime, shapeAt, tellWeek, turned, weekToTell, type Panel, type Week } from '../app/src/core/story.ts';

const MONDAY = '2026-12-21';
const SUNDAY = '2026-12-27';
let made = 0;
const entry = (text: string, date: string, aiCheck: Entry['aiCheck'] = 'settled'): Entry => ({
  id: `s${++made}`, text, date, createdAt: `${date}T12:00:00.000Z`, updatedAt: '', questionId: null, tags: [], aiCheck,
});
const MEASURES: Measure[] = FIRST_MEASURES.map((one, i) => ({ ...one, slot: i + 1, hidden: false }));
const rate = (measureId: string, days: number[], value: number): Rating[] => days.map((day) => ({ measureId, date: addDays(MONDAY, day), value }));
const block = (kind: Occurrence['kind'], start: number, end: number): Occurrence => ({
  eventId: `${kind}${start}`, title: 'x', kind, date: MONDAY, allDay: false, start, end, openEnded: false, repeats: false,
});
const plans = (days: Record<number, Occurrence[]>) => new Map<string, DayPlan>(Object.entries(days).map(([day, blocks]) => [addDays(MONDAY, +day), { allDay: [], blocks }]));
const week = (over: Partial<Week>): Week => ({ monday: MONDAY, today: SUNDAY, minutes: 600, entries: [], measures: MEASURES, ratings: [], plans: new Map(), ...over });
const kinds = (panels: Panel[]) => panels.map(({ kind }) => kind);
const said = ({ line }: Panel) => `${line.lead} ${line.accent}`;

test('Today offers this week on Sunday, the last one on Monday, and then nothing', () => {
  expect(weekToTell(SUNDAY)).toBe(MONDAY);
  expect(weekToTell('2026-12-28')).toBe(MONDAY);
  expect(weekToTell('2026-12-29')).toBeNull();
  expect(weekToTell('2026-12-26')).toBeNull();
});

test('a week can be told once its Sunday has come, and only if there is something in it', () => {
  const page = [entry('A page', '2026-12-23')];
  expect(hasStory(page, [], MONDAY, SUNDAY)).toBe(true);
  expect(hasStory(page, [], MONDAY, '2026-12-26')).toBe(false);
  expect(hasStory([], [], MONDAY, SUNDAY)).toBe(false);
  expect(hasStory([entry('A page', '2026-12-20'), entry('Hidden', '2026-12-22', 'flagged')], [], MONDAY, SUNDAY)).toBe(false);
  expect(hasStory([], rate('sleep', [1], 5), MONDAY, SUNDAY)).toBe(false);
  expect(hasStory([], rate('sleep', [1, 2], 5), MONDAY, SUNDAY)).toBe(true);
  expect(tellWeek(week({})).panels).toEqual([]);
  // Plans alone are only a calendar.
  expect(tellWeek(week({ plans: plans({ 0: [block('work', 60, 120)] }) })).panels).toEqual([]);
});

test('a full week has five pictures, and a thin one fewer', () => {
  const entries = [
    ...[-20, -15, -9].map((day) => entry('Went for a run along the river.', addDays(MONDAY, day))),
    entry('Went for a run along the cold river before the sun was up.', addDays(MONDAY, 1)),
    entry('Another run, slow and quiet.', addDays(MONDAY, 3)),
  ];
  const full = tellWeek(week({ entries, ratings: [...rate('sleep', [0, 1, 2], 8), ...rate('sleep', [-1, -2, -3, -4, -5, -6, -7], 5)], plans: plans({ 0: [block('work', 540, 1020)], 2: [block('life', 600, 660)] }) }));
  expect(kinds(full.panels)).toEqual(['wheel', 'flower', 'word', 'line', 'end']);
  expect(full.quiet).toBe(false);
  expect(full.panels.map(said)).toEqual(['Monday was the full one.', 'Sleep, higher than usual.', 'One word came back.', 'You wrote this down.', 'What would you keep from this week?']);
  expect(full.panels[0]!.detail).toBe('8 hours of work and an hour of life planned, pages on 2 days.');
  expect(full.panels[1]!.detail).toBe('8.0 on average. In the weeks before, 5.0.');
  expect(full.panels[2]!.detail).toBe('On Tuesday and Thursday.');
  for (const { moving, seconds } of full.panels) expect(moving).toBeLessThanOrEqual(seconds);
  expect(full.panels.reduce((sum, { seconds }) => sum + seconds, 0)).toBeLessThan(60);

  const thin = tellWeek(week({ entries: [entry('Tired.', addDays(MONDAY, 1))] }));
  expect(kinds(thin.panels)).toEqual(['wheel', 'end']);
  expect(thin.panels[0]!.detail).toBe('A page on one day.');
  const numbers = tellWeek(week({ ratings: rate('sleep', [0, 4], 8) }));
  expect(kinds(numbers.panels)).toEqual(['flower', 'end']);
  expect(said(numbers.panels[1]!)).toBe('What did the numbers leave out?');
});

test('what is still to come is not told', () => {
  const { panels } = tellWeek(week({ entries: [entry('A page', MONDAY)], plans: plans({ 6: [block('life', 540, 660), block('work', 700, 800)] }) }));
  expect(panels[0]).toMatchObject({ kind: 'wheel', detail: 'An hour of life planned, a page on one day.' });
  expect(panels[0]).toHaveProperty('turns.6.blocks', [{ start: 540, end: 600, kind: 'life' }]);
});

test('a hard week is told quietly, and is not asked for anything', () => {
  const ratings = [...rate('sleep', [0, 1, 2], 2), ...rate('stress', [0, 1, 2], 9), ...rate('sleep', [-1, -2, -3, -4, -5, -6, -7], 7)];
  const hard = tellWeek(week({ entries: [entry('A page', MONDAY)], ratings }));
  expect(hard.quiet).toBe(true);
  expect(hard.panels.map(said)).toEqual(['Seven days, one turn each.', 'How the days felt.', 'That was the week. You can put it down here.']);
  // High stress is not pleasant, and low stress is.
  expect(tellWeek(week({ ratings: rate('stress', [0, 1], 1) })).quiet).toBe(false);

  const flagged = tellWeek(week({ entries: [entry('A page', MONDAY), entry('Secret words that were flagged', addDays(MONDAY, 1), 'flagged')] }));
  expect(flagged.quiet).toBe(true);
  expect(JSON.stringify(flagged)).not.toContain('flagged');
  expect(flagged.panels[0]!.detail).toBe('A page on one day.');
});

test('the wheel, the flower and the pen keep their time', () => {
  expect([turned(0), turned(1), turned(2)]).toEqual([0, 7, 7]);
  const steps = Array.from({ length: 200 }, (_, i) => turned(i / 199));
  expect(steps).toEqual([...steps].sort((a, b) => a - b));

  const shapes = [{ date: MONDAY, values: new Map([['sleep', 2]]) }, { date: SUNDAY, values: new Map([['sleep', 8]]) }];
  expect(shapeAt(shapes, 'sleep', 0.3)).toBe(2);
  expect(shapeAt(shapes, 'sleep', 0.725)).toBeCloseTo(5);
  expect(shapeAt(shapes, 'sleep', 5)).toBe(8);
  expect(shapeAt(shapes, 'stress', 1)).toBe(0);

  const [plain, comma] = [penStrokes('ab c'), penStrokes('a, c')];
  expect(comma.at(-1)!).toBeGreaterThan(plain.at(-1)!);
  expect(penTime('x'.repeat(400))).toBe(6.5);
});
