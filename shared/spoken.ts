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

// Numbers

const SMALL = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const TH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
const either = (words: string[]) => [...words].sort((a, b) => b.length - a.length).join('|');
const TEENS = SMALL.slice(9);
const HOUR = `(?:1[0-2]|0?[1-9]|${either(SMALL.slice(0, 12))})`;
const MINUTES = `(?:(?:o|oh) (?:${either(SMALL.slice(0, 9))})|(?:twenty|thirty|forty|fifty)(?:[ -](?:${either(SMALL.slice(0, 9))}))?|${either(TEENS)}|[1-5]\\d)`;

function valueOf(words: string): number {
  if (/^\d/.test(words)) return parseInt(words, 10);
  return words.split(/[ -]/).reduce((sum, word) => sum + (SMALL.indexOf(word) + 1 || (TENS.indexOf(word) + 2) * 10 * Number(TENS.includes(word))), 0);
}
const at = (hour: number, minute: number) => `${hour || 12}:${String(minute).padStart(2, '0')}`;
const DAYS = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';
const ENDS = "(?=\\s*(?:$|[,.;!?]|(?:at|from|of|in|and|then|for|i|we|around|by|to|until)\\b))";

/** Every way to say a number or a time, and how it is written. The first one that fits is used. */
const SAID: [RegExp, (...found: string[]) => string][] = ([
  // "Half past four", "quarter to ten", "twenty past two", "half eight"
  [`half past (${HOUR})`, (_, hour) => at(valueOf(hour!), 30)],
  [`half (${HOUR})(?! (?:hours?|minutes?|mins?|days?|miles?)\\b)`, (_, hour) => at(valueOf(hour!), 30)],
  [`(?:a )?quarter (?:past|after) (${HOUR})`, (_, hour) => at(valueOf(hour!), 15)],
  [`(?:a )?quarter (?:to|till|of) (${HOUR})`, (_, hour) => at(valueOf(hour!) - 1, 45)],
  [`(five|ten|twenty|twenty[ -]five|5|10|20|25) (?:minutes )?(?:past|after) (${HOUR})`, (_, minutes, hour) => at(valueOf(hour!), valueOf(minutes!))],
  [`(?:(five|ten|5|10) minutes|(twenty(?:[ -]five)?|2[05])(?: minutes)?) to (${HOUR})`, (_, few, many, hour) => at(valueOf(hour!) - 1, 60 - valueOf((few ?? many)!))],
  // "Seven thirty", "5 40", "nine oh five", but not "one twenty minute walk"
  [`(${HOUR})[ -](${MINUTES})(?![\\w:]|[ -](?:minutes?|mins?|hours?|percent|people)\\b)`, (_, hour, minutes) => at(valueOf(hour!), valueOf(minutes!.replace(/^oh? /, '')))],
  // Days of a month
  [`(twenty|thirty)[ -](${either(TH.slice(0, 9))})`, (_, ten, one) => `${valueOf(ten!) + TH.indexOf(one!) + 1}th`],
  [`thirtieth`, () => '30th'],
  [`(?<=\\b(?:${MONTHS}) (?:the )?)(${either(TH)})`, (_, day) => `${TH.indexOf(day!) + 1}th`],
  [`(${either(TH)})(?= of (?:${MONTHS})\\b)`, (_, day) => `${TH.indexOf(day!) + 1}th`],
  [`(?<=\\b(?:on|by|until|till|${DAYS}|no) the )(${either(TH)})${ENDS}`, (_, day) => `${TH.indexOf(day!) + 1}th`],
  [`(?<=\\bon the )(${either(TH)})(?! (?:of|floor|day|try|page|one|time|street|avenue|grade|half|part|draft|round|week|night|chapter|item|step|person|row|train|bus|flight)\\b)`, (_, day) => `${TH.indexOf(day!) + 1}th`],
  [`(?<=\\bthe )(${either(TH)})(?= (?:at|from) (?:\\d|${either(SMALL)}|noon))`, (_, day) => `${TH.indexOf(day!) + 1}th`],
  // "One" is also a word like any other: "one day", "the one with the hat".
  [`(?<=\\b(?:at|to|until|till|by|around|about|before|from|for|like) )one(?! (?:day|on|of|more|thing|last|another)\\b)`, () => '1'],
  [`one(?= (?:hours?|minutes?|o['’]?clock|[ap]\\.? ?m\\b|to|until)\\b)`, () => '1'],
  [`(?:a )?couple(?: of)?(?= (?:hours|minutes|days|weeks)\\b)`, () => '2'],
  [`(${either(TENS)})(?:[ -](${either(SMALL.slice(0, 9))}))?`, (all) => String(valueOf(all!))],
  [either(SMALL.slice(1)), (word) => String(valueOf(word!))],
  // "7 a m", "sevenish"
  [`(?<=(?:\\d|\\b(?:${either(SMALL.slice(0, 12))})) )([ap]) m`, (_, half) => `${half}m`],
  [`(${either(SMALL.slice(0, 12))})ish`, (_, hour) => `${valueOf(hour!)}ish`],
] as [string, (...found: string[]) => string][]).map(([pattern, write]) => [new RegExp(`(?<![\\w'’:.])(?:${pattern})(?![\\w'’])`, 'iy'), write]);

/**
 * The same text with numbers as digits: "five forty to six" becomes "5:40 to 6". `at` has the place of each
 * letter in the original, so that words found here can be found there.
 */
export function digits(text: string): { text: string; at: number[] } {
  let words = '';
  const places: number[] = [];
  for (let i = 0; i < text.length; ) {
    let found: RegExpExecArray | null = null;
    let write = '';
    if (/[\w]/.test(text[i]!) && !/[\w'’]/.test(text[i - 1] ?? ' ')) {
      for (const [pattern, rewrite] of SAID) {
        pattern.lastIndex = i;
        found = pattern.exec(text);
        if (found) {
          write = rewrite(...found.map((one) => one?.toLowerCase()));
          break;
        }
      }
    }
    const length = found?.[0].length ?? 1;
    const piece = found ? write : text[i]!;
    for (let n = 0; n < piece.length; n++) places.push(i);
    words += piece;
    i += length;
  }
  places.push(text.length);
  return { text: words, at: places };
}
