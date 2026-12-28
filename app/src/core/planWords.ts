import { WEEKDAYS, type PlanItem, type Weekday } from '../../../shared/contracts.ts';
import { addDays, isDate, toDate } from './dates.ts';
import { weekdayOf, weekStart, type Kind } from './schedule.ts';

/**
 * Reads plans from a typed or spoken message on the phone, without AI: "dentist tomorrow at 3, run every Tuesday at 7".
 * English only. What the words leave open stays open, so that the user is asked about it.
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
  rule(`(on )?(next )?(${ANY}(?:, ${ANY})*,? (?:and|&) (?:on )?${ANY})`, ([, , following, days], today) => ({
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
const TIMES: Rule[] = [
  rule('(?:at |by |before |around )?(?:12 )?noon', () => ({ from: { hour: 0, minute: 0, half: 'pm' } })),
  rule('(?:at |by |before |around )?midnight', () => ({ from: { hour: 0, minute: 0, half: 'am' } })),
  rule(`(from |between |at )?${CLOCK}${HALF}? ?(?:-|–|to|until|till|and) ?${CLOCK}${HALF}?`, ([all, lead, h1, m1, half1, h2, m2, half2]) => {
    // "Chapters 3 to 5" is no time, and "at 3 and 5" is two of them.
    if (!lead && !half1 && !half2 && !(m1 && m2)) return null;
    if (/ and /.test(all!) && !lead?.startsWith('between')) return null;
    const [from, to] = [hourOf(h1, m1, half1), hourOf(h2, m2, half2)];
    return from && to ? { from, to } : null;
  }),
  rule(`(?:until|till) ${CLOCK}${HALF}?`, ([, h, m, half]) => {
    const to = hourOf(h, m, half);
    return to && { to };
  }),
  rule(raw`(?:at |around |by )?(half|quarter) (past|to) (${NUMBER})${HALF}?`, ([, piece, way, hour, half]) => {
    const h = numberOf(hour!);
    const minute = piece === 'half' ? '30' : way === 'to' ? '45' : '15';
    const from = hourOf(String(way === 'to' ? h - 1 || 12 : h), minute, half);
    return from && { from };
  }),
  rule(`(at |by |before |around |about |from |starting at |starting )?${CLOCK}(?:${HALF}| ?(o['’]?clock))?`, ([, lead, h, m, half, clock]) => {
    if (!lead && !half && !clock && !/^\d\d$/.test(m ?? '')) return null;
    const from = hourOf(h, m, half);
    return from && { from };
  }),
];

// Everything else that says when

const OTHERS: Rule[] = [
  rule(`(?:every|each) (${ANY}s?(?:(?:, | and | & |, and )(?:every |on )?${ANY}s?)*)`, ([, days]) => ({ repeat: daysIn(days!) })),
  rule(`(?:on )?(${FULL}s(?:(?:, | and | & |, and )(?:on )?${FULL}s)*)`, ([, days]) => ({ repeat: daysIn(days!) })),
  rule('(?:every|each) (?:other|second|two|2|three|3) (?:weeks?|days?|months?|' + `${ANY})|(?:every|each) (?:month|year)|monthly|yearly`, () => ({ vague: true })),
  rule('every weekday|(?:on )?weekdays', () => ({ repeat: ['mon', 'tue', 'wed', 'thu', 'fri'] })),
  rule('(?:every|on) weekends?|weekends', () => ({ repeat: ['sat', 'sun'] })),
  rule(`(?:every|each) (?:single )?(?:day|(${PART}))|every ?day|daily`, ([, part]) => ({ repeat: [...WEEKDAYS], part: part as Part })),
  rule(`(once|twice|(${NUMBER}) ?(?:times|x)) (?:a|per|each|every) (day|week|month|year)`, ([, how, n, period]) => {
    const count = how === 'once' ? 1 : how === 'twice' ? 2 : numberOf(n!);
    return { goal: period === 'day' ? { count: count * 7, period: 'week' } : { count, period: period as Period } };
  }),
  rule(raw`for (?:about )?(half an hour|an hour and a half|an hour|(${NUMBER})(?: and a (half))? ?(h|hours?|hrs?|m|min|mins|minutes?))`, ([, all, n, half, unit]) => {
    const fixed = { 'half an hour': 30, 'an hour and a half': 90, 'an hour': 60 }[all!];
    return { length: fixed ?? Math.round((numberOf(n!) + (half ? 0.5 : 0)) * (unit!.startsWith('h') ? 60 : 1)) };
  }),
  rule('some ?day|one day|eventually|at some point', () => ({ someday: true })),
];

const LIMIT = /(?<!\w)(by|before|due(?: on| by)?|no later than) /y;
const UNTIL = /(?<!\w)(?:until|till|through) /y;
const UNTIL_MONTH = new RegExp(`(?:the end of )?${MONTH}(?!\\w)`, 'y');
const LOOSE_PART = new RegExp(`(?:in the |at )?(${PART})(?!\\w)`, 'y');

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
function tokensOf(text: string, today: string): Token[] {
  const tokens: Token[] = [];
  const after = (pattern: RegExp, at: number) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    return found && { word: found[1], end: at + found[0].length };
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
    const until = after(UNTIL, at);
    const untilDay = until && match(DAYS, text, until.end, today);
    // "Until March" is not one clear day, and is asked about.
    const untilMonth = until && after(UNTIL_MONTH, until.end);
    if (untilDay) {
      add(untilDay.end, { until: untilDay.words.dates?.at(-1) ?? 'not clear' });
      continue;
    }
    if (untilMonth) {
      add(untilMonth.end, { until: 'not clear' });
      continue;
    }
    const limit = after(LIMIT, at);
    const limitDay = limit && match(DAYS, text, limit.end, today);
    if (limitDay) {
      add(limitDay.end, { ...limitDay.words, limit: limit.word === 'before' ? 'before' : 'by' });
      continue;
    }
    const found = match(OTHERS, text, at, today) ?? match(DAYS, text, at, today) ?? match(TIMES, text, at, today);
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

// From words to plans

interface Plan {
  start: number;
  end: number;
  tokens: Token[];
  /** Which sentence it is in. */
  sentence: number;
}

