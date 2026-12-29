import { WEEKDAYS, type PlanItem } from '../../../shared/contracts.ts';
import { tidy } from '../../../shared/spoken.ts';
import { addDays, isDate } from './dates.ts';
import { firstDate, isTime } from './events.ts';
import { minutesOf, weekdayOf, weekStart, type EventInput, type Kind } from './schedule.ts';

/** An event the AI understood, which may still have open questions. */
export interface Draft {
  key: string;
  input: Omit<EventInput, 'date'> & { date: string | null };
  /** A goal to add to Life as well. */
  resolution: PlanItem['resolution'];
  /** False for a goal that has no day yet, which goes to Life only. */
  placed: boolean;
  /** Something to do once, without a day. It goes to Someday in Life. */
  someday: boolean;
  /** True while a last date was mentioned but not understood. Set it to false for "no end". */
  untilUnclear: boolean;
  /** What nobody said and `assume` filled in. The page says so. */
  assumed: Assumed[];
}
export type Assumed = 'date' | 'startTime' | 'repeatUntil';

/**
 * Turns the AI's items into drafts. Anything that does not add up is emptied. It is never quietly corrected:
 * `assume` fills it in, and the page shows what was assumed.
 */
export function checkPlan(items: PlanItem[], message: string, today: string): Draft[] {
  // The AI reads the message without its "um"s, so a quote can come from either.
  const heard = [plain(message), plain(tidy(message))];
  return items.map((item, index) => {
    const quote = plain(item.sourceText);
    const quoted = quote !== '' && heard.some((text) => text.includes(quote));
    const { repeatDays } = item;

    let date: string | null = null;
    if (quoted && repeatDays.length > 0) {
      // A repeat without a clear first day starts with the next of its weekdays.
      const from = item.date && isDate(item.date) && item.date > today ? item.date : today;
      date = firstDate({ date: from, repeatDays });
    } else if (
      quoted &&
      item.date &&
      isDate(item.date) &&
      item.date >= today &&
      weekdayOf(item.date) === item.weekday &&
      !item.unclear.includes('date')
    ) {
      date = item.date;
    }

    const usable = (time: string | null) => (quoted && !item.allDay && time && isTime(time) ? time : null);
    const startTime = item.unclear.includes('startTime') ? null : usable(item.startTime);
    const endTime = item.unclear.includes('endTime') ? null : usable(item.endTime);
    const someday = quoted && !item.resolution && !date && !startTime && !item.allDay && repeatDays.length === 0 && SOMEDAY.test(quote) && !PLACED.test(quote);
    const until = item.repeatUntil && isDate(item.repeatUntil) && date && item.repeatUntil >= date ? item.repeatUntil : null;

    return {
      key: String(index),
      input: {
        title: item.title,
        kind: item.kind,
        date,
        startTime,
        endTime: endTime === startTime ? null : endTime,
        allDay: item.allDay,
        repeatDays,
        repeatUntil: until,
        sourceText: quoted ? item.sourceText : null,
        lifeItemId: null,
      },
      resolution: item.resolution,
      placed: !someday && (!item.resolution || date !== null || startTime !== null),
      someday,
      untilUnclear: Boolean(item.repeatUntil) && !until,
      assumed: [],
    };
  });
}

