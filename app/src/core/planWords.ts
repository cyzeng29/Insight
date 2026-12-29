import { WEEKDAYS, type PlanItem, type Weekday } from '../../../shared/contracts.ts';
import { tidy } from '../../../shared/spoken.ts';
import { addDays, isDate, toDate } from './dates.ts';
import { timeOf, weekdayOf, weekStart, type Kind } from './schedule.ts';

/**
 * Reads plans from a typed or spoken message on the phone, without AI: "dentist tomorrow at 3, run every Tuesday at 7".
 * English only. What the words leave open stays open: `assume` in plan.ts fills it in, and the page shows it.
 *
 * Speech is messy, so the text is read in steps. All but the first keep every letter in its place:
 * 1. `tidy` takes out "um" and what was said twice.
 * 2. `clean` blanks out what says nothing about the plan ("no matter what") and what was corrected ("at 5, no, 6").
 * 3. `tokensOf` finds the words about when, and `split` one piece for each thing.
 * 4. `join` puts loose pieces such as "Can I have today?" together with the plan they belong to.
 * 5. `once` makes one of the same plan said twice.
 */

/** What a few words say about when. */
interface Words {
  /** Single dates. Several mean the plan happens on each. */
  dates?: string[];
  repeat?: Weekday[];
  /** Named, but not one clear day: "next week", "Monday or Tuesday". */
  vague?: boolean;
  /** `by` a day includes it, `before` does not. */
  limit?: 'by' | 'before';
  until?: string;
  from?: Hour;
  to?: Hour;
  part?: Part;
  /** In minutes. */
  length?: number;
  goal?: { count: number; period: Period };
  someday?: boolean;
  /** Said, but not as a time: "after lunch", "in 20 minutes". The quote has the words. */
  around?: boolean;
}
interface Token extends Words {
  start: number;
  end: number;
}
type Part = 'morning' | 'afternoon' | 'evening' | 'night';
type Period = 'week' | 'month' | 'year';
/** `half` is missing for "at 3", where only the plan can say which 3 it is. */
interface Hour {
  hour: number;
  minute: number;
  half?: 'am' | 'pm';
}

const { raw } = String;
const FULL = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
/** "Sat" and "sun" are also other words, so they need one in front, such as "on". */
const SURE = `(?:${FULL}|tues?|wed|thurs?|thur|fri|mon)`;
const ANY = `(?:${SURE}|sat|sun)`;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const NUMBER = raw`(?:\d{1,2}|${NUMBERS.slice(1).join('|')})`;
const TH = '(?:st|nd|rd|th)';
const PART = '(?:morning|afternoon|evening|night)';

const numberOf = (word: string): number => (/^\d/.test(word) ? parseInt(word, 10) : NUMBERS.indexOf(word));
const dayOf = (word: string): Weekday => word.slice(0, 3) as Weekday;
const daysIn = (words: string): Weekday[] => {
  const found = [...words.matchAll(new RegExp(raw`\b${ANY}s?\b`, 'g'))].map(([word]) => dayOf(word));
  return WEEKDAYS.filter((day) => found.includes(day));
};

// Days

