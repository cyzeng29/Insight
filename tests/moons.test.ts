import { expect, test } from 'vitest';
import type { Entry } from '../app/src/core/journal.ts';
import { monthFrom, monthWeeks, moonName, moonPath, moonsLine, nights, passing, SKY, spotsFor } from '../app/src/core/moons.ts';

let made = 0;
const entry = (words: number, date: string, aiCheck: Entry['aiCheck'] = 'settled', text = 'word '.repeat(words).trim()): Entry => ({
  id: `m${++made}`, text, date, createdAt: `${date}T20:00:0${made % 10}.000Z`, updatedAt: '', questionId: null, tags: [], aiCheck,
});
const text = ({ lead, accent }: { lead: string; accent: string }) => `${lead} ${accent}`;

test('a moon is as full as the night was long, by the journal’s own measure', () => {
  const all = nights([entry(2, '2026-12-01'), entry(50, '2026-12-02'), entry(60, '2026-12-03'), entry(100, '2026-12-04'), entry(120, '2026-12-05')]);
  const full = [...all.values()].map((night) => night.full);
  expect(full).toEqual([...full].sort((a, b) => a - b));
  expect(full[0]).toBe(0.18);
  expect(full.at(-1)).toBe(1);
  expect(full.map(moonName)).toEqual(['a crescent moon', 'a crescent moon', 'a half moon', 'a full moon', 'a full moon']);
  // A few words are no full moon because there is nothing longer yet.
  expect(nights([entry(4, '2026-12-01')]).get('2026-12-01')!.full).toBeLessThan(0.3);
});

test('two pages of one night are one moon, and what was flagged is none', () => {
  const all = nights([entry(10, '2026-12-01'), entry(15, '2026-12-01'), entry(80, '2026-12-02', 'flagged'), entry(0, '2026-12-03', 'waiting', 'I want to kill myself')]);
  expect([...all.keys()]).toEqual(['2026-12-01']);
  expect(all.get('2026-12-01')).toMatchObject({ words: 25 });
  expect(all.get('2026-12-01')!.entries).toHaveLength(2);
});

test('a month is laid out in weeks from Monday', () => {
  const december = monthWeeks('2026-12-27');
  expect(december).toHaveLength(5);
  expect(december[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  expect(december.flat().filter(Boolean)).toHaveLength(31);
  expect(monthWeeks('2026-11-01')).toHaveLength(6);
  expect(monthWeeks('2027-02-10')).toHaveLength(4);
  expect(monthFrom('2026-12-31', -1)).toBe('2026-11-01');
  expect(monthFrom('2026-12-31', 2)).toBe('2027-02-01');
});

test('the title says only what is true', () => {
  const today = '2026-12-27';
  const line = (...entries: Entry[]) => text(moonsLine('2026-12-01', nights(entries), today));
  const long = (date: string) => entry(90, date);
  expect(line(long('2026-12-01'), long('2026-12-02'), entry(5, '2026-12-03'))).toBe('Some nights you filled the page.');
  expect(line(long('2026-12-01'), entry(5, '2026-12-03'), long('2026-11-03'))).toBe('One night you filled the page.');
  expect(line(entry(5, '2026-12-01'), entry(6, '2026-12-03'))).toBe('Some nights left a light.');
  expect(line(entry(5, '2026-12-01'))).toBe('One night left a light.');
  expect(line()).toBe('Tonight is still open.');
  expect(text(moonsLine('2026-11-01', nights([]), today))).toBe('No moons in November.');
  // Something was written, but no picture shows it.
  expect(text(moonsLine('2026-12-01', nights([]), today, new Set(['2026-12-27'])))).toBe('The nights of December.');
  expect(text(moonsLine('2026-11-01', nights([]), today, new Set(['2026-12-27'])))).toBe('No moons in November.');
});

test('moons are drawn from the right', () => {
  expect(moonPath(10, 0)).toBe('');
  // A thin moon curves the same way inside as outside, and a fat one the other way.
  expect(moonPath(10, 0.25)).toBe('M 0 -10 A 10 10 0 0 1 0 10 A 5.00 10 0 0 0 0 -10');
  expect(moonPath(10, 0.75)).toBe('M 0 -10 A 10 10 0 0 1 0 10 A 5.00 10 0 0 1 0 -10');
});

test('the sky passes from month to month', () => {
  const all = nights([entry(90, '2026-12-01'), entry(90, '2026-11-02')]);
  const look = (month: string, values?: Map<string, number>) => spotsFor({ weeks: monthWeeks(month), nights: all, today: '2026-12-27', values });
  const [december, november] = [look('2026-12-01'), look('2026-11-01')];
  expect(december[1]).toMatchObject({ full: 1, r: SKY.r, rated: 0 });
  expect(december[0]!.r).toBe(0);
  expect(december[28]!.r).toBe(SKY.dot);
  // Every row fits, also in a month of six weeks.
  expect(Math.max(...november.map(({ y }) => y))).toBeLessThan(SKY.height);
  expect(passing(december, november, 0, -1)[1]!.full).toBe(1);
  expect(passing(december, november, 0.55, -1)[1]!.full).toBeLessThan(1);
  expect(passing(december, november, 1, -1)).toEqual(november);
  for (const spot of passing(december, november, 0.999, 1)) expect(spot.full).toBeLessThanOrEqual(1);

  const rated = look('2026-12-01', new Map([['2026-12-01', 7], ['2026-12-02', 0]]));
  expect(rated[1]).toMatchObject({ arc: 0.7, rated: 1, full: 1 });
  expect(rated[2]).toMatchObject({ arc: 0, rated: 1, full: 0 });
  expect(rated[3]!.rated).toBe(0);
});
