import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { addDays } from '../app/src/core/dates.ts';
import type { Rating } from '../app/src/core/ratings.ts';
import { MOST_WEEKS, seasonFact, seasonOf } from '../app/src/core/season.ts';
import { THEMES } from '../app/src/core/settings.ts';

/** A Sunday. */
const TODAY = '2026-12-27';
const rate = (date: string, value: number, measureId = 'sleep'): Rating => ({ measureId, date, value });
/** Every day of these weeks has the same number. The first one starts on Monday, November 9. */
const weeksOf = (...values: number[]) => values.flatMap((value, week) => Array.from({ length: 7 }, (_, day) => rate(addDays('2026-11-09', week * 7 + day), value)));
const fact = (ratings: Rating[], { name = 'Sleep', better = 'high' as 'high' | 'low', unsaid = [] as string[], today = '2026-12-14' } = {}) =>
  seasonFact(seasonOf(ratings, 'sleep', today), { name, better }, today, new Set(unsaid));

test('every week since the first rating is a row, also for another measure and with nothing in it', () => {
  const ratings = [rate('2026-12-08', 9), rate('2026-12-13', 0), rate(TODAY, 5), rate('2026-12-16', 3, 'stress')];
  const weeks = seasonOf(ratings, 'sleep', TODAY);
  expect(weeks.map(({ monday }) => monday)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
  expect(weeks[0]!.days.map(({ value }) => value)).toEqual([undefined, 9, undefined, undefined, undefined, undefined, 0]);
  expect(weeks[2]!.days[6]).toEqual({ date: TODAY, value: 5 });
  expect(seasonOf(ratings, 'stress', TODAY).map(({ monday }) => monday)).toEqual(weeks.map(({ monday }) => monday));
  expect(seasonOf([], 'sleep', TODAY)).toEqual([]);
});

test('a long time shows its last weeks, and nothing from the future', () => {
  const long = Array.from({ length: 200 }, (_, i) => rate(addDays(TODAY, 3 - i), 10));
  const weeks = seasonOf(long, 'sleep', TODAY);
  expect(weeks).toHaveLength(MOST_WEEKS);
  expect(weeks.at(-1)!.monday).toBe('2026-12-21');
  expect(seasonOf([rate(addDays(TODAY, 1), 4)], 'sleep', TODAY)).toEqual([]);
});

test('weeks stay whole when the clocks change', () => {
  const weeks = seasonOf([rate('2026-10-20', 4), rate('2026-11-10', 6)], 'sleep', '2026-11-10');
  expect(weeks.map(({ monday }) => monday)).toEqual(['2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09']);
});

test('a week has an average from four rated days on', () => {
  const some = (days: number) => seasonOf(weeksOf(6).slice(0, days), 'sleep', '2026-11-15')[0]!.mean;
  expect([some(3), some(4), some(7)]).toEqual([undefined, 6, 6]);
});

test('says which week was best, when one is clearly ahead', () => {
  expect(fact(weeksOf(6, 8, 5, 6))).toBe('Your best sleep was in the week of Nov 16.');
  expect(fact(weeksOf(6, 8, 5, 6), { name: 'Energy' })).toBe('You had the most energy in the week of Nov 16.');
  expect(fact(weeksOf(6, 8, 5, 6), { name: 'Focus' })).toBe('Focus was highest in the week of Nov 16.');
  expect(fact(weeksOf(6, 8, 5, 6), { name: 'Work-life balance' })).toBe('Highest in the week of Nov 16.');
  // Low stress is the pleasant end.
  expect(fact(weeksOf(6, 8, 2, 6), { name: 'Stress', better: 'low' })).toBe('Stress was lowest in the week of Nov 23.');
});

test('says nothing when nothing stands out, or too little is known', () => {
  expect(fact(weeksOf(6, 7, 7, 6))).toBeUndefined();
  expect(fact(weeksOf(6, 8, 6))).toBeUndefined();
  // Two days are not a week.
  expect(fact([...weeksOf(6, 5, 6, 6), rate('2026-12-07', 10), rate('2026-12-08', 10)], { today: '2026-12-20' })).toBeUndefined();
  // This week may still change.
  expect(fact(weeksOf(6, 5, 6, 6, 9), { today: '2026-12-13' })).toBeUndefined();
});

test('says nothing about hard weeks', () => {
  // The best of hard weeks is not called good.
  expect(fact(weeksOf(2, 5, 1, 2))).toBeUndefined();
  expect(fact(weeksOf(6, 8, 5, 6), { unsaid: ['2026-11-18'] })).toBeUndefined();
  expect(fact(weeksOf(6, 8, 5, 6), { unsaid: ['2026-11-25'] })).toBeDefined();
});

const css = readFileSync('app/src/ui/themes.css', 'utf8');
const own = readFileSync('app/src/ui/lab/season.css', 'utf8');
const [, least, more] = own.match(/calc\((\d+)% \+ var\(--part\) \* (\d+)%\)/)!.map(Number);
const ground = Number(own.match(/--ground: color-mix\(in srgb, var\(--text\) (\d+)%/)![1]) / 100;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], part: number) => a.map((one, i) => one * part + b[i]! * (1 - part));
const light = (color: number[]) => color.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test.each(THEMES)('%s: every number can be read on its color, and a higher one is always stronger', (theme) => {
  const block = css.split(`[data-theme='${theme}']`)[1]!.split('}')[0]!;
  const color = (name: string) => rgb(block.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))![1]!);
  const text = color('text');
  const base = theme === 'light' || theme === 'beach' ? [255, 255, 255] : mix(text, color('bg'), ground);
  for (const slot of [1, 2, 3, 4, 5, 6]) {
    const found = Array.from({ length: 11 }, (_, value) => contrast(text, mix(color(`m${slot}`), base, (least! + (value / 10) * more!) / 100)));
    expect(Math.min(...found), `m${slot}`).toBeGreaterThanOrEqual(4.5);
    // Always in one direction, so that it can be seen without its hue.
    expect(found).toEqual([...found].sort((a, b) => b - a));
  }
});