const next = (day: Weekday, today: string): string => {
  let date = today;
  while (weekdayOf(date) !== day) date = addDays(date, 1);
  return date;
};
/** This year, or next year once it has passed. */
function dateOf(month: number, day: number, today: string, year?: number): Words {
  const make = (y: number) => `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const now = Number(today.slice(0, 4));
  const date = [year ?? now, year ?? now + 1].map(make).find((one) => isDate(one) && one >= today);
  return date ? { dates: [date] } : { vague: true };
}
function dayInMonth(day: number, today: string): Words {
  for (let date = today, i = 0; i < 62; date = addDays(date, 1), i++) if (toDate(date).getDate() === day) return { dates: [date] };
  return { vague: true };
}

type Rule = [pattern: RegExp, read: (match: string[], today: string) => Words | null];
const rule = (pattern: string, read: Rule[1]): Rule => [new RegExp(raw`(?<![\w'])(?:${pattern})(?!\w)`, 'y'), read];

/** What names a day. The first rule that fits is used, so the longer ones come first. */
const DAYS: Rule[] = [
  // "Monday to Friday" is every day from one to the other.
  rule(`(?:from )?(${ANY}) ?(?:-|–|to|through|thru|until|till) ?(${ANY})`, ([, first, last], today) => {
    const [from, to] = [WEEKDAYS.indexOf(dayOf(first!)), WEEKDAYS.indexOf(dayOf(last!))];
    const start = next(dayOf(first!), today);
    return { dates: Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => addDays(start, i)) };
  }),
  rule(`(an?|${NUMBER}) (day|week)s? from (today|now|tomorrow)`, ([, n, unit, from], today) => ({
    dates: [addDays(today, (/^an?$/.test(n!) ? 1 : numberOf(n!)) * (unit === 'week' ? 7 : 1) + Number(from === 'tomorrow'))],
  })),
  rule('the day after tomorrow|day after tomorrow', (_, today) => ({ dates: [addDays(today, 2)] })),
  rule('today', (_, today) => ({ dates: [today] })),
  rule('tonight', (_, today) => ({ dates: [today], part: 'evening' })),
  rule(`this (${PART})`, ([, part], today) => ({ dates: [today], part: part as Part })),
  rule('tomorrow|tmrw?', (_, today) => ({ dates: [addDays(today, 1)] })),
  rule(`in (a|an|${NUMBER}) (day|week)s?`, ([, n, unit], today) => ({ dates: [addDays(today, (/^an?$/.test(n!) ? 1 : numberOf(n!)) * (unit === 'week' ? 7 : 1))] })),
  rule(`(?:on )?(?:the )?(${MONTH})\\.? (\\d{1,2})${TH}?(?:,? (20\\d\\d))?`, ([, month, day, year], today) =>
    dateOf(MONTHS.indexOf(month!.slice(0, 3)) + 1, Number(day), today, year ? Number(year) : undefined)),
  rule(`(?:on )?(?:the )?(\\d{1,2})${TH}? (?:of )?(${MONTH})(?: (20\\d\\d))?`, ([, day, month, year], today) =>
    dateOf(MONTHS.indexOf(month!.slice(0, 3)) + 1, Number(day), today, year ? Number(year) : undefined)),
  rule(`(?:on )?the (\\d{1,2})${TH}`, ([, day], today) => dayInMonth(Number(day), today)),
  // "1/2" can also be a half.
  rule(raw`on (\d{1,2})/(\d{1,2})|(?!1/[234]\b)(\d{1,2})/(\d{1,2})`, ([, a, b, c, d], today) => dateOf(Number(a ?? c), Number(b ?? d), today)),
  rule(`(?:on |this |next )?${ANY} or (?:on |this |next )?${ANY}`, () => ({ vague: true })),
  // A microphone writes no commas: "monday wednesday and friday"
  rule(`(on )?(next )?(${ANY}(?:,? ${ANY})*,? (?:and|&) (?:on )?${ANY}|${ANY}(?: ${ANY}){2,})`, ([, , following, days], today) => ({
    dates: daysIn(days!).map((day) => (following ? inNextWeek(day, today) : next(day, today))).sort(),
  })),
  rule(`(?:on )?next (${ANY})`, ([, day], today) => ({ dates: [inNextWeek(dayOf(day!), today)] })),
  rule(`(?:(?:on|this|coming) (${ANY})|(${SURE}))`, ([, a, b], today) => ({ dates: [next(dayOf((a ?? b)!), today)] })),
  rule('(?:(?:on|at|over|for|sometime) )?(?:the |this |next )?weekend|(?:sometime )?(?:later )?(?:this|next) (?:week|month)', () => ({ vague: true })),
];
const inNextWeek = (day: Weekday, today: string) => addDays(weekStart(today), 7 + WEEKDAYS.indexOf(day));

// Times

const HALF = raw`(?: ?(a\.?m\.?|p\.?m\.?)(?!\w))`;
const CLOCK = raw`(\d{1,2}|${NUMBERS.slice(1).join('|')})(?:(?::| (?=[1-5][05]\b|thirty|fifteen|forty))(\d\d|thirty|fifteen|forty-?five))?`;
const minuteOf = (word?: string): number => (!word ? 0 : /^\d/.test(word) ? Number(word) : word === 'thirty' ? 30 : word === 'fifteen' ? 15 : 45);
function hourOf(hour?: string, minute?: string, half?: string): Hour | null {
  const [h, m] = [numberOf(hour ?? ''), minuteOf(minute)];
  if (!(h >= 0 && h < 24 && m < 60)) return null;
  // "15:00" needs no half, and "03:00" is a time of a 24-hour clock too.
  if (h > 12 || h === 0 || /^0/.test(hour!)) return { hour: h % 12, minute: m, half: h >= 12 ? 'pm' : 'am' };
  return { hour: h % 12, minute: m, half: half ? (half.startsWith('a') ? 'am' : 'pm') : undefined };
}
const TWELVE = (name: string): Hour => ({ hour: 0, minute: 0, half: name === 'noon' ? 'pm' : 'am' });
const TIMES: Rule[] = [
  // "From 8 to midnight", "noon to 2", "until midnight"
  rule(`(?:from |between |at )?${CLOCK}${HALF}? ?(?:-|–|to|until|till|and) ?(noon|midnight)`, ([, h, m, half, end]) => {
    const from = hourOf(h, m, half);
    return from && { from, to: TWELVE(end!) };
  }),
  rule(`(?:from |between |at )?(noon|midnight) ?(?:-|–|to|until|till|and) ?${CLOCK}${HALF}?`, ([, start, h, m, half]) => {
    const to = hourOf(h, m, half);
    return to && { from: TWELVE(start!), to };
  }),
  rule('(?:until|till|to|(?:it )?(?:ends?|ending) at) (noon|midnight)', ([, end]) => ({ to: TWELVE(end!) })),
  rule('(?:at |by |before |around )?(?:12 )?noon', () => ({ from: { hour: 0, minute: 0, half: 'pm' } })),
  rule('(?:at |by |before |around )?midnight', () => ({ from: { hour: 0, minute: 0, half: 'am' } })),
  rule(`(from |between |at )?${CLOCK}${HALF}? ?(?:-|–|to|until|till|and) ?${CLOCK}${HALF}?`, ([all, lead, h1, m1, half1, h2, m2, half2]) => {
    // "Chapters 3 to 5" is no time, and "at 3 and 5" is two of them.
    if (!lead && !half1 && !half2 && !m1 && !m2) return null;
    if (/ and /.test(all!) && !lead?.startsWith('between')) return null;
    const [from, to] = [hourOf(h1, m1, half1), hourOf(h2, m2, half2)];
    return from && to ? { from, to } : null;
  }),
  rule(`(?:(?:and )?(?:until|till|(?:it )?(?:ends?|ending|finish|finishes|finishing|done)(?: at| by| around)?)) ${CLOCK}${HALF}?`, ([, h, m, half]) => {
    const to = hourOf(h, m, half);
    return to && { to };
  }),
  rule(raw`(?:at |around |by )?(half|quarter) (past|to) (${NUMBER})${HALF}?`, ([, piece, way, hour, half]) => {
    const h = numberOf(hour!);
    const minute = piece === 'half' ? '30' : way === 'to' ? '45' : '15';
    const from = hourOf(String(way === 'to' ? h - 1 || 12 : h), minute, half);
    return from && { from };
  }),
  // "530 pm", "at 1730"
  rule(raw`(at |from |around )?(\d{1,2})([0-5]\d)${HALF}?`, ([, lead, h, m, half]) => {
    const from = lead || half ? hourOf(h, m, half) : null;
    return from && { from };
  }),
  // "At 5 or 6" begins with the first one.
  rule(raw`(at |by |before |around |about |from |starting at |starting |starts at )?(?:around |about |maybe )?${CLOCK}(?:${HALF}| ?(o['’]?clock)|-?ish)?(?: or (?:maybe )?\d{1,2}(?::\d\d)?${HALF}?(?![\w:]))?`, ([, lead, h, m, half, clock]) => {
    if (!lead && !half && !clock && !/^\d\d$/.test(m ?? '')) return null;
    const from = hourOf(h, m, half);
    return from && { from };
  }),
];

// Everything else that says when

const LASTS = "(?:(?:for|lasting|(?:that |which |it )?(?:lasts?|takes?|will take|should take)|it['’]ll take|it['’]ll be) (?:about |around |roughly |maybe |at least |just )*)";
/** "For half an hour", "a 30 minute run". The short "30 m" needs a word such as "for" in front. */
const LENGTH = rule(
  raw`(?:${LASTS}|(?:about |around )?(?:an? )?)(?:(half (?:an )?hour|half-hour)|(?:(an?) |(\d{1,3}|${NUMBER.slice(3, -1)}|fifteen|twenty|thirty|forty-?five|ninety)(\.5| and a half)?[ -]?)(hours?|hrs?|minutes?|mins?)( and a half)?(?: and)?(?: (\d{1,2}|fifteen|thirty|forty-?five) ?(?:minutes|mins?))?(?: long)?)|for (\d{1,3}) ?(h|m)`,
  ([, half, one, n, more, unit, later, rest, short, letter]) => {
    if (half) return { length: 30 };
    if (short) return { length: Number(short) * (letter === 'h' ? 60 : 1) };
    const count = one ? 1 : ({ fifteen: 15, twenty: 20, thirty: 30, ninety: 90, 'forty-five': 45, fortyfive: 45 }[n!] ?? numberOf(n!));
    const length = Math.round((count + (more || later ? 0.5 : 0)) * (unit!.startsWith('h') ? 60 : 1)) + (rest ? (/^\d/.test(rest) ? Number(rest) : minuteOf(rest)) : 0);
    return length > 0 && length < 24 * 60 ? { length } : null;
  },
);

const OTHERS: Rule[] = [
  rule(`(?:every|each) (${ANY}s?(?:(?:, | and | & |, and | )(?:every |on )?${ANY}s?)*)`, ([, days]) => ({ repeat: daysIn(days!) })),
  rule(`(?:on )?(${FULL}s(?:(?:, | and | & |, and )(?:on )?${FULL}s)*)`, ([, days]) => ({ repeat: daysIn(days!) })),
  rule('(?:every|each) (?:other|second|two|2|three|3) (?:weeks?|days?|months?|' + `${ANY})|(?:every|each) (?:month|year)|monthly|yearly`, () => ({ vague: true })),
  rule('every weekday|(?:on )?weekdays', () => ({ repeat: ['mon', 'tue', 'wed', 'thu', 'fri'] })),
  rule('(?:every|on) weekends?|weekends', () => ({ repeat: ['sat', 'sun'] })),
  rule(`(?:every|each) (?:single )?(?:day|(${PART}))|every ?day|daily`, ([, part]) => ({ repeat: [...WEEKDAYS], part: part as Part })),
  rule(`(once|twice|(${NUMBER}) ?(?:times|x)) (?:a|per|each|every) (day|week|month|year)`, ([, how, n, period]) => {
    const count = how === 'once' ? 1 : how === 'twice' ? 2 : numberOf(n!);
    return { goal: period === 'day' ? { count: count * 7, period: 'week' } : { count, period: period as Period } };
  }),
  rule(`in (?:about )?(?:an?|half an|a couple of|a few|\\d{1,3}|${NUMBER}) (?:minutes?|mins?|hours?)|in a (?:little )?(?:bit|while)|right now|later today|later on|asap|as soon as possible`, (_, today) => ({ dates: [today], around: true })),
  rule(raw`(?:right |straight )?(?:(?:after|before) (?:my )?(?:lunch|work|class|school|breakfast|dinner|supper)|(?:at|over|during) lunch)(?! with\b)|(?:at |around )?lunch ?time|first thing(?: in the morning)?|(?:at |by )?the end of the day`, () => ({ around: true })),
  LENGTH,
  rule('some ?day|one day|eventually|at some point', () => ({ someday: true })),
];

const LIMIT = /(?<!\w)(by|before|due(?: on| by)?|no later than) /y;
const UNTIL = /(?<!\w)(?:until|till|through) /y;
const UNTIL_MONTH = new RegExp(`(the end of )?(${MONTH})(?!\\w)`, 'y');
const LOOSE_PART = new RegExp(`(?:in the |at )?(${PART})(?!\\w)`, 'y');

/** "Until March" ends with February, "until the end of March" with March. */
function lastBefore(name: string, whole: boolean, today: string): string {
  const month = MONTHS.indexOf(name.slice(0, 3)) + 1;
  const first = `${today.slice(0, 5)}${String(month).padStart(2, '0')}-01`;
  const starts = first > today ? first : `${Number(today.slice(0, 4)) + 1}${first.slice(4)}`;
  const end = whole ? addDays(starts, 31).slice(0, 8) + '01' : starts;
  return addDays(end, -1);
}

function match(rules: Rule[], text: string, at: number, today: string): { end: number; words: Words } | null {
  for (const [pattern, read] of rules) {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    const words = found && read([...found], today);
    if (words) return { end: at + found[0].length, words };
  }
  return null;
}

/** The words about when, in their order. `text` is in small letters. */
function tokensOf(text: string, today: string, given: Token[] = []): Token[] {
  const tokens: Token[] = [];
  const after = (pattern: RegExp, at: number) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    return found && { word: found[1], second: found[2], end: at + found[0].length };
  };
  for (let at = 0; at < text.length; ) {
    if (at > 0 && /[\w']/.test(text[at - 1]!)) {
      at++;
      continue;
    }
    const add = (end: number, words: Words) => {
      tokens.push({ start: at, end, ...words });
      at = end;
    };
    const known = given.find(({ start }) => start === at);
    if (known) {
      tokens.push(known);
      at = known.end;
      continue;
    }
    const until = after(UNTIL, at);
    const untilDay = until && match(DAYS, text, until.end, today);
    const untilMonth = until && after(UNTIL_MONTH, until.end);
    if (untilDay) {
      add(untilDay.end, { until: untilDay.words.dates?.at(-1) ?? 'not clear' });
      continue;
    }
    if (untilMonth) {
      add(untilMonth.end, { until: lastBefore(untilMonth.second!, !!untilMonth.word, today) });
      continue;
    }
    const limit = after(LIMIT, at);
    const limitDay = limit && match(DAYS, text, limit.end, today);
    if (limitDay) {
      add(limitDay.end, { ...limitDay.words, limit: limit.word === 'before' ? 'before' : 'by' });
      continue;
    }
    const found = match(OTHERS, text, at, today) ?? match(DAYS, text, at, today) ?? match(TIMES, text, at, today) ?? barely(text, at, tokens.at(-1));
    if (found) {
      add(found.end, found.words);
      continue;
    }
    // "Friday morning" says when. "Morning pages" is a name.
    const part = after(LOOSE_PART, at);
    const before = tokens.at(-1);
    if (part && (/^(?:in|at) /.test(text.slice(at)) || (before && text.slice(before.end, at).trim() === ''))) {
      add(part.end, { part: part.word as Part });
      continue;
    }
    at++;
  }
  return tokens;
}

/** "Tomorrow 3", "today 5 to 6", "block 5 to 6 today": a bare hour counts right beside a day. */
function barely(text: string, at: number, before: Token | undefined): { end: number; words: Words } | null {
  const behind = before && (before.dates || before.repeat) && text.slice(before.end, at).trim() === '';
  const first = /(?:^|[,.;!?\n]|\b(?:block|off|out|schedule|add|put|and|then|for)) *$/.test(text.slice(0, at));
  // "Meeting 9 to 5 tomorrow", but not "chapters 3 to 5 tomorrow"
  const counts = /(?:(?<!s)s|\b(?:chapter|page|unit|level|act|episode|section|part|room|row|question|problem|exercise)) *$/.test(text.slice(0, at));
  const found = behind ? BEHIND : first || !counts ? IN_FRONT : null;
  if (!found) return null;
  found.lastIndex = at;
  const hours = found.exec(text);
  const [from, to] = [hourOf(hours?.[1] ?? hours?.[3]), hourOf(hours?.[2])];
  return hours && from ? { end: at + hours[0].length, words: { from, ...(to && { to }) } } : null;
}

const BEHIND = /(\d{1,2}) ?(?:-|–|to|until) ?(\d{1,2})(?![\w:])|(\d{1,2})(?= *(?:$|[,.;!?]|and\b|for\b|with\b))/y;
const IN_FRONT = new RegExp(raw`(\d{1,2}) ?(?:-|–|to|until) ?(\d{1,2})(?= (?:today|tonight|tomorrow|on ${ANY}|${SURE})\b)`, 'y');

// What is not part of a plan

/** Takes the words out, and leaves all others where they are. */
const blankOut = (text: string, from: number, to: number) => text.slice(0, from) + ' '.repeat(to - from) + text.slice(to);

const STOP = raw`(?=[.,;!?\n]|$| (?:and |but |so )*(?:(?:i|we)(?:'d| would| really| just| still)* (?:want|need|have to|like)\b|(?:can|could|would) (?:i|you|we)\b|please\b|schedule\b|add\b|put\b|at \d|from \d|today\b|tomorrow\b|tonight\b|on ${FULL}|for (?:\d|half|an? )|and\b))`;
const ASIDES = [
  // "No matter what event there is", "even if something else is on", "I don't care what's there"
  raw`(?:no matter|regardless|even (?:if|though)|whatever (?:else|other|is|happens|event)|(?:i )?(?:don't|do not) care|(?:it )?(?:doesn't|does not) matter|don't worry (?:about|if)|ignor(?:e|ing) (?:the|any|all|every|other|what)|on top of (?:whatever|anything|everything))[^.,;!?\n]{0,120}?${STOP}`,
  raw`(?:because|cause|'cause|since|so that|so i can|so i don't)(?! (?:mon|tues|wednes|thurs|fri|satur|sun))\b[^.,;!?\n]{0,160}?(?=[.,;!?\n]|$| and (?:then )?(?:i|we)\b)`,
  raw`if (?:that's|that is|it's|it is|at all|you can|i can|there's time|possible|that works)(?: (?:possible|okay|ok|alright|fine|works|please|that|do|for you))*`,
  raw`(?:on|in|to|into|onto|for|off) (?:my|the|this) (?:calendar|schedule|day|agenda|planner|plans)(?! \w+ing\b)(?! after)`,
  raw`(?:or something(?: like that)?|or whatever|or so|and stuff|i think|i guess|i suppose|i believe|for me|please|thank you|thanks|as well|if possible|for sure|definitely|basically|probably|kind of|sort of|you know|real quick)`,
  raw`(?:exactly|sharp|on the dot)`,
].map((one) => new RegExp(raw`(?<![\w'])(?:${one})(?![\w'])`, 'g'));

/** Takes back what was said before it, if the same kind of words follow. */
const BACK = /[\s,;:.!?–—-]*(?<![\w'])(?:(?:or|and|but|oh|well|yeah) )*(?:no(?! (?:matter|later|more|one)\b)|nope|wait|sorry|actually|rather|instead|correction|i mean|i meant|make (?:it|that)|change (?:it|that)(?: to)?|let's (?:say|do|make it)|scratch that|never ?mind(?: that)?|forget (?:that|it))(?![\w'])(?:[\s,;:.!?–—-]*(?:(?<![\w'])(?:no(?! matter)|nope|wait|sorry|actually|rather|instead|i mean|i meant|make (?:it|that)|change (?:it|that)(?: to)?|let's (?:say|do|make it)|scratch that|never ?mind(?: that)?|forget (?:that|it)|it's|to|on second thought)(?![\w'])))*[\s,;:.!?–—-]*/g;
const FORGET = /scratch that|never ?mind|forget (?:that|it)/;
const sortOf = (one: Words) => (one.dates || one.repeat || one.vague ? 'day' : one.from || one.to ? 'time' : one.length ? 'length' : one.part || one.around ? 'part' : '');

/** Blanks out asides and corrected words. A corrected hour that stands alone ("no, 6") comes back as a token. */
function clean(message: string, today: string): { text: string; given: Token[] } {
  let text = message;
  const lower = () => text.replace(/[’‘]/g, "'").toLowerCase();
  for (const aside of ASIDES) for (const { 0: words, index } of lower().matchAll(aside)) text = blankOut(text, index, index + words.length);

  const given: Token[] = [];
  for (const { 0: words, index } of lower().matchAll(BACK)) {
    const end = index + words.length;
    const small = lower();
    const before = tokensOf(small.slice(0, index), today, given).reverse();
    const hour = new RegExp(raw`${CLOCK}(?= *(?:$|[,.;!?]|and\b|on\b|for\b|with\b|${FULL}|today|tomorrow))`, 'y');
    hour.lastIndex = end;
    const alone = hour.exec(small);
    const next = tokensOf(small.slice(end), today).find(({ start }) => start === 0);
    const old = next ? before.find((one) => sortOf(one) === sortOf(next)) : alone && before.find((one) => one.from);
    if (old) {
      const from = next?.from ?? (alone && hourOf(alone[1], alone[2]));
      const to = next ? end + next.end : end + (alone?.[0].length ?? 0);
      if (from && !(from.half ?? null)) {
        // "From 5 to 6, no, 7" is about the end, and "at 5 pm, no, 6" is still in the afternoon.
        const both = alone && !next && old.to;
        given.push({ ...next, start: end, end: to, ...(both ? { from: old.from, to: from } : { from: { ...from, half: old.from?.half } }) });
      }
      text = blankOut(blankOut(text, old.start, old.end), index, end);
      continue;
    }
    if (/^[\s,;:.!?–—-]*(?:actually|instead|rather)[\s,;:.!?–—-]*$/.test(words) || !words.trim()) continue;
    // "Lunch with Sam, sorry, Maya", "call Mom, no, call Dad"
    const [last, name] = [/\p{Lu}[\p{L}'’]+$/u.exec(text.slice(0, index)), /^\p{Lu}[\p{L}'’]+/u.exec(text.slice(end))];
    const first = /^[a-z']{3,}/.exec(small.slice(end))?.[0];
    const again = first ? small.slice(0, index).search(new RegExp(raw`(?<![\w'])${first}(?![\w'])(?!.*(?<![\w'])${first}(?![\w']))`)) : -1;
    if (last && name && again < 0) text = blankOut(text, last.index, end);
    else if (again >= 0 && index - again < 80) text = blankOut(text, again, end);
    else if (FORGET.test(words)) text = blankOut(text, Math.max(0, ...['.', '!', '?', '\n'].map((one) => text.lastIndexOf(one, index - 1) + 1)), end);
  }
  return { text, given };
}

// From words to plans

interface Plan {
  start: number;
  end: number;
  tokens: Token[];
  /** Which sentence it is in. */
  sentence: number;
}

const JOIN = /^[\s,]*(?:(?:and|then|also|so|plus|but|oh|okay|ok|well|yeah|yes|hey|hi|hello|right|alright|after that|finally|maybe|just|next|lastly)\b[\s,]*)+/i;
const WANT = "(?:i|we)(?:['’]d| would|['’]m|['’]re| am| are)? (?:(?:also|really|always|still|just|probably|kind of|gonna) )*";
/** Asking for a place in the calendar: "put", "schedule", "block off". A thing to do keeps its verb: "put the trash out". */
const PUT = "(?:schedul(?:e|ing)|(?:add|adding|put|putting|pencil|penciling|squeeze|fit|block|blocking|reserve|throw|stick|slot|insert|get)(?: me)?(?: (?:in|down|off|out))?(?= (?:an?|some|time|in|for|my|\\d)\\b)|(?:put|add|block|pencil)(?: (?:in|down))?(?! (?:the|out|away|on|together|up|down|away|off)\\b)|(?:set(?: up)?|make|create|plan|book|have)(?= (?:me )?(?:an? )?(?:new )?(?:event|appointment|reminder|time|slot|meeting|call|entry)\\b))(?: me| us)?(?: in)?";
/** What stands before the plan itself. */
const LEAD = new RegExp(
  `^(?:${[
    `${WANT}(?:want(?:ed)?|need|have|like|love|hope|plan|wish|got|going|planning|hoping|thinking|trying|supposed|wanting|looking)(?: to| about| of)(?! (?:the|my)\\b)`, `${WANT}(?:wanna|gotta|gonna|need|have|having|doing|got|should|must|will|can|could)(?: to)?`,
    "(?:i|we)(?:['’]ve| have) (?:also )?got(?: to)?", "(?:i|we)['’]ll", "there(?:['’]s| is| will be)",
    `${WANT}(?:want|like)(?: it| that)?`, '(?:would|could|can|will) you(?: mind)?', "(?:can|could|may|shall|should) (?:i|we)(?: have| get)?", 'do you think (?:i|we|you) (?:can|could)', 'is it possible to', "is there (?:any|a) (?:way|chance)(?: that)?(?: (?:i|we|you) (?:can|could))?", "i (?:promised|told|agreed with) (?:\\w+ )?(?:that )?(?:i would|i['’]d|to)", "(?:i was )?wondering if (?:i|we|you) (?:can|could)",
    'remind me (?:to|about|that)', "(?:don['’]t|do not) (?:let me )?forget(?: to| about)?", '(?:please )?remember to', "let['’]s(?: do| go with| say)?", 'please', PUT,
    "(?:an? )?(?:new )?(?:event|time slot|slot|entry|reminder|some time|a little time|time|block)(?: (?:called|named|titled|to|for|of|about|where i))",
    '(?:go|going) (?:for|on)(?= (?:an? |my )?(?:\\w+ )?(?:run|jog|walk|swim|hike|ride|bike ride|drive)\\b)', '(?:do|doing)(?= an? )', "(?:have|having|get|do)(?= (?:an? )?(?:\\w+ )?(?:lunch|dinner|breakfast|brunch|coffee|drinks|meeting|call|appointment|haircut|class|exam)\\b)",
    'an?', 'the', 'my', 'to', 'for', 'that', 'of', 'like', 'is',
  ].join('|')})(?!\\w)\\s*`,
  'i',
);
const HANGING = /[\s,:–-]*(?<!\w)(?:on|at|by|for|from|in|the|a|an|my|and|then|due|starting|starts|this|also|too|or|to|be|with|is|it|around|about|but|so|again tomorrow)$/i;
const NOTHING = /^(?:(?:that|it)['’]?s?(?: (?:it|all|is|was|will be|would be|should be|starts?|okay|fine|good))?|thanks?(?: you)?|please|hello|hi|hey|yes|yeah|no|ok(?:ay)?|i|we|you|this|the|one|is|was|be|do|have|get|go|want|need|like|which is|there|sometime|some|time|an? ?(?:event|thing|time)?|event|something|anything|things|both|all(?: of (?:it|them|that))?|schedule|add|put|book|plan|start(?:s|ing)?|end(?:s|ing)?|(?:i|we) (?:want|need|can|do|have|think|guess)|can i|can you|today|free)$/i;
/** Said about a plan or about nothing, and never the name of one. */
const CHATTER = /^(?:it|its|it['’]s|that|that['’]s|this|these|those|he|she|they|they['’]re|you|you['’]re|i|i['’]m|i['’]ve|i['’]d|we|we['’]re|just|really|so|because|if|when|what|which|who|sorry|well|nothing|whatever|not|too|very|was|were|went|felt|been|has been)\b/i;
/** "What do I have today?" asks, and "I went for a run" tells. */
const NO_PLAN = /\blast (?:mon|tues|wednes|thurs|fri|satur|sun)day\b|^[\s,]*(?:(?:so|and|okay|ok|hey|well|then)[\s,]+)*(?:(?:yesterday|last night)\b|no plans\b|nothing (?:is )?planned\b|(?:i|we) (?:can['’]?t|cannot|can not|couldn['’]t|won['’]t) (?!forget)|(?:what|when|how|why|who|where|which)(?:['’]s|['’]re)? (?:is|are|do|does|did|am|was|were|time|about|many|much|else|my|on|the|i|have|should)\b|(?:do|did|am|are|is) (?:i|we|there(?! (?:any|a) (?:way|chance)))\b|(?:are|is) my\b|(?:(?:can|could|would) you |please |i (?:want|need|have) to )*(?:move|cancel|reschedule|delete|remove|postpone) (?:my|the|that|this|today|it|all)\b|(?:i|we) (?:went|had|did|ran|saw|felt|woke|slept|ate|was(?! (?:thinking|hoping|wondering|planning|going))|were(?! (?:thinking|hoping|planning|going))|finished|loved|hated)\b)/i;
const DO = '(?:buy|call|clean|cook|email|text|finish|fix|get|pay|pick up|read|send|study|take|wash|water|write|return|order|walk|practice|vacuum|drop off|submit|print)';
const TWO = new RegExp(raw`(?<=(?:^|[,.;!?\n]|\bto|\band) *${DO} [^,.;!?\n]{2,60}) and (?:then |also )?(?=${DO} \w)`, 'gi');
const BEGINS = new RegExp(`^ ${DO} \\w`, 'i');
/** Where a new wish begins, also without any comma. */
const WISH = /(?<![\w'’])(?:(?:and|but|so|then|also|plus|oh) )*(?:(?:i|we)(?:['’]d| would| also| really| just)* (?:want|need|like to|love to|have to|have an?|wanna|gotta|should)|(?:can|could|would) (?:i|you|we)|remind me|don['’]t forget|let['’]s)(?![\w'’])/gi;

const blank = (text: string, plan: Plan) => {
  let words = '';
  let at = plan.start;
  for (const { start, end } of plan.tokens.filter((one) => one.end > one.start)) {
    words += `${text.slice(at, start)} `;
    at = end;
  }
  return words + text.slice(at, plan.end);
};

function titleOf(text: string, plan: Plan): string {
  let title = blank(text, plan).replace(/\s+/g, ' ').replace(/ (?=[,.;:!?])/g, '').replace(/,{2,}/g, ',');
  for (let before = ''; before !== title; ) {
    before = title;
    title = title.replace(JOIN, '').replace(LEAD, '').replace(/^[\s,.:;!?–-]+|[\s,.:;!?–-]+$/g, '').replace(HANGING, '');
  }
  if (NOTHING.test(title)) return '';
  return title && title[0]!.toUpperCase() + title.slice(1);
}

const says = (plan: { tokens: Token[] }, what: keyof Words) => plan.tokens.some((one) => one[what] !== undefined);
const hasDay = (plan: { tokens: Token[] }) => says(plan, 'dates') || says(plan, 'repeat') || says(plan, 'vague');
/** "Maya", "Theo and Ana": more people for the plan before. */
const isNames = (words: string) => /^(?:(?!I\b)\p{Lu}[\p{L}'’-]*(?: (?:and|&) | |$))+$/u.test(words.replace(JOIN, '').trim());

/** One plan for each thing in the message. A new one starts at a comma, or where a second day or time comes. */
function split(text: string, tokens: Token[]): Plan[] {
  const plans: Plan[] = [];
  const inToken = (at: number) => tokens.some(({ start, end }) => at >= start && at < end);
  const marks = [...text.matchAll(/[,;\n]|(?<!\b(?:dr|mr|mrs|ms|st))[.!?](?=\s|$)/gi)].filter(({ index }) => !inToken(index)).map((one) => ({ at: one.index, skip: 1, full: one[0] !== ',' }));
  // "At 5 p.m. I want": this dot also ends the sentence.
  const dots = tokens.filter(({ end }) => text[end - 1] === '.' && /^\s+\p{Lu}/u.test(text.slice(end)) && !new RegExp(`^\\s+(?:${FULL}|today|tomorrow)`, 'i').test(text.slice(end)));
  marks.push(...dots.map(({ end }) => ({ at: end, skip: 0, full: true })));
  // "Buy milk and call the plumber": two things to do
  for (const { index } of text.matchAll(TWO)) if (!inToken(index)) marks.push({ at: index, skip: 0, full: false });
  // "Dentist tomorrow at 3 call Mom", without a pause
  for (const { start, end } of tokens) if (BEGINS.test(text.slice(end)) && /\p{L}/u.test(text.slice(Math.max(0, ...marks.filter(({ at }) => at < start).map(({ at }) => at)), start).replace(LEAD, '')) && !tokens.some((one) => one.start >= end && one.start < end + 3)) marks.push({ at: end, skip: 0, full: false });
  // A new wish begins once the last one has said when, or behind a remark.
  for (const { index } of text.matchAll(WISH)) {
    const from = Math.max(0, ...marks.filter(({ at }) => at < index).map(({ at, skip }) => at + skip));
    if (tokens.some(({ start, end }) => start >= from && end <= index) || /^\W*(?:it|that|this|yesterday|i['’]m so|i(?:['’]m| am| was|['’]ve been)(?! (?:going|planning|thinking|hoping|supposed|wondering))|it['’]s|that['’]s)\b/i.test(text.slice(from, index))) marks.push({ at: index, skip: 0, full: false });
  }
  let start = 0;
  let sentence = 0;
  for (const { at, skip, full } of [...marks.sort((a, b) => a.at - b.at), { at: text.length, skip: 1, full: true }]) {
    plans.push(...pieces(text, start, at, tokens.filter((one) => one.start >= start && one.end <= at), sentence));
    if (full) sentence++;
    start = at + skip;
  }
  return plans.filter((plan) => text.slice(plan.start, plan.end).trim() !== '');
}

function pieces(text: string, from: number, to: number, tokens: Token[], sentence: number): Plan[] {
  const plans: Plan[] = [];
  let plan: Plan = { start: from, end: to, tokens: [], sentence };
  const cutAt = (at: number) => {
    plans.push({ ...plan, end: at });
    plan = { start: at, end: to, tokens: [], sentence };
  };
  for (const token of tokens) {
    const last = plan.tokens.at(-1);
    const gap = last ? text.slice(last.end, token.start) : '';
    const words = gap.replace(JOIN, '').trim();
    const second = (!!(token.dates || token.repeat || token.vague) && hasDay(plan) && !token.around) || (!!token.from && says(plan, 'from'));
    const another = JOIN.test(gap) && words !== '' && !isNames(words) && !NOTHING.test(words);
    if (last && (second || another)) cutAt(words ? last.end : token.start);
    plan.tokens.push(token);
  }
  // "Dentist at 3 and buy milk"
  const last = plan.tokens.at(-1);
  const rest = last ? text.slice(last.end, to) : '';
  if (last && JOIN.test(rest) && rest.replace(JOIN, '').trim() && !isNames(rest)) cutAt(last.end);
  plans.push(plan);
  return plans;
}

/** What only the page can turn into a time, so it has to see the words: "after lunch", "at 7". */
const hints = (token: Token) => !!token.part || !!token.around || (!!token.from && !token.from.half);

interface Named {
  plan: Plan;
  title: string;
}
/** Whether the words about when say only what the plan has not said yet. */
const adds = (plan: Plan, more: Plan) =>
  !(hasDay(plan) && hasDay(more)) && (['from', 'to', 'length', 'part', 'around'] as const).every((what) => !says(more, what) || !says(plan, what));
const sameWhen = (a: Plan, b: Plan) => JSON.stringify([a.tokens.find((one) => one.dates)?.dates, a.tokens.find((one) => one.from)?.from]) === JSON.stringify([b.tokens.find((one) => one.dates)?.dates, b.tokens.find((one) => one.from)?.from]);

/** Puts together what a comma tore apart, and hands on a day that stands on its own: "On Friday, dentist at 3". */
function join(text: string, plans: Plan[]): Named[] {
  const found: Named[] = [];
  /** Said before the plan it belongs to: "Can I have today? At 5?" */
  let loose: Plan | null = null;
  let day: Token | null = null;
  let sentence = -1;
  const titles = plans.map((plan) => titleOf(text, plan));
  plans.forEach((plan, at) => {
    if (plan.sentence !== sentence) day = null;
    sentence = plan.sentence;
    const title = titles[at]!;
    const last = found.at(-1);
    const before = last?.plan.sentence === sentence ? last : null;
    const extend = (one: Named, name?: string) => {
      one.plan.end = plan.end;
      one.plan.tokens.push(...plan.tokens);
      one.title = name ?? titleOf(text, one.plan);
    };
    if (!title) {
      if (plan.tokens.length === 0 || (last && sameWhen(last.plan, plan))) return;
      if (before && ((!hasDay(before.plan) && hasDay(plan)) || (!says(before.plan, 'from') && !hasDay(plan)) || adds(before.plan, plan))) extend(before, before.title);
      // "Physio Tuesday at 3 and Thursday at 4"
      else if (before && hasDay(plan)) found.push({ plan: { ...plan, tokens: [...before.plan.tokens.filter((one) => !one.dates && !one.repeat && !(one.from && says(plan, 'from'))), ...plan.tokens] }, title: before.title });
      // "Dentist tomorrow. It's at 3."
      else if (last && !before && adds(last.plan, plan) && !plans.some((one, i) => i > at && one.sentence === sentence && titles[i])) extend(last, last.title);
      else if (!before) {
        loose = { ...plan, start: loose?.start ?? plan.start, tokens: [...(loose?.tokens ?? []).filter((one) => !sortOf(one) || !plan.tokens.some((two) => sortOf(two) === sortOf(one))), ...plan.tokens] };
        day = plan.tokens.find((one) => one.dates) ?? day;
      }
      return;
    }
    if (before && / with /i.test(` ${before.title} `) && isNames(title) && !(before.plan.tokens.length > 0 && plan.tokens.length > 0)) return extend(before);
    // "Study group tomorrow, at the library"
    if (before && plan.tokens.length === 0 && /^(?:at|in|with|near) /i.test(title)) return extend(before);
    if (loose) {
      for (const token of loose.tokens) {
        const sort = sortOf(token);
        if (sort === 'day' ? hasDay(plan) : sort === 'part' ? says(plan, 'from') || says(plan, 'part') : sort === 'length' ? says(plan, 'to') || says(plan, 'length') : says(plan, 'from')) continue;
        plan.tokens.push({ ...token, start: plan.end, end: plan.end });
        // The page looks for the hint in the quote.
        if (hints(token)) plan.start = loose.start;
      }
      loose = null;
    }
    if (!hasDay(plan) && says(plan, 'from')) {
      const same = before?.plan.tokens.find((one) => one.dates?.length === 1 && !one.limit);
      const given = day ?? same;
      if (given) plan.tokens.push({ dates: given.dates, part: says(plan, 'part') ? undefined : given.part, start: plan.end, end: plan.end });
    } else if (!hasDay(plan) && day) plan.tokens.push({ dates: day.dates, part: day.part, start: plan.end, end: plan.end });
    found.push({ plan, title });
  });
  return found;
}

const SMALL = /^(?:an?|the|my|our|to|for|go|going|do|get|have|at|in|on|of|and|quick|short|appointment|session|event)$/;
const core = (title: string) => title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word && !SMALL.test(word)).map((word) => word.replace(/(?:ning|ing|s)$/, ''));

/** The same plan said twice is one: "I need to run today. A run at 5." What only one of them says is kept. */
function once(all: Named[]): Named[] {
  const kept: Named[] = [];
  for (const one of all) {
    const words = core(one.title);
    const twin = kept.find((other) => {
      const [small, large] = [core(other.title), words].sort((a, b) => a.length - b.length) as [string[], string[]];
      if (small.length === 0 || !small.every((word) => large.includes(word))) return false;
      return (['dates', 'repeat', 'from', 'goal'] as const).every((what) => {
        const [a, b] = [other, one].map(({ plan }) => plan.tokens.find((token) => token[what])?.[what]);
        return !a || !b || JSON.stringify(a) === JSON.stringify(b);
      }) && !(says(other.plan, 'dates') && says(one.plan, 'repeat')) && !(says(other.plan, 'repeat') && says(one.plan, 'dates'));
    });
    if (!twin) kept.push(one);
    else {
      // The words of the fuller one are quoted, and the longer name is kept.
      const [less, more] = one.plan.tokens.length >= twin.plan.tokens.length ? [twin.plan, one.plan] : [one.plan, twin.plan];
      const title = words.length > core(twin.title).length ? one.title : twin.title;
      const extra = less.tokens.filter((token) => !(sortOf(token) === 'day' ? hasDay(more) : more.tokens.some((other) => sortOf(other) === sortOf(token))));
      const tokens = [...extra.map((token) => ({ ...token, start: more.end, end: more.end })), ...more.tokens];
      const start = extra.some(hints) ? Math.min(less.start, more.start) : more.start;
      const end = start < more.start || !extra.some(hints) ? more.end : Math.max(less.end, more.end);
      Object.assign(twin, { title, plan: { ...more, tokens, start, end } });
    }
  }
  return kept;
}

// What kind of plan it is

const either = (words: string) => new RegExp(raw`(?<!\w)(?:${words.trim().split(/\s+/).join('|')})(?!\w)`, 'i');
const WORK = either(`work class(?:es)? lecture lab exams? midterms? finals? test quiz(?:zes)? meetings? stand-?up reports? homework assignments? papers? essays?
  projects? presentation slides deadline shift interview study studying seminar thesis client boss review emails? submit invoice sync conference tutorial recitation problem.set due`);
const LEISURE = /\b(?:yoga|dance|dancing|cooking|pottery|pilates|spin|swim(?:ming)?|gym|fitness|art|guitar|piano)\b/i;
const EARLY = either('breakfast sunrise standup get.up wake.up');
const LATE = either('dinner drinks party concert movies? cinema theater theatre supper bar show');
const WHOLE_DAY = either('birthday anniversary deadline holiday vacation trip due');

/** Which half of the day it is, if the plan says so. Null means the user has to say it. */
function halfOf({ hour, half }: Hour, part: Part | undefined, title: string): 'am' | 'pm' | null {
  if (half) return half;
  if (part) return part === 'morning' || (part !== 'afternoon' && hour < 4) ? 'am' : 'pm';
  if (hour === 0) return 'pm';
  if (EARLY.test(title) && hour >= 5) return 'am';
  if (LATE.test(title) && hour >= 4) return 'pm';
  if (WORK.test(title)) return hour >= 7 ? 'am' : 'pm';
  if (hour >= 10) return 'am';
  return hour <= 5 ? 'pm' : null;
}
const inMinutes = ({ hour, minute }: Hour, half: 'am' | 'pm') => (hour + (half === 'pm' ? 12 : 0)) * 60 + minute;

function timesOf(from: Hour | undefined, to: Hour | undefined, part: Part | undefined, length: number | undefined, title: string): [string | null, string | null] {
  if (!from) return [null, null];
  let half = halfOf(from, part, title);
  // "2 to 3 pm", "11 to 1 pm"
  if (to?.half && !from.half) {
    const end = inMinutes(to, to.half);
    half = inMinutes(from, 'pm') < end || end === 0 ? 'pm' : 'am';
  }
  if (!half) return [null, null];
  const start = inMinutes(from, half);
  if (!to) return [timeOf(start), length ? timeOf(start + length) : null];
  const end = to.half ? inMinutes(to, to.half) : inMinutes(to, half) > start ? inMinutes(to, half) : inMinutes(to, half) + 12 * 60;
  return [timeOf(start), timeOf(end)];
}

/** "Start running again" is a habit, and "read 24 books this year" a goal. */
function goalOf(title: string, words: Words, text: string): PlanItem['resolution'] {
  const plain = title.replace(/^start(?: to)? /i, '').replace(/ (?:again|more often|regularly)$/i, '');
  const name = plain && plain[0]!.toUpperCase() + plain.slice(1);
  if (words.goal && words.goal.count > 0) return { title: name, targetCount: words.goal.count, targetPeriod: words.goal.period };
  const many = /^(\w+) (\d{1,3}) (.+?),? (?:this|a|per|in a|every) (year|month)$/i.exec(title) ?? /^(\w+) (\d{1,3}) (.+)$/i.exec(/ (?:a|per|this) year\b/i.test(text) ? title.replace(/ (?:a|per|this) year$/i, '') : '');
  if (many && Number(many[2]) > 0) return { title: `${many[1]} ${many[3]}`, targetCount: Number(many[2]), targetPeriod: (many[4]?.toLowerCase() ?? 'year') as Period };
  if (/^start(?: to)? \w+/i.test(title) && title !== plain && (/ing\b/i.test(plain) || /again$|often$|regularly$/i.test(title))) return { title: name, targetCount: 2, targetPeriod: 'week' };
  return null;
}

const MOST = 12;

/** Every plan in the message, in the user's own words. Empty if there is none. */
export function readPlans(message: string, today: string): PlanItem[] {
    const heard = tidy(message);
  if (heard.toLowerCase().length !== heard.length) return [];
  const { text, given } = clean(heard, today);
  const small = text.replace(/[’‘]/g, "'").replace(/\s/g, ' ').toLowerCase();
  const sure = ({ plan }: Named) => !NO_PLAN.test(text.slice(plan.start, plan.end));
  const found = once(join(text, split(text, tokensOf(small, today, given)).filter((plan) => sure({ plan, title: '' }))));
  const whens = found.some(({ plan }) => plan.tokens.length > 0);
  return found.flatMap(({ plan, title }) => itemsOf(heard, plan, title, today, whens)).slice(0, MOST);
}

function itemsOf(message: string, plan: Plan, title: string, today: string, whens: boolean): PlanItem[] {
  const words: Words = Object.assign({}, ...plan.tokens.map(({ start: _, end: __, ...rest }) => Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))));
  const own = plan.tokens.filter(({ start, end }) => end > start);
  const sourceText = message.slice(plan.start, plan.end).replace(JOIN, '').replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '');
  // A long sentence that says nothing about when is more likely a thought than a plan.
  if (own.length === 0 && !LEAD.test(sourceText) && title.split(' ').length > 8) return [];
  // Neither is a remark, least of all beside a real plan.
  if (CHATTER.test(title) && (own.length === 0 || !/^\w+ (?:has|have|needs?|wants?)\b/i.test(title))) return [];
  if (whens && plan.tokens.length === 0 && title.split(' ').length > 8) return [];

  const kind: Kind = WORK.test(title) && !LEISURE.test(title) ? 'work' : 'life';
  const [startTime, endTime] = timesOf(words.from, words.to, words.part, words.length, title);
  const { repeat = [], until, limit } = words;
  const resolution = goalOf(title, words, sourceText);
  const limited = !!limit && !words.from;
  const allDay = !startTime && !words.from && !words.part && (limited || WHOLE_DAY.test(sourceText)) && !words.someday;
  const make = (date: string | null): PlanItem => ({
    title: title.slice(0, 120),
    kind,
    sourceText,
    date,
    weekday: date ? weekdayOf(date) : null,
    startTime,
    endTime,
    allDay: allDay && date !== null,
    repeatDays: repeat,
    repeatUntil: repeat.length > 0 ? (until ?? null) : null,
    resolution,
    unclear: [...(date || repeat.length > 0 ? [] : ['date' as const]), ...(startTime || allDay ? [] : ['startTime' as const]), ...(endTime || allDay ? [] : ['endTime' as const])],
  });
  if (repeat.length > 0 || words.vague || !words.dates) return [make(null)];
  // Before Thursday means Wednesday at the latest.
  // Said on a Thursday, the next one is meant.
  const dates = limited && limit === 'before' ? words.dates.map((date) => addDays(date, date === today ? 6 : -1)) : words.dates;
  return dates.map((date) => make(date >= today ? date : null));
}
