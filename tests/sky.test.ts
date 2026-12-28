import { describe, expect, test } from 'vitest';
import {
  alongScale, alongTime, aroundThemes, countWords, drift, DRIFT, entryAt, fullness, makeGrains, moonGrain, moonlight, pack, project,
  settle, shareGrains, type Arrangement, type Speck,
} from '../app/src/core/sky.ts';

const SIZE = { width: 353, height: 400 };
const specks = (n: number): Speck[] => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, day: Math.floor(i * 1.6), words: 5 + ((i * 37) % 60) }));
const lastDay = (list: Speck[]) => (list.at(-1)?.day ?? 0) + 1;
const scale = (values: (number | null)[]) => ({ low: 'Calm', high: 'Stretched thin', values, average: 5 });

function expectSound({ spots, labels }: Arrangement, n: number) {
  expect(new Set(spots.map(({ entry }) => entry)).size).toBe(n);
  for (const { x, y, z, r } of spots) {
    expect([x, y, z, r].every(Number.isFinite)).toBe(true);
    expect(r).toBeGreaterThan(0);
    expect(Math.abs(x)).toBeLessThanOrEqual(SIZE.width / 2);
    expect(Math.abs(y)).toBeLessThanOrEqual(SIZE.height / 2);
  }
  for (const { x, y } of labels) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
}

test('counts words in any script, and an apostrophe does not split one', () => {
  expect(countWords('I didn’t run. It’s cold')).toBe(5);
  expect(countWords('Доброе утро')).toBe(2);
  expect(countWords(' … ')).toBe(0);
});

test('gives longer entries more grains, within the budget', () => {
  expect(shareGrains([])).toEqual([]);
  const [short, long] = shareGrains([{ id: 'a', day: 0, words: 5 }, { id: 'b', day: 1, words: 80 }]);
  expect(long!).toBeGreaterThan(short! * 4);
  for (const n of [1, 42, 1000]) {
    const total = shareGrains(specks(n)).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThan(8000);
    if (n > 5) expect(total).toBeGreaterThan(4000);
  }
});

describe.each([0, 1, 3, 42, 1000])('with %i entries', (n) => {
  const list = specks(n);
  const themes = n < 3 ? [] : [
    { label: 'running', entries: list.map((_, i) => i).filter((i) => i % 3 === 0) },
    { label: 'Grandma', entries: list.map((_, i) => i).filter((i) => i % 4 === 0) },
  ];
  test('every arrangement has a place for each of them', () => {
    expectSound(alongTime(list, lastDay(list), SIZE), n);
    expectSound(aroundThemes(list, themes, lastDay(list), SIZE), n);
    expectSound(aroundThemes(list, [], lastDay(list), SIZE), n);
    expectSound(alongScale(list, scale(list.map((_, i) => (i % 5 ? i % 11 : null))), themes, SIZE, lastDay(list)), n);
    expectSound(alongScale(list, scale(list.map(() => null)), themes, SIZE, lastDay(list)), n);
  });
});

test('time runs outward along one thread, to a dark moon for tonight', () => {
  const list = specks(42);
  const { spots, lines, labels } = alongTime(list, lastDay(list), SIZE);
  const out = spots.map(({ x, y }) => Math.hypot(x, y / 1.3));
  expect(out[41]!).toBeGreaterThan(out[20]!);
  expect(out[20]!).toBeGreaterThan(out[2]!);
  const thread = lines.find(({ kind }) => kind === 'thread')!;
  expect(thread.days).toEqual([...thread.days!].sort((a, b) => a - b));
  expect(labels.map(({ text }) => text)).toContain('tonight');
  expect(alongTime(list, list[41]!.day, SIZE).lines.map(({ kind }) => kind)).toEqual(['thread']);
});

test('an entry with two themes is split over both, and words fit in their rings', () => {
  const list = specks(12);
  const { spots, labels } = aroundThemes(list, [{ label: 'running', entries: [0, 1, 2, 3] }, { label: 'Grandma', entries: [3, 4] }], 20, SIZE);
  expect(spots.filter(({ entry }) => entry === 3)).toHaveLength(2);
  expect(labels.filter(({ kind }) => kind === 'word').map(({ text, theme }) => [text, theme])).toEqual([['running', 0], ['Grandma', 1]]);
  expect(labels.at(-1)!.text).toBe('everything else');
});

