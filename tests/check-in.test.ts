import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import type { Link } from '../app/src/core/patterns.ts';
import type { Measure } from '../app/src/core/ratings.ts';
import { GoesWith } from '../app/src/ui/GoesWith.tsx';
import { angleOf, around, place } from '../app/src/ui/Shape.tsx';
import { average, betterThanUsual, byMeasure, datesBetween, inSentence, lineParts, startOf, stretches } from '../app/src/ui/series.ts';

const sleep: Measure = { id: 'sleep', name: 'Sleep', low: 'Wide awake', high: 'Slept deeply', better: 'high', slot: 1, hidden: false };
const link: Link = { theme: { id: 'run', label: 'running', entryIds: [] }, measure: sleep, withTheme: 7.84, without: 5.1, days: 9, otherDays: 52, when: 'next day' };
const energy: Link = { ...link, measure: { ...sleep, id: 'energy', name: 'Energy' }, when: 'same day' };
const words = (links: Link[]) => renderToStaticMarkup(createElement(GoesWith, { links, entries: [] })).replace(/<[^>]+>/g, '');

test('says what goes together, on how many days, and never why', () => {
  const text = words([energy, { ...energy, theme: { ...link.theme, id: 'tea', label: 'tea' }, days: 1 }]);
  expect(text).toContain('Energy tends to be higher on days you wrote about running.');
  expect(text).toContain('9 days about it 7.8');
  expect(text).toContain('52 other days you wrote 5.1');
  expect(text).toContain('1 day about it');
  expect(text).not.toMatch(/because|makes you|causes|improves/i);
});

test('sleep is said to come after the day that was written about', () => {
  expect(words([link])).toContain('Sleep tends to be higher after days you wrote about running.');
});

test('shows three, and offers the rest', () => {
  const many = ['a', 'b', 'c', 'd', 'e'].map((id): Link => ({ ...energy, theme: { id, label: id, entryIds: [] } }));
  expect(words(many).match(/tends to be/g)).toHaveLength(3);
  expect(words(many)).toContain('Show 2 more');
  expect(words(many.slice(0, 3))).not.toContain('more');
});

test('says so when nothing is clear', () => {
  expect(words([])).toContain('Nothing clear yet');
});

test('a time starts at the first rating, and is never shorter than two weeks', () => {
  const today = '2026-12-27';
  expect(startOf('month', '2026-01-01', today)).toBe('2026-11-28');
  expect(startOf('quarter', '2026-11-01', today)).toBe('2026-11-01');
  expect(startOf('all', '2025-03-04', today)).toBe('2025-03-04');
  expect(startOf('all', '2026-12-26', today)).toBe('2026-12-14');
  expect(startOf('all', undefined, today)).toBe('2026-12-14');
  // Over the end of daylight saving time.
  expect(datesBetween('2026-10-30', '2026-11-03')).toHaveLength(5);
});

test('a day without a rating is a gap, and 0 is a number', () => {
  expect(stretches([null, 0, 4, null, null, 7]).map((part) => part.map(({ value }) => value))).toEqual([[0, 4], [7]]);
  const numbers = byMeasure([{ measureId: 'sleep', date: '2026-12-27', value: 0 }]);
  expect(numbers.get('sleep')!.get('2026-12-27')).toBe(0);
  expect(numbers.get('sleep')!.has('2026-12-26')).toBe(false);
  expect(average([])).toBeNull();
  expect(average([0, 10])).toBe(5);
});

test('scattered ratings leave no line over days that were not rated', () => {
  const dates = datesBetween('2026-11-01', '2026-12-10');
  for (let seed = 1; seed < 60; seed++) {
    const byDate = new Map(dates.flatMap((date, i) => ((i * i * 7 + i * seed) % 11 < 4 ? [[date, i % 10] as const] : [])));
    for (const part of lineParts(dates, byDate)) {
      expect(part.length).toBeGreaterThan(1);
      for (const end of [part[0]!, part.at(-1)!]) expect(byDate.has(dates[end.at]!)).toBe(true);
    }
  }
  expect(lineParts(dates.slice(0, 5), new Map(dates.slice(0, 5).map((date) => [date, 4])))[0]).toHaveLength(5);
});

test('names fit into a sentence', () => {
  expect(['Work-life balance', 'PhD stress', 'TV'].map(inSentence)).toEqual(['work-life balance', 'PhD stress', 'TV']);
});

test('the first corner points up, and the rest go around', () => {
  const [x, y] = place(angleOf(0, 5), 10);
  expect([x, y]).toEqual([0, -10]);
  expect(place(angleOf(1, 4), 10)[0]).toBeCloseTo(10);
});

test('a corner without a number is passed over, and one number makes no line', () => {
  expect(around([5, 5, undefined, 5]).split('L')).toHaveLength(3);
  expect(around([undefined, 5, undefined])).toBe('');
});

test('what is better than usual is said, for stress when it is low, and never what is worse', () => {
  const stress: Measure = { ...sleep, id: 'stress', name: 'Stress', better: 'low' };
  const focus: Measure = { ...sleep, id: 'focus', name: 'Focus' };
  const usual = new Map([['sleep', 5], ['stress', 5], ['focus', 5]]);
  const said = (...values: number[]) => betterThanUsual([sleep, stress, focus], new Map([['sleep', values[0]!], ['stress', values[1]!], ['focus', values[2]!]]), usual);
  expect(said(7, 2, 3)).toBe('Better than usual: sleep and stress.');
  expect(said(7, 2, 8)).toBe('Better than usual: sleep, stress and 1 more.');
  expect(said(3, 9, 5)).toBe('');
  expect(betterThanUsual([sleep], new Map([['sleep', 9]]), new Map())).toBe('');
});
