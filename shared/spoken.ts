/**
 * Cleans up what a microphone heard, for the phone and for the AI: sounds like "um", words said twice, and
 * words broken off. Nothing with a meaning goes, and a correction ("at 5, no, 6") stays for the reader.
 */
export function tidy(text: string): string {
  let words = text
    .replace(/[^\S\n]*(?:…|\.{2,})[^\S\n]*/g, ' ')
    // "to- tomorrow"
    .replace(/\b(\w+)[-–—] (?=\1)/gi, '')
    .replace(new RegExp(`(,\\s*)?(?<![\\w'’-])(?:${SOUNDS})(?![\\w'’-])(\\s*,)?`, 'gi'), (_, before, after) => (before && after ? ', ' : ' '))
    .replace(/[^\S\n]+/g, ' ');
  for (let before = ''; before !== words; ) {
    before = words;
    words = words.replace(TWICE, '$1');
  }
  return words.replace(/ (?=[,.;!?\n])/g, '').replace(/\b(at|for|to|from|an?|the|on|in|about|with|my), /gi, '$1 ').replace(/^[\s,]+|\s+$/g, '');
}

const SOUNDS = [
  'u+m+', 'u+h+m*', 'e+r+m*', 'a+h+', 'h+m+', 'm{2,}h*m*', 'you know(?=,|\\s+(?:i|at|like|a|the|for|on|to)\\b)',
  // "At like 5", but not "I like to run".
  "(?<!\\b(?:i|we|you|they|would|['’]d|to|really|also|look|looks|feel|feels|sounds|something|things|stuff)\\s+)like(?=\\s+(?:an?|the|at|in|on|for|from|around|about|maybe|half|\\d+|today|tomorrow|tonight|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|i)\\b|\\s*,)",
].join('|');

/** "I want, I want to", "the the". Up to seven words, right after each other. */
const TWICE = /(?<![\w'’:-])(?!\d\d \d\d\b)([\w'’]+(?: [\w'’]+){0,6})(?:[\s,.;–—-]+\1(?![\w'’]))+/gi;
