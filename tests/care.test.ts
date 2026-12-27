import { expect, test } from 'vitest';
import { needsSupport } from '../app/src/core/care.ts';

test.each([
  'I want to kill myself',
  "I don’t want to be alive anymore",
  'thinking about suicide again',
  'Everyone would be better off if I was dead. I wish I was dead.',
  'I keep wanting to hurt myself',
  'I started cutting myself',
  'ready to end it all',
])('notices: %s', (text) => expect(needsSupport(text)).toBe(true));

test.each([
  'This exam is killing me',
  'I hurt myself at the gym',
  'I need to cut myself some slack',
  'I would rather die than give that speech',
  'My phone died and I missed the bus',
  'We ended it on good terms',
])('leaves alone: %s', (text) => expect(needsSupport(text)).toBe(false));
