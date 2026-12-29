import { expect, test } from 'vitest';
import type { LifeItem } from '../app/src/core/life.ts';
import { fitNear, freeParts, hoursLine, ordersFor, partsIn, slotAt } from '../app/src/core/rail.ts';
import { ringAt, sightOf } from '../app/src/core/wheel.ts';

const at = (hours: number, day = 0) => (day * 24 + hours) * 60;
const span = (from: number, to: number, day = 0) => ({ start: at(from, day), end: at(to, day) });
const item = (over: Partial<LifeItem>): LifeItem => ({
  id: 'a', type: 'bucket', title: 'Pottery', estimateMinutes: 60, target: null, since: '2026-01-01', doneOn: null, hiddenUntil: null,
  progress: 0, history: [], plannedFor: null, plannedDates: [], ...over,
});

test('today is free from the next quarter of an hour, and a coming day all day long', () => {
  const blocks = [span(11, 12), span(15, 17.5)];
  expect(freeParts(blocks, 0, at(13) + 44)).toEqual([span(13.75, 15), span(17.5, 24)]);
  expect(freeParts(blocks, 1, at(13))).toEqual([span(0, 24, 1)]);
  expect(freeParts(blocks, -1, at(13))).toEqual([]);
});

test('free time by day ends at bedtime, and nothing is offered in the past or over a plan', () => {
  const blocks = [span(15, 17.5)];
  expect(slotAt(blocks, at(19), at(13))).toEqual(span(17.5, 22));
  expect(slotAt(blocks, at(23), at(13))).toEqual(span(17.5, 24));
  expect(slotAt(blocks, at(16), at(13))).toBeNull();
  expect(slotAt(blocks, at(9), at(13))).toBeNull();
  // An empty day begins in the morning.
  expect(slotAt([], at(15, 1), at(13))).toEqual(span(8, 22, 1));
});

test('several things fit into one slot, each next to the last', () => {
  const slot = span(17.5, 22);
  expect(fitNear([slot], at(18), 60)).toBe(at(18));
  const left = partsIn(slot, freeParts([span(18, 19)], 0, at(13)));
  expect(left).toEqual([span(17.5, 18), span(19, 22)]);
  expect(fitNear(left, at(19), 90)).toBe(at(19));
  // Close to the end it moves up until it fits.
  expect(fitNear(left, at(21.5), 60)).toBe(at(21));
  expect(fitNear(left, at(19), 240)).toBeNull();
});

test('the rail has what is still open, never what is done, planned, set aside or dangerous', () => {
  const run = item({ id: 'run', type: 'resolution', title: 'Run', target: { count: 2, period: 'week' }, progress: 1 });
  const names = (items: LifeItem[], date = '2026-12-28') => ordersFor(items, date, '2026-12-28').map(({ id }) => id);
  expect(names([item({}), run])).toEqual(['run', 'a']);
  expect(names([{ ...run, progress: 2 }])).toEqual([]);
  expect(names([{ ...run, plannedDates: ['2026-12-30'] }])).toEqual([]);
  // The next week counts anew.
  expect(names([{ ...run, progress: 2 }], '2027-01-04')).toEqual(['run']);
  expect(names([item({ doneOn: '2026-12-01' }), item({ plannedDates: ['2026-12-30'] }), item({ hiddenUntil: '2027-01-02' }), item({ title: 'kill myself' })])).toEqual([]);
});

test('lengths in words', () => {
  expect([30, 60, 90, 180].map(hoursLine)).toEqual(['30 min', '1 hr', '1.5 hrs', '3 hrs']);
});

test('the part of the ring that can be seen is known at every zoom, also where its hole is just narrower than the edges', () => {
  for (let zoom = 0; zoom <= 1; zoom += 0.005) expect(sightOf(ringAt(zoom), 212.5)).toBeGreaterThan(0.2);
  expect(sightOf(ringAt(0), 212.5)).toBe(Infinity);
});