/** "Learn to bake bread someday", "I want to see Kyoto". */
const SOMEDAY = /\b(?:some ?day|one day(?! (?:next|this|in)\b)|eventually|at some point)\b|\bi(?:'d| would)? (?:(?:also|really|always|still) )*(?:want(?:ed)?|like|love|hope|wish) to\b/;

/** It has a time after all, or a place in the calendar was asked for. */
const PLACED = /\b(?:weekend|(?:this|next) (?:week|month)|morning|afternoon|evening|tonight|after (?:work|lunch|class|school|dinner)|schedule|calendar|put|add|block|(?:on|this|next) \w+day|\w+day or)\b/;

// What nobody said, but anybody would guess

const DAY = '(mon|tues|wednes|thurs|fri|satur|sun)day';
const dayFrom = (name: string, from: string) => firstDate({ date: from, repeatDays: [name.slice(0, 3) as (typeof WEEKDAYS)[number]] });

/** The day that the words point to: "this weekend", "Monday or Tuesday", "sometime next week". */
function nearDay(text: string, today: string): string | null {
  const monday = addDays(weekStart(today), /\bnext (?:week|weekend)\b/.test(text) ? 7 : 0);
  if (/\bweekend\b/.test(text)) return [addDays(monday, 5), addDays(monday, 6)].find((date) => date >= today) ?? null;
  const named = new RegExp(`\\b${DAY}s?\\b`).exec(text)?.[1];
  if (named) return dayFrom(named, /\bnext week\b/.test(text) ? monday : today);
  if (/\bnext week\b/.test(text)) return monday;
  // Later this week, but not in the next one.
  if (/\bthis week\b/.test(text)) return weekdayOf(today) === 'sun' ? today : addDays(today, 1);
  if (/\b(?:today|tonight|this (?:morning|afternoon|evening)|right now|asap)\b/.test(text)) return today;
  return /\btomorrow\b/.test(text) ? addDays(today, 1) : null;
}

const PARTS = { morning: [6, 12, 9], afternoon: [12, 17, 14], evening: [17, 22, 19], night: [18, 24, 20], tonight: [17, 24, 19] } as const;
/** When something with this name usually happens. */
const USUAL: [name: RegExp, time: string][] = [
  [/\bbreakfast\b/, '08:00'], [/\bbrunch\b/, '11:00'], [/\blunch\b/, '12:00'], [/\b(?:dinner|supper)\b/, '19:00'],
  [/\b(?:drinks|party|concert|movies?|cinema|theat(?:er|re))\b/, '20:00'], [/\bcoffee\b/, '10:00'],
];
const BESIDE: [words: RegExp, time: string][] = [
  [/\bafter (?:my )?lunch\b/, '13:00'], [/\bbefore (?:my )?lunch\b/, '11:00'], [/\blunch ?time\b|\b(?:at|over|during) lunch\b/, '12:00'], [/\bafter (?:my )?(?:work|class|school)\b/, '17:30'],
  [/\bbefore (?:my )?(?:work|class|school|breakfast)\b/, '07:00'], [/\bafter (?:my )?breakfast\b/, '09:00'], [/\bbefore (?:my )?(?:dinner|supper)\b/, '18:00'],
  [/\bafter (?:my )?(?:dinner|supper)\b/, '20:00'], [/\bfirst thing\b/, '08:00'], [/\bend of the day\b/, '17:00'],
];
const PART = /\b(morning|afternoon|evening|tonight|night)\b/;
const toClock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const upTo = (minutes: number, step: number) => Math.ceil(minutes / step) * step;

/** The time that the words, or else the name, point to. */
function nearTime(text: string, title: string, today: boolean, now: number): string | null {
  // "In 20 minutes", "in an hour"
  const soon = /\bin (?:about )?(an?|half an|a couple of|a few|\d+|\w+) (minute|min|hour)s?\b/.exec(text);
  if (soon) {
    const count = { a: 1, an: 1, 'half an': 0.5, 'a couple of': 2, 'a few': 3 }[soon[1]!] ?? (Number(soon[1]) || NAMES.indexOf(soon[1]!) + 1 || 1);
    return toClock(Math.min(upTo(now + count * (soon[2] === 'hour' ? 60 : 1), 5), 24 * 60 - 5));
  }
  if (/\bright now\b/.test(text)) return toClock(upTo(now, 5) % (24 * 60));
  if (/\b(?:asap|as soon as possible|in a (?:little )?(?:bit|while)|later (?:today|on))\b/.test(text) && now < 21 * 60) return toClock(upTo(now + 60, 30));
  // "At 7" is the next 7 today, and otherwise the one that fits the name.
  const both = hoursSaid(text);
  if (both) {
    const [am, pm] = both as [string, string];
    if (today && /\b(?:tonight|evening|afternoon)\b/.test(text)) return pm;
    if (today) return [am, pm].find((time) => minutesOf(time) > now) ?? pm;
    const hour = Number(am.slice(0, 2));
    return (hour >= 6 && hour <= 8 && /\b(?:run|jog|gym|workout|swim|yoga|doctor|dentist|haircut|school|class|breakfast|flight|train|vitamins?)\b/.test(title)) || (hour >= 9 && hour < 12) ? am : pm;
  }
  const beside = BESIDE.find(([words]) => words.test(text))?.[1];
  if (beside) return beside;
  const usual = USUAL.find(([name]) => name.test(title))?.[1] ?? null;
  const part = PART.exec(text.replace(/\bgood (?:morning|evening)\b/g, ''))?.[1] as keyof typeof PARTS | undefined;
  if (part && !title.includes(part)) {
    const [from, to, middle] = PARTS[part];
    const time = usual && minutesOf(usual) >= from * 60 && minutesOf(usual) < to * 60 ? usual : toClock(middle * 60);
    return today && minutesOf(time) <= now && now + 60 < to * 60 ? toClock(upTo(now + 30, 30)) : time;
  }
  return today && usual && minutesOf(usual) <= now ? null : usual;
}

/**
 * Fills in what was left open with what is most likely, so that nobody is asked. Each one is marked, and the page
 * shows it, ready to be changed. Only a plan without any hint of a day stays open. `now` is in minutes.
 */
export function assume(drafts: Draft[], today: string, now: number): Draft[] {
  const days = drafts.map(({ input }) => (input.repeatDays.length > 0 ? null : input.date));
  return drafts.map((draft, at) => {
    if (!draft.placed) return draft;
    const input = { ...draft.input };
    const assumed: Assumed[] = [];
    const text = plain(input.sourceText ?? '');
    const title = plain(input.title);
    if (!input.date) {
      const hint = nearDay(text, today);
      // Plans in one message are mostly about one day: the one before, or else the next.
      input.date = hint ?? days.slice(0, at).findLast(Boolean) ?? days.slice(at).find(Boolean) ?? null;
      const time = input.startTime ?? nearTime(text, title, true, now);
      if (!input.date && (input.startTime || hoursSaid(text) || PART.test(text) || BESIDE.some(([words]) => words.test(text)))) input.date = time && minutesOf(time) > now ? today : addDays(today, 1);
      if (input.date) assumed.push('date');
    }
    if (input.date && !input.startTime && !input.allDay) {
      const time = nearTime(text, title, input.date === today, now);
      if (time) input.startTime = time;
      else input.allDay = true;
      // "At 7" on a later day can be morning or evening. Today, it is the next one.
      const said = time && hoursSaid(text);
      if (!said || (minutesOf(said[0]!) >= 6 * 60 && !(input.date === today && minutesOf(said[0]!) <= now) && !PART.test(text))) assumed.push('startTime');
      input.endTime = time && !input.endTime ? endSaid(text, minutesOf(time)) : input.endTime;
    } else if (input.date === today && input.startTime && !input.endTime && input.repeatDays.length === 0 && !/\d ?[ap]\.?m\b|\b(?:morning|noon|afternoon|evening|night|midnight)\b|\b\d\d:\d\d\b|\b0\d/.test(text)) {
      // "Today at 9", said at noon, is tonight.
      const start = minutesOf(input.startTime);
      if (start <= now && start < 12 * 60 && start + 12 * 60 > now && hoursSaid(text)) {
        input.startTime = toClock(start + 12 * 60);
        assumed.push('startTime');
      }
    }
    if (draft.untilUnclear) assumed.push('repeatUntil');
    if (input.repeatDays.length === 0) days[at] = input.date;
    return { ...draft, input, assumed, untilUnclear: false };
  });
}

const HOUR = String.raw`(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?::(\d\d)| (\d\d)\b|( thirty)| ?o'?clock)?(?![\w:]| ?(?:minutes?|hours?|[ap]\.?m\b))`;
/** Both sides of noon for an hour like "at 7". After "no, 8" only the 8 counts. */
function hoursSaid(text: string): string[] | null {
  const now = new RegExp(String.raw`.*\b(?:no|wait|sorry|actually|i mean|make it|scratch that),? (?:at )?(?=${HOUR})`).exec(text);
  const said = new RegExp(String.raw`\b(?:at|around|about|from|by) (?:about |around |maybe |like )?${HOUR}`).exec(now ? `at ${text.slice(now[0].length)}` : text);
  return said && bothHalves(said);
}
function bothHalves([, name, minutes, more, thirty]: RegExpExecArray): string[] | null {
  const hour = /\d/.test(name!) ? Number(name) : NAMES.indexOf(name!) + 1;
  const minute = minutes ?? more ?? (thirty ? '30' : '00');
  return hour >= 1 && hour <= 12 && Number(minute) < 60 ? [hour % 12, (hour % 12) + 12].map((one) => `${String(one).padStart(2, '0')}:${minute}`) : null;
}
/** The end of "from 7 to 8" or "for half an hour". */
function endSaid(text: string, start: number): string | null {
  const said = new RegExp(String.raw`\b(?:to|until|till) ${HOUR}`).exec(text);
  const to = said && bothHalves(said)?.map(minutesOf).find((time) => time > start);
  const length = lengthSaid(text);
  return to ? toClock(to) : length ? toClock(start + length) : null;
}
function lengthSaid(text: string): number | null {
  if (/\bhalf (?:an )?hour\b/.test(text)) return 30;
  const said = /\b(an?|\d{1,3}|one|two|three|four|five|six|fifteen|twenty|thirty|ninety)[ -](hour|minute|min)s?( and a half)?\b/.exec(text.replace(/\bin (?:about )?\S+ (?:hour|minute|min)s?\b/g, ''));
  if (!said) return null;
  const count = { a: 1, an: 1, fifteen: 15, twenty: 20, thirty: 30, ninety: 90 }[said[1]!] ?? (Number(said[1]) || NAMES.indexOf(said[1]!) + 1);
  return (count + (said[3] ? 0.5 : 0)) * (said[2] === 'hour' ? 60 : 1);
}
const NAMES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** Other likely times, for one tap: both sides of noon for "at 7", and a few hours for "Friday morning". */
export function timeIdeas({ sourceText }: Draft['input']): string[] {
  const text = plain(sourceText ?? '');
  const part = /\b(?:to)?(morning|afternoon|evening|night)\b/.exec(text)?.[1] as keyof typeof PARTS | undefined;
  return hoursSaid(text) ?? (part ? [-1, 0, 1].map((step) => toClock((PARTS[part][2] + step) * 60)) : []);
}

/** What the user still has to fill in before this can be saved. */
export function openQuestions({ input, placed, untilUnclear }: Draft): ('date' | 'startTime' | 'repeatUntil')[] {
  if (!placed) return [];
  return [
    ...(input.date ? [] : ['date' as const]),
    ...(input.allDay || input.startTime ? [] : ['startTime' as const]),
    ...(untilUnclear && input.repeatDays.length > 0 && !input.repeatUntil ? ['repeatUntil' as const] : []),
  ];
}

const plain = (text: string) => text.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();

export interface MarkedText {
  text: string;
  kind: Kind | null;
}

/** Splits the message so that the words behind each plan can be colored. */
export function markWords(message: string, plans: { sourceText: string | null; kind: Kind }[]): MarkedText[] {
  const found = plans
    .map(({ sourceText, kind }) => ({ ...findQuote(message, sourceText ?? ''), kind }))
    .filter(({ start }) => start >= 0)
    .sort((a, b) => a.start - b.start);
  const parts: MarkedText[] = [];
  let at = 0;
  for (const { start, end, kind } of found) {
    if (start < at) continue;
    if (start > at) parts.push({ text: message.slice(at, start), kind: null });
    parts.push({ text: message.slice(start, end), kind });
    at = end;
  }
  if (at < message.length) parts.push({ text: message.slice(at), kind: null });
  return parts;
}

/** Where the quote stands in the message, also when an "um" was taken out of it. */
function findQuote(message: string, quote: string): { start: number; end: number } {
  const start = quote ? message.toLowerCase().indexOf(quote.toLowerCase()) : -1;
  if (start >= 0) return { start, end: start + quote.length };
  const wordsOf = (text: string) => [...text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)];
  const [all, wanted] = [wordsOf(message), wordsOf(quote).map(([word]) => word)];
  for (let first = 0; first < all.length; first++) {
    if (all[first]![0] !== wanted[0]) continue;
    let [at, last] = [0, first];
    // A few other words may stand between two.
    for (let i = first; i < all.length && at < wanted.length && i - last <= 8; i++) if (all[i]![0] === wanted[at]) [at, last] = [at + 1, i];
    if (at > 0 && at === wanted.length) return { start: all[first]!.index, end: all[last]!.index + all[last]![0].length };
  }
  return { start: -1, end: -1 };
}
