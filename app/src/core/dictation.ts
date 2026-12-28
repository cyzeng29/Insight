/** Spoken words on their way into a text that can be typed in at the same time. */
export interface Talk {
  text: string;
  /** Where the live guess stands in the text. The next one takes its place. */
  from: number;
  to: number;
  /** How many words of this phrase are settled already, because the text around them was changed by hand. */
  kept: number;
}

export const startTalk = (text: string, cursor = text.length): Talk => ({ text, from: cursor, to: cursor, kept: 0 });

/** Shows what was heard so far. It replaces the last guess. */
export function guess(talk: Talk, heard: string): Talk {
  const words = heard.trim().split(/\s+/).filter(Boolean).slice(talk.kept).join(' ');
  const before = talk.text.slice(0, talk.from);
  const after = talk.text.slice(talk.to);
  const piece = words && fit(before, words, after);
  return { ...talk, text: before + piece + after, to: talk.from + piece.length };
}

/** A phrase that will not change anymore. The next one goes behind it. */
export function phrase(talk: Talk, heard: string): Talk {
  const next = guess(talk, heard);
  // Behind the words, but before a space that belongs to what follows.
  const end = next.text.slice(next.from, next.to).endsWith(' ') ? next.to - 1 : next.to;
  return { text: next.text, from: end, to: end, kept: 0 };
}

/** The user typed while talking. What was typed stays, wherever it is. */
export function typed(talk: Talk, text: string): Talk {
  const old = talk.text;
  let start = 0;
  while (start < Math.min(old.length, text.length) && old[start] === text[start]) start++;
  let tail = 0;
  while (tail < Math.min(old.length, text.length) - start && old[old.length - 1 - tail] === text[text.length - 1 - tail]) tail++;
  const end = old.length - tail;
  const more = text.length - old.length;
  if (start >= talk.to) return { ...talk, text };
  if (end <= talk.from) return { ...talk, text, from: talk.from + more, to: talk.to + more };
  // The guess itself was changed. It now belongs to the user, and only new words follow it.
  const to = Math.max(start, talk.to + more);
  const words = old.slice(talk.from, talk.to).split(/\s+/).filter(Boolean).length;
  return { text, from: to, to, kept: talk.kept + words };
}

/** Spaces around it, and a capital where a sentence starts. */
function fit(before: string, words: string, after: string): string {
  const starts = /(^|[.!?…]["”’)]*\s*|\n)$/.test(before);
  const space = before && !/\s$/.test(before) && !/^[.,!?;:…’]/.test(words) ? ' ' : '';
  return space + (starts ? words[0]!.toUpperCase() + words.slice(1) : words) + (/^\w/.test(after) ? ' ' : '');
}

/**
 * On the iPhone a guess grows with every word, and after a pause it can start again from nothing without a word
 * about it. True if `next` is such a new start, so that `last` has to be kept.
 */
export function startsAgain(last: string, next: string, paused: boolean): boolean {
  const [old, now] = [last, next].map((text) => text.toLowerCase().split(/\s+/).filter(Boolean)) as [string[], string[]];
  if (old.length === 0 || now.length === 0) return false;
  if (paused && old[0] !== now[0]) return true;
  return old.length >= 3 && now.length <= old.length / 2;
}