const JOIN = /^[\s,]*(?:(?:and|then|also|so|plus|but|oh|okay|ok|um+|uh+|well|after that|finally|maybe)\b[\s,]*)+/i;
/** What stands before the plan itself. */
const LEAD = new RegExp(
  `^(?:${[
    "(?:i|we)(?:['’]d| would)? (?:(?:also|really|always|still|just|probably) )*(?:want|need|have|like|love|hope|plan|wish|got) to",
    "(?:i|we)(?:['’]ve| have)? (?:also )?got(?: to)?", '(?:i|we) (?:also )?(?:have|need|should|must|will|can)', "(?:i['’]m|i am|we['’]re|we are) (?:(?:also|probably) )?(?:going to|planning to|gonna|having|doing)",
    "(?:i|we)['’]ll", "there(?:['’]s| is)", 'remind me (?:to|about)', "(?:don['’]t|do not) forget (?:to|about)?", 'remember to', "let['’]s", 'please', 'an?', 'my', 'to',
  ].join('|')})(?!\\w)\\s*`,
  'i',
);
const HANGING = /[\s,:–-]*(?<!\w)(?:on|at|by|for|from|in|the|and|then|due|starting|this|also|um+|uh+|or)$/i;
const NOTHING = /^(?:that['’]?s (?:it|all)|thanks?(?: you)?|please|hello|hi|hey|yes|no|i|we|it|that|this|is|was)$/i;

const blank = (text: string, plan: Plan) => {
  let words = '';
  let at = plan.start;
  for (const { start, end } of plan.tokens) {
    words += `${text.slice(at, start)} `;
    at = end;
  }
  return words + text.slice(at, plan.end);
};

function titleOf(text: string, plan: Plan): string {
  let title = blank(text, plan).replace(/\s+/g, ' ').replace(/ (?=[,.;:!?])/g, '');
  for (let before = ''; before !== title; ) {
    before = title;
    title = title.replace(JOIN, '').replace(LEAD, '').replace(/^[\s,.:;!?–-]+|[\s,.:;!?–-]+$/g, '').replace(HANGING, '');
  }
  if (NOTHING.test(title)) return '';
  return title && title[0]!.toUpperCase() + title.slice(1);
}

const says = (plan: Plan, what: keyof Words) => plan.tokens.some((one) => one[what] !== undefined);
const hasDay = (plan: Plan) => says(plan, 'dates') || says(plan, 'repeat') || says(plan, 'vague');
/** "Maya", "Theo and Ana": more people for the plan before. */
const isNames = (words: string) => /^(?:(?!I\b)\p{Lu}[\p{L}'’-]*(?: (?:and|&) | |$))+$/u.test(words.replace(JOIN, '').trim());

/** One plan for each thing in the message. A new one starts at a comma, or where a second day or time comes. */
function split(text: string, tokens: Token[]): Plan[] {
  const plans: Plan[] = [];
  const inToken = (at: number) => tokens.some(({ start, end }) => at >= start && at < end);
  let start = 0;
  let sentence = 0;
  const cuts = [...text.matchAll(/[,;\n]|(?<!\b(?:dr|mr|mrs|ms|st))[.!?](?=\s|$)/gi)].filter(({ index }) => !inToken(index));
  for (const cut of [...cuts, null]) {
    const end = cut?.index ?? text.length;
    plans.push(...pieces(text, start, end, tokens.filter((one) => one.start >= start && one.end <= end), sentence));
    if (cut && cut[0] !== ',') sentence++;
    start = end + 1;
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
    const second = (!!(token.dates || token.repeat || token.vague) && hasDay(plan)) || (!!token.from && says(plan, 'from'));
    const another = JOIN.test(gap) && words !== '' && !isNames(words);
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

/** Puts together what a comma tore apart, and hands on a day that stands on its own: "On Friday, dentist at 3". */
function join(text: string, plans: Plan[]): { plan: Plan; title: string }[] {
  const found: { plan: Plan; title: string }[] = [];
  let day: Token | null = null;
  let sentence = -1;
  for (const plan of plans) {
    if (plan.sentence !== sentence) day = null;
    sentence = plan.sentence;
    const title = titleOf(text, plan);
    const before = found.at(-1)?.plan.sentence === sentence ? found.at(-1)! : null;
    const extend = () => {
      before!.plan.end = plan.end;
      before!.plan.tokens.push(...plan.tokens);
      before!.title = titleOf(text, before!.plan);
    };
    if (!title) {
      if (!before) day = plan.tokens.find((one) => one.dates) ?? null;
      else if ((!hasDay(before.plan) && hasDay(plan)) || (!says(before.plan, 'from') && !hasDay(plan))) extend();
      // "Physio Tuesday at 3 and Thursday at 4"
      else if (hasDay(plan)) found.push({ plan: { ...plan, tokens: [...before.plan.tokens.filter((one) => !one.dates && !one.repeat && !(one.from && says(plan, 'from'))), ...plan.tokens] }, title: before.title });
      continue;
    }
    if (before && / with /i.test(` ${before.title} `) && isNames(title) && !(before.plan.tokens.length > 0 && plan.tokens.length > 0)) {
      extend();
      continue;
    }
    if (!hasDay(plan) && says(plan, 'from')) {
      const same = JOIN.test(text.slice(plan.start, plan.end)) ? before?.plan.tokens.find((one) => one.dates?.length === 1 && !one.limit) : undefined;
      const given = day ?? same;
      if (given) plan.tokens.push({ dates: given.dates, part: says(plan, 'part') ? undefined : given.part, start: plan.end, end: plan.end });
    } else if (!hasDay(plan) && day) plan.tokens.push({ dates: day.dates, part: day.part, start: plan.end, end: plan.end });
    found.push({ plan, title });
  }
  return found;
}

// What kind of plan it is

const either = (words: string) => new RegExp(raw`(?<!\w)(?:${words.trim().split(/\s+/).join('|')})(?!\w)`, 'i');
const WORK = either(`work class(?:es)? lecture lab exams? midterms? finals? test quiz(?:zes)? meetings? stand-?up reports? homework assignments? papers? essays?
  projects? presentation slides deadline shift interview study studying seminar thesis client boss review emails? submit invoice sync conference tutorial recitation problem.set due`);
const EARLY = either('breakfast sunrise standup');
const LATE = either('dinner drinks party concert movies? cinema theater theatre supper bar show');
const SPORT = either('runs? running jog gym yoga swim swimming workout hike bike pilates climbing training flight train');
const WHOLE_DAY = either('birthday anniversary deadline holiday vacation trip due');

/** Which half of the day it is, if the plan says so. Null means the user has to say it. */
function halfOf({ hour, half }: Hour, part: Part | undefined, title: string): 'am' | 'pm' | null {
  if (half) return half;
  if (part) return part === 'morning' ? 'am' : part === 'night' && (hour === 0 || hour < 4) ? 'am' : 'pm';
  if (hour === 0) return 'pm';
  if (EARLY.test(title) && hour >= 5) return 'am';
  if (LATE.test(title) && hour >= 4) return 'pm';
  if (WORK.test(title)) return hour >= 7 ? 'am' : 'pm';
  if (hour >= 10) return 'am';
  return hour <= (SPORT.test(title) ? 4 : 5) ? 'pm' : null;
}
const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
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
  if (!to) return [clock(start), length ? clock(start + length) : null];
  const end = to.half ? inMinutes(to, to.half) : inMinutes(to, half) > start ? inMinutes(to, half) : inMinutes(to, half) + 12 * 60;
  return [clock(start), clock(end)];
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
  // The same length, so that every place is also one in the message.
  const small = message.replace(/[’‘]/g, "'").replace(/\s/g, ' ').toLowerCase();
  if (small.length !== message.length) return [];
  const flat = message.replace(/[^\S\n]/g, ' ');
  const found = join(flat, split(flat, tokensOf(small, today)));
  return found.flatMap(({ plan, title }) => itemsOf(message, plan, title, today)).slice(0, MOST);
}

function itemsOf(message: string, plan: Plan, title: string, today: string): PlanItem[] {
  const words: Words = Object.assign({}, ...plan.tokens.map(({ start: _, end: __, ...rest }) => Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))));
  const own = plan.tokens.filter(({ start, end }) => end > start);
  const sourceText = message.slice(plan.start, plan.end).replace(JOIN, '').replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '');
  // A long sentence that says nothing about when is more likely a thought than a plan.
  if (own.length === 0 && !LEAD.test(sourceText) && title.split(' ').length > 8) return [];

  const kind: Kind = WORK.test(title) ? 'work' : 'life';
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
  const dates = limited && limit === 'before' ? words.dates.map((date) => addDays(date, -1)) : words.dates;
  return dates.map((date) => make(date >= today ? date : null));
}
