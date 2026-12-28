import { describe, expect, it } from 'vitest';
import { borrowed, daysFor, goodDays, keepLine, layOver } from '../app/src/core/borrow.ts';
import type { Entry } from '../app/src/core/journal.ts';
import type { Measure, Rating } from '../app/src/core/ratings.ts';
import type { Occurrence } from '../app/src/core/schedule.ts';

const TODAY = '2026-12-28';
const NEXT = '2026-12-29';
const measure = (id: string, better: 'high' | 'low', slot: number): Measure => ({ id, name: id, low: '', high: '', better, slot, hidden: false });
const MEASURES = [measure('Rest', 'high', 1), measure('Stress', 'low', 2)];
const rate = (date: string, rest: number, stress: number): Rating[] => [{ measureId: 'Rest', date, value: rest }, { measureId: 'Stress', date, value: stress }];
const one = (title: string, date: string, start: number, end: number, over: Partial<Occurrence> = {}): Occurrence => ({
  eventId: `${title} ${date}`, title, kind: 'life', date, allDay: false, start, end, openEnded: false, repeats: false, lifeItemId: null, ...over,
});
const entry = (date: string, text: string, aiCheck: Entry['aiCheck'] = 'settled') => ({ id: date, date, text, aiCheck }) as Entry;
const dates = (list: { date: string }[]) => list.map(({ date }) => date);

describe('good days', () => {
  const past = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((date) => one('Walk', date, 480, 540));

  it('are rated well, the best first, and had something for life', () => {
    const ratings = [...rate('2026-12-01', 8, 3), ...rate('2026-12-02', 9, 1), ...rate('2026-12-03', 4, 8), ...rate('2026-12-20', 10, 0), ...rate(TODAY, 10, 0)];
    const days = goodDays(MEASURES, ratings, [], [...past, one('Walk', TODAY, 480, 540)], TODAY, null);
    expect(dates(days)).toEqual(['2026-12-02', '2026-12-01']);
    expect(days[0]!.best).toEqual({ name: 'Rest', value: 9 });
  });

  it('never are days with a hard page, a very low number, or the support card', () => {
    const ratings = ['2026-12-01', '2026-12-02', '2026-12-03'].flatMap((date) => rate(date, 9, 1)).concat(rate('2026-12-04', 10, 8));
    const entries = [entry('2026-12-01', 'Fine.', 'flagged'), entry('2026-12-02', 'I want to kill myself.')];
    expect(goodDays(MEASURES, ratings, entries, past, TODAY, '2026-12-03')).toEqual([]);
  });

  it('leave out words of danger, work and whole days', () => {
    const odd = [one('Kill myself', '2026-12-01', 480, 540), one('Slides', '2026-12-01', 480, 540, { kind: 'work' }), one('Trip', '2026-12-01', 0, 1440, { allDay: true })];
    expect(goodDays(MEASURES, rate('2026-12-01', 9, 1), [], odd, TODAY, null)).toEqual([]);
  });
});

describe('laying a day over another', () => {
  const life = [one('Walk', '2026-12-01', 480, 540), one('Market', '2026-12-01', 630, 720), one('Cook', '2026-12-01', 1080, 1140), one('Read', '2026-12-01', 1200, 1260)];
  const planned = [one('Lecture', NEXT, 660, 750, { kind: 'work' }), one('Cook', NEXT, 1000, 1060), one('Dinner', NEXT, 1230, 1300)];

  it('says what fits and what is in the way, and leaves out what is planned already', () => {
    expect(layOver(life, planned, NEXT).map(({ one: { title }, taken }) => [title, taken])).toEqual([
      ['Walk', null], ['Market', 'work is there'], ['Read', 'Dinner is there'],
    ]);
  });

  it('offers only days that give something', () => {
    const day = (date: string, some: Occurrence[]) => ({ date, best: { name: 'Rest', value: 9 }, life: some });
    const days = [day('a', [life[1]!]), day('b', [life[0]!]), day('c', [life[0]!, one('Swim', 'c', 900, 960)])];
    expect(dates(daysFor(days, planned, NEXT))).toEqual(['c', 'b']);
  });

  it('copies one event, and keeps its item only if that can be done again', () => {
    const run = one('Run', '2026-12-01', 1400, 1470, { lifeItemId: 'r', repeats: true });
    expect(borrowed(run, NEXT, new Set(['r']))).toMatchObject({ title: 'Run', kind: 'life', date: NEXT, startTime: '23:20', endTime: '00:30', repeatDays: [], lifeItemId: 'r' });
    expect(borrowed(run, NEXT, new Set()).lifeItemId).toBeNull();
    expect([0, 1, 2, 7].map(keepLine)).toEqual(['Choose what to keep', 'Keep this one', 'Keep these two', 'Keep these 7']);
  });
});