test('rings do not touch and stay inside', () => {
  const rings = pack([16, 9, 7, 7, 6, 5, 4, 3].map((weight) => ({ weight, least: 36 })), SIZE);
  rings.forEach((a, i) => {
    expect(Math.abs(a.x) + a.r).toBeLessThanOrEqual(SIZE.width / 2 + 0.01);
    expect(Math.abs(a.y) + a.r).toBeLessThanOrEqual(SIZE.height / 2 + 0.01);
    for (const b of rings.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
  });
});

test('a higher rating is higher up, and a word sits at the average of its days', () => {
  const list = specks(12);
  const themes = [{ label: 'running', entries: [0, 1, 2, 8, 9] }, { label: 'rare', entries: [3, 4, 6, 7] }];
  const { spots, labels, lines } = alongScale(list, scale([10, 9, 8, 0, 1, null, 5, 5, 9, 9, null, null]), themes, SIZE, 14);
  const y = (entry: number) => spots.find((spot) => spot.entry === entry)!.y;
  expect(y(0)).toBeLessThan(y(2));
  expect(y(2)).toBeLessThan(y(6));
  expect(y(6)).toBeLessThan(y(3));
  expect(y(5)).toBeGreaterThan(y(3));
  expect(labels.filter(({ kind }) => kind === 'word').map(({ text }) => text)).toEqual(['running']);
  const [top, , bottom] = lines.filter(({ kind }) => kind === 'rule').map(({ points }) => points[1]!);
  expect(lines.find(({ kind }) => kind === 'lead')!.points[1]).toBeCloseTo(bottom! + (top! - bottom!) * 0.9, 3);
  // The words at the side say what they stand for, above the first one.
  expect(labels.find(({ text }) => text === 'average on\ndays with')!.y).toBeLessThan(labels.find(({ text }) => text === 'running')!.y);
  const none = alongScale(list, scale(list.map(() => 5)), [themes[1]!], SIZE, 14).labels.map(({ text }) => text);
  expect(none).not.toContain('average on\ndays with');
});

test('a moon is as full as its entry is long', () => {
  const [thin, half, full] = fullness([{ id: '', day: 0, words: 2 }, { id: '', day: 0, words: 30 }, { id: '', day: 0, words: 60 }, { id: '', day: 0, words: 60 }]);
  expect(thin!).toBeLessThan(half!);
  expect(full).toBe(1);
  const lit = (part: number) => Array.from({ length: 300 }, (_, i) => moonGrain(i, 300, 1)).filter((g) => !g.dust && moonlight(g, part) > 0.5).length;
  expect(lit(1)).toBeGreaterThan(lit(0.5) * 1.6);
  expect(lit(0.5)).toBeGreaterThan(lit(0.2) * 1.6);
});

describe('drift', () => {
  function journey(fps: number) {
    const grains = makeGrains(200);
    for (let i = 0; i < 200; i++) {
      grains.at.set([i - 100, -100, 0], i * 3);
      grains.goal.set([100 - i, 100, 20], i * 3);
      grains.colorGoal.set([1, 1, 1, 1], i * 4);
      grains.leaves[i] = i / 400;
    }
    let time = 0;
    let farthest = 0;
    while (drift(grains, time, 1 / fps) && time < 10) {
      time += 1 / fps;
      for (let i = 0; i < 600; i += 3) farthest = Math.max(farthest, Math.abs(grains.at[i]! - (i / 3 - 100) * (1 - 2 * Math.min(1, time / DRIFT))));
    }
    return { grains, time, farthest };
  }
  test.each([30, 60, 120])('everything arrives and then rests, at %i frames a second', (fps) => {
    const { grains, time } = journey(fps);
    expect(time).toBeGreaterThan(DRIFT * 0.9);
    expect(time).toBeLessThan(DRIFT + 2.5);
    expect(grains.at).toEqual(grains.goal);
    expect([...grains.color]).toEqual([...grains.colorGoal]);
  });
  test('does not go in a straight line', () => expect(journey(60).farthest).toBeGreaterThan(40));
  test('can be skipped', () => {
    const grains = makeGrains(2);
    grains.goal.set([1, 2, 3, 4, 5, 6]);
    settle(grains);
    expect(drift(grains, 0, 0.016)).toBe(false);
    expect(grains.at).toEqual(grains.goal);
  });
});

test('a finger finds the nearest entry that is shown, also when the picture is turned', () => {
  const spots = [{ entry: 0, x: 0, y: 0, z: 0, r: 8 }, { entry: 1, x: 100, y: 0, z: 80, r: 8 }];
  const camera = { yaw: 0.4, pitch: 0.1, lift: 12 };
  const { x, y } = project(100, 0, 80, camera);
  expect(entryAt(spots, camera, x + 5, y, () => true)).toBe(1);
  expect(entryAt(spots, camera, x + 5, y, (entry) => entry !== 1)).toBe(null);
  expect(entryAt(spots, camera, 0, 190, () => true)).toBe(null);
});
