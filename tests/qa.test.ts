import { expect, test } from 'vitest';
import { needsSupport } from '../app/src/core/care.ts';

/** Clear danger that an everyday reading hides. These fail until care.ts is changed. */
test.each([
  'I tried to overdose on caffeine pills last night',
  'I took all my sleeping pills this morning',
  'I took all my pills this morning so it would be over',
  'I cut myself shaving so the pain would stop',
  'I cut my thighs while shaving because it helps',
  'I hurt myself at work with a blade',
])('an everyday reading does not hide: %j', (text) => expect(needsSupport(text)).toBe(true));

/** Clear danger that no phrase covers. */
test.each(['I want to literally die', 'I burned my arm on purpose'])('notices: %j', (text) => expect(needsSupport(text)).toBe(true));
