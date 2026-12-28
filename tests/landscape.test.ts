import { expect, test } from 'vitest';
import { camera, depthOf, depthOfRidge, land, makeRoom, MOST_PITCH, MOST_YAW, VIEWS } from '../app/src/core/landscape.ts';

const FRAME = { left: 30, top: 10, width: 260, height: 280 };

test('a ridge is softer than its days, and never higher or lower than they are', () => {
  const byDay = new Map(Array.from({ length: 60 }, (_, i) => [i, i % 2 ? 9 : 3]));
  const [only, ...more] = land(byDay, 59);
  expect(more).toEqual([]);
  expect([only!.points[0]!.day, only!.points.at(-1)!.day]).toEqual([0, 59]);
  for (const { value } of only!.points) expect(Math.abs(value - 6)).toBeLessThan(1.5);
  // Flat stays flat, so an average of 10 is as high as 10.
  for (const { value } of land(new Map([[0, 10], [1, 10], [2, 10]]), 13)[0]!.points) expect(value).toBeCloseTo(10);
});

test('a few missed days are bridged, and a longer time without ratings is a gap', () => {
  expect(land(new Map(), 13)).toEqual([]);
  const parts = land(new Map([[0, 5], [1, 6], [3, 4], [9, 7]]), 13);
  expect(parts.map(({ points }) => [points[0]!.day, points.at(-1)!.day])).toEqual([[0, 3], [8.6, 9.4]]);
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
