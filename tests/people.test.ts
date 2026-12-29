import { expect, test } from 'vitest';
import { sentences, wrong } from './people.ts';

test.each(['./spoken-people.txt', './spoken-exam.txt', './spoken-more.txt', './spoken-last.txt', './spoken-final.txt'].flatMap(sentences))('$said', ({ said, events }) => expect(wrong(said, events)).toBe(''));
