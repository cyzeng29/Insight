import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import type { Link } from '../app/src/core/patterns.ts';
import type { Measure } from '../app/src/core/ratings.ts';
import { angleOf, place } from '../app/src/ui/Flower.tsx';
import { GoesWith } from '../app/src/ui/GoesWith.tsx';
import { average, byMeasure, datesBetween, inSentence, startOf, stretches } from '../app/src/ui/series.ts';

const sleep: Measure = { id: 'sleep', name: 'Sleep', low: 'Wide awake', high: 'Slept deeply', better: 'high', slot: 1, hidden: false };
const link: Link = { theme: { id: 'run', label: 'running', entryIds: [] }, measure: sleep, withTheme: 7.84, without: 5.1, days: 9, otherDays: 52 };
const words = (links: Link[]) => renderToStaticMarkup(createElement(GoesWith, { links, entries: [] })).replace(/<[^>]+>/g, '');

test('says what goes together, on how many days, and never why', () => {
  const text = words([link, { ...link, theme: { ...link.theme, id: 'tea', label: 'tea' }, days: 1 }]);
  expect(text).toContain('On days “running” came up, your average for sleep was 7.8. On other days, 5.1. (9 days)');
  expect(text).toContain('(1 day)');
  expect(text).not.toMatch(/because|makes you|causes|improves/i);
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

test('names fit into a sentence', () => {
  expect(['Work-life balance', 'PhD stress', 'TV'].map(inSentence)).toEqual(['work-life balance', 'PhD stress', 'TV']);
});

test('the first petal points up, and the rest go around', () => {
  const [x, y] = place(angleOf(0, 5), 10);
  expect([x, y]).toEqual([0, -10]);
  expect(place(angleOf(1, 4), 10)[0]).toBeCloseTo(10);
});
