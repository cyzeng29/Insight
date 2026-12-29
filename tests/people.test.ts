import { expect, test } from 'vitest';
import { sentences, wrong } from './people.ts';

test.each(sentences('./spoken-people.txt'))('$said', ({ said, events }) => expect(wrong(said, events)).toBe(''));
