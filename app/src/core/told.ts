import { baseOf, ingOf } from './language.ts';
import { isAlone, isPast, PAST, verbOf } from './verbs.ts';

/**
 * Whether an entry already says that something planned happened that day, such as "Ran past my old school." for "Run".
 * It only finds what is plainly said by the writer about the same day. Anything else, and the app asks as always.
 * Nothing is counted from this: the user always confirms.
 */

const list = (words: string) => words.trim().split(/\s+/);
const setOf = (words: string) => new Set(list(words));

interface Word {
  /** Lower case, with a plain apostrophe. */
  form: string;
  /** As written. */
  own: string;
  at: number;
  end: number;
  /** Only a space before it. */
  joined: boolean;
}
interface Sentence {
  text: string;
  start: number;
  words: Word[];
}

const plainQuotes = (text: string) => text.replace(/[‘’ʼ`´]/g, "'");

function sentencesOf(text: string): Sentence[] {
  const plain = plainQuotes(text);
  const found: Sentence[] = [];
  for (const match of plain.matchAll(/[^\s].*?(?:[.!?…]+["”')]*(?=\s|$)|(?=\n)|$)/gmu)) {
    const words: Word[] = [];
    let end = match.index;
    for (const word of match[0].matchAll(/[\p{L}\p{M}\p{N}]+(?:['’.:-][\p{L}\p{M}\p{N}]+)*/gu)) {
      const at = match.index + word.index;
      words.push({ form: word[0].toLowerCase(), own: word[0], at, end: at + word[0].length, joined: words.length > 0 && plain.slice(end, at) === ' ' });
      end = at + word[0].length;
    }
    if (words.length > 0) found.push({ text: text.slice(match.index, match.index + match[0].length), start: match.index, words });
  }
  return found;
}

// What makes a mention something else than a fact

/** No, not yet, or only a thought. */
const UNREAL = setOf(`
  not no never none nothing without cannot dont didnt doesnt cant couldnt wont wouldnt shouldnt isnt wasnt havent hasnt hadnt nope
  skip skipped skipping skips missed postponed cancelled canceled cancel closed instead refused failed
  if unless would could should might may maybe perhaps possibly probably will shall must ought gonna wanna gotta supposed
  want wants wanted wanting wish wished wishing hope hoped hoping plan plans planned planning need needed intend intended meant mean tried trying try
  almost nearly barely hardly scarcely rather imagine imagined imagining pretend pretended dream dreamed dreamt dreaming nightmare thought
  tomorrow tmrw next soon someday forgot forget forgotten remember remembered used avoid avoided supposedly
  say says said tell told claimed lied joking kidding
`);
const isUnreal = ({ form }: Word): boolean => UNREAL.has(form) || /(?:n't|'ll|'d)$/.test(form);
/** Not this day, or not one day. */
const OTHER_TIME = setOf(`
  yesterday ago last previously always usually often sometimes rarely seldom whenever when every each once since back
  used years weeks months decades childhood kid school-age younger january february april june july august september october november december
`);
const WEEKDAYS = list('sunday monday tuesday wednesday thursday friday saturday');
/** "Today", "this morning" */
const saysToday = (words: Word[]) => words.some(({ form }, i) => form === 'today' || form === 'tonight' || (PART.test(form) && words[i - 1]?.form === 'this'));
const PART = /^(?:morning|afternoon|evening)$/;
/** A turn in the sentence: "Did not want to, but I ran." */
const TURN = setOf('but though although however');
/** The next sentence takes it back: "Ran a marathon. Just kidding." */
const TAKEN_BACK = /^(?:just |only )?(?:no\b|nope|not\b|kidding|joking|joke|lol\b|or not|or maybe|almost|nearly|well,? (?:almost|not|no)|i wish|in my (?:dreams|head|mind)|as if|if only|except|voicemail|(?:she|he|they|nobody|no one) (?:did not|didn't|wasn't|weren't|never)|it was (?:closed|cancell?ed))/i;

/** Whether the sentence is about another day than the one it was written on. */
function otherTime(words: Word[], weekday: string): boolean {
  if (words.some(({ form }) => /^(?:19|20)\d\d$/.test(form) || (WEEKDAYS.includes(form) && form !== weekday))) return true;
  return words.some(({ form, own }, i) => {
    if (own === 'March' || own === 'May') return true;
    if (form === 'times' || form === 'time') return !/^(?:\d+|two|three|on|in)$/.test(words[i - 1]?.form ?? '');
    // "Called Grandma back" is today. "Back then" and "back in school" are not.
    if (form === 'back') return /^(?:then|when|in|at)$/.test(words[i + 1]?.form ?? '');
    // "Ran before class" is today, "I ran before." can be any day.
    if (form === 'before') return i === words.length - 1;
    return OTHER_TIME.has(form);
  });
}

// Finding what was done

const DETERMINERS = setOf('a an the my our some another this that these his her their');
const TELLING = setOf('new old first big small little long good quick short slow nice whole entire easy great lovely');
const ADVERBS = setOf('finally then just even also actually still really only quickly later slowly happily somehow again');
/** Words that can stand before "I" without changing what is said. */
const LEADING = setOf('and but so then because today tonight finally later afterwards yes yay also still yet though morning afternoon evening');
const PREPOSITIONS = setOf('after before during this at in on around despite');

/** What fits after "ran" when it is about running. Not "ran out", "ran late", "ran the meeting", "ran for the bus". */
const ALONG = setOf('along past by before outside alone again anyway today tonight slow slowly fast badly hard far together early twice once and but');
const AFTER_WHAT = setOf('work class classes school lunch dinner breakfast dark sunset sunrise standup meeting exam lecture rain storm');
const PLACES = setOf(`
  block reservoir garden stadium island
  park woods forest rain snow cold dark sun heat wind fog river lake sea ocean beach pool trail track hills mountains city neighborhood
  neighbourhood countryside fields gym street streets treadmill canal bay morning afternoon evening storm backyard studio garden
`);
const NUMBERS = setOf('one two three four five six seven eight nine ten eleven twelve fifteen twenty thirty forty half');
const UNITS = /^(?:miles?|km|kms|k|kilomet(?:er|re)s?|met(?:er|re)s?|laps?|minutes?|mins?|hours?|h|loops?|rounds?|marathon|lengths?|pages?|songs?|poses?)$/;
const isNumber = (form: string) => /^\d/.test(form) || NUMBERS.has(form);
const NOT_A_WAY = setOf('deadline deadlines limit time bedtime budget schedule midnight it them that everything');

function isTheActivity(rest: Word[]): boolean {
  const [one, two, three, four] = rest;
  if (!one || !one.joined) return true;
  const { form } = one;
  // "Ran after class", not "ran after the bus". "Ran around the lake", not "ran around all day".
  if (form === 'after') return AFTER_WHAT.has(two?.form ?? '') || (two?.form === 'the' && AFTER_WHAT.has(three?.form ?? ''));
  if (form === 'along' && two?.form === 'with') return false;
  if (ALONG.has(form)) return !(/^(?:past|by|along)$/.test(form) && rest.slice(0, 4).some((word) => word.joined && NOT_A_WAY.has(word.form)));
  if (form === 'this') return PART.test(two?.form ?? '');
  // Three miles, a mile, a quick 5k, half an hour, for twenty minutes
  const amount = form === 'for' || form === 'about' || form === 'almost' ? rest.slice(1, 5) : rest.slice(0, 4);
  const unit = amount.findIndex(({ form: word }) => UNITS.test(word) || /^\d+(?:\.\d+)?(?:k|km|mi|min|m|h)$/.test(word));
  if (unit >= 0 && amount.slice(0, unit).every(({ form: word }) => isNumber(word) || DETERMINERS.has(word) || TELLING.has(word) || /^(?:couple|of|few|full|and|more)$/.test(word))) return true;
  if (/^(?:in|through|on|at|down|up|across|around)$/.test(form)) {
    const place = two && (DETERMINERS.has(two.form) || two.form === 'cold') ? (three && TELLING.has(three.form) ? four : three) : two;
    return !!place && ((form === 'on' && WEEKDAYS.includes(place.form)) || PLACES.has(place.form) || (form === 'at' && /^(?:dawn|sunrise|sunset|noon|lunch|\d.*)$/.test(place.form)));
  }
  // With Maya, with my sister, with the dog. Not with it, or with an idea.
  if (form === 'with') return !!two && (/^\p{Lu}/u.test(two.own) || (/^(?:my|the|a)$/.test(two.form) && /^(?:friends?|sister|brother|mom|mum|dad|dog|dogs|partner|wife|husband|son|daughter|team|group|club|kids|boyfriend|girlfriend|roommates?)$/.test(three?.form ?? '')));
  return false;
}

/** Whether the writer is the one who did it: "I ran", or "Ran" and "Got up early and ran" without a subject. */
function byWriter(words: Word[], at: number): boolean {
  let i = at - 1;
  while (i >= 0 && ADVERBS.has(words[i]!.form) && words[i + 1]!.joined) i--;
  // Nothing before it in the sentence.
  if (i < 0) return true;
  if (words.slice(0, i + 1).every(({ form }) => /^(?:today|tonight|this)$/.test(form) || PART.test(form))) return true;
  const before = words[i]!;
  if (before.form === 'i' || before.form === 'we') {
    if (!words[i + 1]!.joined) return false;
    const lead = words[i - 1];
    if (!lead || !before.joined) return !lead || !/^(?:the|which|that|who|what|how|where|if)$/.test(lead.form);
    if (LEADING.has(lead.form) || isNumber(lead.form) || WEEKDAYS.includes(lead.form)) return true;
    // "After work I ran". Not "the day I ran", "how far I ran" or "she thinks I ran".
    let start = i - 1;
    while (start > 0 && words[start]!.joined) start--;
    return PREPOSITIONS.has(words[start]!.form) && i - start <= 4 && !/^(?:time|day|week|way|moment|year|that)$/.test(lead.form);
  }
  // A second thing by the same person: "Woke up early and ran". Not "Maya called and ran off".
  const second = /^(?:and|but|then)$/.test(before.form) || !words[i + 1]!.joined;
  if (!second) return false;
  const first = words[0]!.form;
  const other = words.slice(1, i + 1).some(({ form }) => /^(?:he|she|they|it|you|who|that|which)$/.test(form));
  return !other && (first === 'i' || first === 'we' || isPast(first) || /^(?:did|didn't|was|wasn't|had)$/.test(first));
}

/** The place after these things, if they come next in this order: "my first pottery bowl". */
function thingsAt(words: Word[], from: number, things: string[], links?: Set<string>): number | null {
  let i = from;
  for (const thing of things) {
    let gap = 0;
    while (words[i] && baseOf(plainName(words[i]!.form)) !== thing) {
      const { form, joined } = words[i]!;
      if (!joined || gap++ > 2 || !(DETERMINERS.has(form) || TELLING.has(form) || links?.has(form))) return null;
      i++;
    }
    if (!words[i] || !words[i]!.joined) return null;
    i++;
  }
  const last = words[i - 1]!;
  const next = words[i]?.joined ? words[i]! : null;
  // "Grandma's doctor" is not Grandma, and "Grandma a liar" is not a call. "Had pottery class planned" is a plan.
  if (next && last.form.endsWith("'s")) return null;
  if (next && !(AFTER_THING.has(next.form) || next.form.endsWith('ly') || WEEKDAYS.includes(next.form))) return null;
  return i;
}
const plainName = (form: string) => form.replace(/'s$/, '');
const AFTER_THING = setOf(`
  and but then today tonight this after before during with at in on for from about by to back again twice until till while so because around
  early late first anyway together alone outside near as finally too yesterday
`);

interface Wanted {
  verb: string | null;
  /** What it is done to, or the name of a thing such as a pottery class. */
  things: string[];
  /** The small words between them in the title, such as "with". */
  links: Set<string>;
}

const FILLER = setOf('a an the my our some to at in on of for with and go be do get');
const VAGUE = setOf('something anything everything thing things stuff it this that nothing');
const WHEN = setOf('morning evening afternoon daily weekly easy quick slow short little lunchtime early');

function wantedOf(title: string): Wanted | null {
  const words = (sentencesOf(title.replace(/[.!?]/g, ' '))[0]?.words ?? []).map(({ form }) => form);
  if (words.length === 0 || words.length > 7) return null;
  const left = words.filter((word) => !WHEN.has(word));
  // "Run", "Morning run", "Go swimming", "Go for a walk".
  const rest = left[0] === 'go' ? left.slice(1).filter((word) => word !== 'for' && word !== 'a') : left.filter((word) => word !== 'a');
  if (rest.length === 1) {
    const verb = PAST.has(rest[0]!) ? rest[0]! : baseOf(rest[0]!);
    if (isAlone(verb)) return { verb, things: [], links: new Set() };
  }
  const verb = verbOf(title);
  const own = verb && verb !== 'go' && verb !== 'have' && verb !== 'do' && verb !== 'attend' && verb !== 'visit' ? verb : null;
  if (words[0] === 'visit') return null;
  const things = (own ? words.slice(1) : words).filter((word) => !FILLER.has(word) && !VAGUE.has(word) && word !== 'have' && word !== 'attend').map((word) => baseOf(plainName(word)));
  return things.length > 0 ? { verb: own, things, links: new Set(words.filter((word) => FILLER.has(word))) } : null;
}

/** Where a sentence says that it was done. */
function doneAt(words: Word[], { verb, things, links }: Wanted): number | null {
  for (let i = 0; i < words.length; i++) {
    const { form } = words[i]!;
    const next = (n: number) => (words[i + n]?.joined ? words[i + n]!.form : '');
    if (verb && form === PAST.get(verb) && byWriter(words, i)) {
      // "Read" looks the same today and tomorrow, so another word has to be in the past.
      if (form === verb && !words.some((word, j) => j !== i && isPast(word.form))) continue;
      if (things.length > 0 ? words[i + 1]?.joined && thingsAt(words, i + 1, things, links) !== null : isTheActivity(words.slice(i + 1))) return i;
    }
    if (!byWriter(words, i)) continue;
    if (verb && things.length === 0) {
      // "Went running", "went for a quick run", "did my run"
      if (form === 'went' && next(1) === ingFor(verb) && isTheActivity(words.slice(i + 2))) return i;
      const noun = form === 'went' && next(1) === 'for' ? i + 2 : /^(?:did|finished)$/.test(form) ? i + 1 : -1;
      if (noun > 0 && words[noun] && /^(?:a|my|the|our)$/.test(words[noun]!.form) && thingsAt(words, noun, [verb]) !== null) return i;
    }
    if (!verb) {
      const from = form === 'went' && next(1) === 'to' ? i + 2 : /^(?:had|did|enjoyed|loved|attended|finished)$/.test(form) ? i + 1 : -1;
      if (from < 0 || !words[from]?.joined) continue;
      const end = thingsAt(words, from, things, links);
      // "Went to the gym to cancel" is something else, and so is "had dinner with Maya in mind".
      if (end !== null && next(end - i) !== 'to' && next(end - i) !== 'for') return i;
    }
  }
  return null;
}
const ingFor = (verb: string) => ingOf(PAST.get(verb)!) ?? '';

const LONGEST = 110;
/** The sentence as written, cut at a word if it is long. */
const quoteOf = (text: string) => (text.length <= LONGEST ? text : `${text.slice(0, LONGEST).replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}…`);

/**
 * The sentence that says a planned thing happened on the day of the entry, or null. `weekday` is that day, such as "saturday".
 * The entry must be one that may be shown, see `mayShow`.
 */
export function toldIn(text: string, title: string, weekday: string): string | null {
  const wanted = wantedOf(title);
  if (!wanted) return null;
  const all = sentencesOf(text);
  // A dream or a made-up story, and a page that also says the opposite.
  if (all.some(({ words }) => words.some(({ form }) => /^(?:dream|dreams|dreamt|dreamed|nightmare)$/.test(form)))) return null;
  if (denies(all, wanted)) return null;
  let elsewhere = false;
  for (const [i, { text: own, words }] of all.entries()) {
    const now = saysToday(words);
    const other = otherTime(words, weekday);
    // "Yesterday was good. Ran past my old school." goes on about yesterday.
    if (other) elsewhere = true;
    else if (now) elsewhere = false;
    if (elsewhere || /\?|["“”]/.test(own)) continue;
    const at = doneAt(words, wanted);
    if (at === null) continue;
    const turn = words.findLastIndex(({ form }, j) => j < at && TURN.has(form));
    if (words.slice(turn + 1).some(isUnreal) || TAKEN_BACK.test(plainQuotes(all[i + 1]?.text ?? ''))) continue;
    return quoteOf(own);
  }
  return null;
}

/** The words that ask whether to count it: "Count Saturday's run?" Only a plain name goes into the sentence. */
export function askToCount(title: string, day: string, once: boolean): string {
  if (once) return `Is “${title}” done?`;
  const plain = title.trim().toLowerCase();
  if (plain.split(/\s+/).every((word) => WHEN.has(word) || THINGS_DONE.has(word))) return `Count ${day}’s ${plain}?`;
  return `Count “${title}” for ${day}?`;
}
const THINGS_DONE = setOf('run swim walk hike climb dance nap');

/** "Didn't run", "no run today", "skipped pottery": then nothing on the page is taken as a yes. */
function denies(all: Sentence[], { verb, things }: Wanted): boolean {
  const about = things[0] ?? verb!;
  return all.some(({ words }) =>
    words.some(({ form }, i) => {
      if (baseOf(plainName(form)) !== about) return false;
      const near = words.slice(Math.max(0, i - 5), i).map((word) => word.form);
      return near.slice(near.findLastIndex((word) => TURN.has(word)) + 1).some((word) => NO.test(word));
    }),
  );
}
const NO = /^(?:not|no|never|skip|skipped|skipping|missed|cancelled|canceled|without|forgot|didnt)$|n't$/;

/** Whether a mention is only a plan, a wish, a condition or a no: "Running can wait", "If I ran tomorrow", "didn't run". */
export function isOnlyThought(text: string, start: number): boolean {
  const sentence = sentencesOf(text).findLast((one) => one.start <= start);
  if (!sentence) return false;
  const { words } = sentence;
  const at = words.findIndex(({ end }) => end > start);
  const turn = words.findLastIndex(({ form }, i) => i < at && TURN.has(form));
  if (words.slice(turn + 1, at).some(isUnreal)) return true;
  const after = words.slice(at + 1).map(({ form }) => form).join(' ');
  return /^(?:\w+ )?(?:can|will|must|should|could|would|has to|have to|needs to) /.test(after) || /\b(?:tomorrow|next (?:week|month|year|time))\b/.test(after);
}
