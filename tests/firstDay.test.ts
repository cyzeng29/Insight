import { expect, test } from 'vitest';
import { hasPast } from '../app/src/core/firstDay.ts';

test('there is a past once anything is from before today', () => {
  expect(hasPast([], '2026-12-27')).toBe(false);
  expect(hasPast([{ date: '2026-12-27' }], '2026-12-27')).toBe(false);
  expect(hasPast([{ date: '2026-12-27' }, { date: '2026-12-26' }], '2026-12-27')).toBe(true);
});
