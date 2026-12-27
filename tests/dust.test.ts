import { expect, test } from 'vitest';
import { airTime, DUST, flight, gustAt, letsGo, moonAt, moonPlace, noise, pull, wrapLines } from '../app/src/core/dust.ts';
import { byDay } from '../app/src/core/ratings.ts';

/** Every letter is one wide. */
const measure = (text: string) => text.length;

test('lines break after spaces and dashes, and keep empty lines', () => {
  expect(wrapLines('the long way home', 9, measure).map((line) => line.trimEnd())).toEqual(['the long', 'way home']);
  expect(wrapLines('one\n\ntwo', 9, measure)).toEqual(['one', '', 'two']);
  expect(wrapLines('part-time work', 6, measure).map((line) => line.trimEnd())).toEqual(['part-', 'time', 'work']);
  // A space at the end of a full line hangs over the edge.
  expect(wrapLines('exactly nine', 7, measure)).toEqual(['exactly ', 'nine']);
});

test('a word that is too long is cut, and no letter is lost', () => {
  const text = 'see https://example.com/a/very/long/link ok';
  const lines = wrapLines(text, 10, measure);
  expect(lines.join('')).toBe(text);
  expect(lines.every((line) => line.trimEnd().length <= 10)).toBe(true);
  expect(wrapLines('abc', 0, measure)).toEqual(['a', 'b', 'c']);
});

test('noise is smooth and stays between 0 and 1', () => {
  for (let i = 0; i < 400; i++) {
    const [x, y] = [i * 0.37, i * 0.21];
    expect(noise(x, y)).toBeGreaterThanOrEqual(0);
    expect(noise(x, y)).toBeLessThanOrEqual(1);
    expect(Math.abs(noise(x + 0.01, y) - noise(x, y))).toBeLessThan(0.03);
  }
});

test('the page goes from the top to the bottom, and everything lands before the moon settles', () => {
  const times = Array.from({ length: 3000 }, (_, i) => ({ y: (i % 100) / 99, at: letsGo((i % 37) / 36, (i % 100) / 99, i), air: airTime(i) }));
  const mean = (all: typeof times) => all.reduce((sum, { at }) => sum + at, 0) / all.length;
  expect(mean(times.filter(({ y }) => y < 0.25)) + 0.3).toBeLessThan(mean(times.filter(({ y }) => y > 0.75)));
  for (const { at, air } of times) {
    expect(at).toBeGreaterThanOrEqual(DUST.crumbles[0]);
    expect(at + air).toBeLessThanOrEqual(DUST.settles[0] + 0.02);
  }
  expect(DUST.ends).toBeLessThanOrEqual(2.2);
});

test('a grain starts where the ink was and ends at its place in the moon, without a jump', () => {
  const [from, moon, place] = [{ x: 80, y: 200 }, { x: 230, y: 640 }, { x: 5, y: -8 }];
  const gust = gustAt(from);
  expect(flight(from, gust, moon, place, 0)).toEqual(from);
  expect(flight(from, gust, moon, place, 1)).toEqual({ x: 235, y: 632 });
  let before = from;
  for (let part = 0.01; part <= 1.001; part += 0.01) {
    const now = flight(from, gust, moon, place, part);
    expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(25);
    before = now;
  }
  expect([pull(0), pull(1)]).toEqual([0, 1]);
});

test('the moon ends with the size of the one on the thread', () => {
  expect(moonAt(1.2, 7).radius).toBeGreaterThan(20);
  expect(moonAt(DUST.ends, 7)).toEqual({ radius: 7, above: 0 });
  const lit = (full: number) => Array.from({ length: 800 }, (_, i) => moonPlace(i, 800, 2, full)).filter(({ light }) => light > 0.5).length;
  expect(lit(1)).toBeGreaterThan(lit(0.5));
  expect(lit(0.5)).toBeGreaterThan(lit(0.2));
});

test('ratings are put together by day', () => {
  const days = byDay([
    { measureId: 'sleep', date: '2026-12-20', value: 0 },
    { measureId: 'stress', date: '2026-12-20', value: 7 },
    { measureId: 'sleep', date: '2026-12-21', value: 4 },
  ]);
  expect(days.get('2026-12-20')).toEqual(new Map([['sleep', 0], ['stress', 7]]));
  expect(days.size).toBe(2);
});
