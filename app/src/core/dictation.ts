/** Spoken words on their way into a text that can be typed in at the same time. */
export interface Talk {
  text: string;
  /** Where the live guess stands in the text. The next one takes its place. */
  from: number;
  to: number;
  /** How many words of this phrase are settled already, because the text around them was changed by hand. */
  kept: number;
  /** Where this talk began, so that it can be taken back. */
  began: number;
  /** Comes before the first word: the start of a new paragraph. */
  gap: string;
}

/** Words go to the cursor. At the end of a text they begin a new paragraph, if there is a `gap`. */
export function startTalk(text: string, cursor = text.length, gap = ''): Talk {
  const words = text.trimEnd().length;
  const atEnd = cursor >= words;
  const at = atEnd && gap ? text.length : cursor;
  // The part of the gap that is there already
  const there = /\n*$/.exec(text)![0].length;
  return { text, from: at, to: at, kept: 0, began: at, gap: atEnd && words > 0 ? gap.slice(there) : '' };
}

/** What was said since it began. */
export const saidIn = ({ text, began, to }: Talk): string => text.slice(began, to);

/** Takes `words` out again. They may have moved since. Null if they are not there as they were, or only inside of other words. */
export function takeOut(text: string, words: string, began: number): string | null {
  if (!words.trim()) return null;
  const inWord = (at: number) => /^[\p{L}\p{N}]{2}/u.test(text.slice(at - 1, at + 1)) && at > 0;
  let at = -1;
  // The same words may be there twice. Those closest to the old place are meant.
  for (let one = text.indexOf(words); one >= 0; one = text.indexOf(words, one + 1)) {
    if (!inWord(one) && !inWord(one + words.length) && (at < 0 || Math.abs(one - began) < Math.abs(at - began))) at = one;
  }
  if (at < 0) return null;
  const [before, after] = [text.slice(0, at), text.slice(at + words.length)];
  return before + (/(^|\s)$/.test(before) ? after.replace(/^ /, '') : after);
}

/** Shows what was heard so far. It replaces the last guess. */
export function guess(talk: Talk, heard: string): Talk {
  const words = heard.trim().split(/\s+/).filter(Boolean).slice(talk.kept).join(' ');
  const before = talk.text.slice(0, talk.from);
  const after = talk.text.slice(talk.to);
  const piece = words && talk.gap + fit(before + talk.gap, words, after);
  return { ...talk, text: before + piece + after, to: talk.from + piece.length };
}

/** A phrase that will not change anymore. The next one goes behind it. */
export function phrase(talk: Talk, heard: string): Talk {
  const next = guess(talk, heard);
  // Behind the words, but before a space that belongs to what follows.
  const end = next.text.slice(next.from, next.to).endsWith(' ') ? next.to - 1 : next.to;
  return { text: next.text, from: end, to: end, kept: 0, began: talk.began, gap: end > next.from ? '' : talk.gap };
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
  // Nothing was heard yet, and the text goes on: the words come behind it.
  if (talk.gap && talk.from === talk.to && start >= talk.to) return startTalk(text, text.length, '\n\n'.slice(0, Math.max(1, talk.gap.length)));
  if (start >= talk.to) return { ...talk, text };
  // A change across the place where the talk began belongs to the user. What was said starts behind it.
  const began = start >= talk.began ? talk.began : end <= talk.began ? talk.began + more : end + more;
  if (end <= talk.from) return { ...talk, text, from: talk.from + more, to: talk.to + more, began };
  // The guess itself was changed. It now belongs to the user, and only new words follow it.
  const to = Math.max(start, talk.to + more);
  const words = old.slice(talk.from, talk.to).split(/\s+/).filter(Boolean).length;
  return { text, from: to, to, kept: talk.kept + words, began: Math.min(began, to), gap: '' };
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
