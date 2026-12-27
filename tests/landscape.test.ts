import { expect, test } from 'vitest';
import { camera, depthOf, depthOfRidge, makeRoom, MOST_PITCH, MOST_YAW, ridge, VIEWS } from '../app/src/core/landscape.ts';

const FRAME = { left: 30, top: 10, width: 260, height: 280 };

test('a ridge passes through every rated day and stays between its neighbours', () => {
  const byDay = new Map([[0, 3], [1, 8], [2, 8], [3, 0], [4, 10]]);
  const [only, ...more] = ridge(byDay);
  expect(more).toEqual([]);
  for (const [day, value] of byDay) expect(only!.points.find((point) => Math.abs(point.day - day) < 1e-9)!.value).toBeCloseTo(value, 9);
  for (const { day, value } of only!.points) {
    const [a, b] = [byDay.get(Math.floor(day + 1e-9))!, byDay.get(Math.ceil(day - 1e-9))!];
    expect(value).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
    expect(value).toBeLessThanOrEqual(Math.max(a, b) + 1e-9);
  }
});

test('a missed day is bridged, and a longer time without ratings is a gap', () => {
  expect(ridge(new Map())).toEqual([]);
  const stretches = ridge(new Map([[0, 5], [1, 6], [3, 4], [9, 7]]));
  expect(stretches.map(({ bridged, points }) => [bridged, points[0]!.day, points.at(-1)!.day])).toEqual([
    [false, 0, 1],
    [true, 1, 3],
    [false, 8.7, 9.3],
  ]);
});

test('always fits its frame', () => {
  for (const view of [...Object.values(VIEWS), { yaw: MOST_YAW, pitch: MOST_PITCH }, { yaw: -MOST_YAW, pitch: 0 }, { yaw: 0.05, pitch: 0.02 }]) {
    const at = camera(view, FRAME, 5);
    for (const along of [0, 1]) for (const height of [0, 10]) for (const depth of [0, 0.5, 1]) {
      const { x, y } = at(along, height, depth);
      expect(x).toBeGreaterThan(FRAME.left - 1);
      expect(x).toBeLessThan(FRAME.left + FRAME.width + 1);
      expect(y).toBeGreaterThan(FRAME.top - 1);
      expect(y).toBeLessThan(FRAME.top + FRAME.height + 1);
    }
  }
});

test('from the front it is a plain graph: straight days, level lines, one lane for each measure', () => {
  expect(depthOf(VIEWS.front)).toBe(0);
  const at = camera(VIEWS.front, FRAME, 3);
  expect(at(0.25, 0, 0).x - at(0, 0, 0).x).toBeCloseTo(at(1, 0, 1).x - at(0.75, 0, 1).x);
  expect(at(0, 7, 0).y).toBeCloseTo(at(1, 7, 0).y);
  // The top of a lane is below the bottom of the one before.
  for (const i of [1, 2]) expect(at(0, 10, depthOfRidge(i, 3)).y).toBeGreaterThan(at(0, 0, depthOfRidge(i - 1, 3)).y);
});

test('names get room and keep their order', () => {
  expect(makeRoom([50, 52, 51], 15, 0, 200)).toEqual([50, 80, 65]);
  expect(makeRoom([190, 195], 15, 0, 200)).toEqual([185, 200]);
});
