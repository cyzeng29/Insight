import { WEEKDAYS, type PlanItem } from '../../../shared/contracts.ts';
import { digits, tidy } from '../../../shared/spoken.ts';
import { addDays, isDate } from './dates.ts';
import { firstDate, isTime } from './events.ts';
import { minutesOf, timeOf, weekdayOf, weekStart, type EventInput, type Kind } from './schedule.ts';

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
  /** Said next to the plan before it: "after that", "then", "an hour before". */
  beside?: Beside;
}
interface Beside {
  way: 'after' | 'before';
  /** Minutes between the two, if they were said. */
  gap?: number;
  /** False for "then" and the like, where the usual time of the plan can be the better guess. */
  sure: boolean;
  /** "... so I need to leave by 4:30" is before it. */
  so?: boolean;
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
    const beside = quoted && index > 0 ? besideOf(quote, heard.find((text) => text.includes(quote))!) : {};
    const someday = quoted && !beside.beside?.sure && !item.resolution && !date && !startTime && !item.allDay && repeatDays.length === 0 && SOMEDAY.test(quote) && !PLACED.test(quote);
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
      ...beside,
    };
  });
}

/** How a plan is tied to the one before it, from its own words and the ones that lead up to it. */
function besideOf(quote: string, message: string): Pick<Draft, 'beside'> {
  const text = digits(quote).text;
  const lead = message.slice(Math.max(0, message.indexOf(quote) - 24), message.indexOf(quote));
  const gap = /\b(half an|an?|\d+) (hour|minute|min)s? (before|earlier|after|later)\b/.exec(text);
  const forGap = gap && new RegExp(String.raw`\bfor (?:about |around |like )?${gap[0]}`).test(text);
  if (gap && !forGap) return { beside: { way: /before|earlier/.test(gap[3]!) ? 'before' : 'after', gap: (gap[1] === 'half an' ? 0.5 : Number(gap[1]) || 1) * (gap[2] === 'hour' ? 60 : 1), sure: true } };
  const sure = /\b(after|before) (?:that|this|it|which)\b|\b(after)wards?\b|\b(before)hand\b|\b(after|before)(?= *(?:$|[,.;!?]|with\b|and\b))/.exec(`${text}`) ?? /\b(after) that,? *(?:and |i |we |then )*$|\b(after)wards,? *$/.exec(lead);
  if (sure) return { beside: { way: sure.slice(1).includes('before') ? 'before' : 'after', sure: true } };
  if (/\bso *$/.test(lead)) return { beside: { way: 'before', sure: false, so: true } };
  // "Then dinner", "drop her at school", "and run for 30 minutes"
  if (/\bthen,? *$/.test(lead) || /^then\b/.test(text) || /\b(?:her|him|them)\b/.test(text)) return { beside: { way: 'after', sure: false } };
  return {};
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
  if (/\b(?:today|tonight|this (?:morning|afternoon|evening)|right now|asap|(?:until|till) midnight)\b/.test(text)) return today;
  return /\btomorrow\b/.test(text) ? addDays(today, 1) : null;
}

const PARTS = { morning: [6, 12, 9], afternoon: [12, 17, 14], evening: [17, 22, 19], night: [18, 24, 20], tonight: [17, 24, 19] } as const;
/** When something with this name usually happens. */
const USUAL: [name: RegExp, time: string][] = [
  [/\bbreakfast\b/, '08:00'], [/\bbrunch\b/, '11:00'], [/\blunch\b/, '12:00'], [/\b(?:dinner|supper)\b/, '19:00'],
  [/\b(?:drinks|party|concert|movies?|cinema|theat(?:er|re))\b/, '20:00'], [/\bcoffee\b/, '10:00'], [/\bsleep in\b/, '09:00'], [/\b(?:wake|get) up\b/, '07:00'],
];
const BESIDE: [words: RegExp, time: string][] = [
  [/\bafter (?:my )?lunch\b/, '13:00'], [/\bbefore (?:my )?lunch\b/, '11:00'], [/\blunch ?time\b|\b(?:at|over|during) lunch\b/, '12:00'], [/\bafter (?:my )?(?:work|class|school)\b/, '17:30'],
  [/\bbefore (?:my )?(?:work|class|school|breakfast)\b/, '07:00'], [/\bafter (?:my )?breakfast\b/, '09:00'], [/\bbefore (?:my )?(?:dinner|supper)\b/, '18:00'],
  [/\bafter (?:my )?(?:dinner|supper)\b/, '20:00'], [/\bbefore (?:my )?bed(?:time)?\b/, '21:30'], [/\bway (?:home|back)\b|\bafter (?:my |the )?(?:practi[cs]e|training|gym|meeting)\b/, '17:30'],
  [/\bafter (?:my )?brunch\b/, '13:00'], [/\bafter church\b/, '12:00'], [/\bsunrise\b/, '06:30'], [/\b(?:sunset|before dark)\b/, '18:30'], [/\bfirst thing\b/, '08:00'], [/\bend of (?:the )?day\b/, '17:00'],
];
const PART = /\b(morning|afternoon|evening|tonight|night)s?\b/;
const upTo = (minutes: number, step: number) => Math.ceil(minutes / step) * step;

/** The time that the words, or else the name, point to, in minutes. Past 24:00, it is after midnight. */
function nearTime(text: string, title: string, today: boolean, now: number): number | null {
  // "In 20 minutes", "in an hour"
  const soon = /\bin (?:about )?(an?|half an|a couple of|a few|\d+|\w+) (minute|min|hour)s?\b/.exec(text);
  if (soon) {
    const count = { a: 1, an: 1, 'half an': 0.5, 'a couple of': 2, 'a few': 3 }[soon[1]!] ?? (Number(soon[1]) || 1);
    return upTo(now + count * (soon[2] === 'hour' ? 60 : 1), 5);
  }
  if (/\bright now\b/.test(text)) return upTo(now, 5);
  if (/\b(?:asap|as soon as possible|in a (?:little )?(?:bit|while)|later (?:today|on))\b/.test(text) && now < 21 * 60) return upTo(now + 60, 30);
  // "At 7" is the next 7 today, and otherwise the one that fits the name.
  const both = hoursSaid(text);
  if (both) {
    const [am, pm] = both.map(minutesOf) as [number, number];
    if (today && /\b(?:tonight|evening|afternoon)\b/.test(text)) return pm;
    if (today) return [am, pm].find((time) => time > now) ?? pm;
    const hour = Math.floor(am / 60);
    return (hour >= 6 && hour <= 8 && /\b(?:run|running|jog|gym|workout|work|swim|yoga|pilates|spin|surf(?:ing)?|doctor|dentist|haircut|school|class|breakfast|flight|train|bus|vitamins?|wake up|get up|standup)\b/.test(title)) || (hour >= 9 && hour < 12) || (hour >= 7 && /\bbetween\b/.test(text)) ? am : pm;
  }
  const beside = BESIDE.find(([words]) => words.test(text))?.[1];
  if (beside) return minutesOf(beside);
  const usually = USUAL.find(([name]) => name.test(title))?.[1];
  const usual = usually ? minutesOf(usually) : null;
  const part = PART.exec(text.replace(/\bgood (?:morning|evening)\b/g, ''))?.[1] as keyof typeof PARTS | undefined;
  if (part && !title.includes(part)) {
    const [from, to, middle] = PARTS[part];
    const time = usual && usual >= from * 60 && usual < to * 60 ? usual : middle * 60;
    if (!today || time > now) return time;
    // Late in the evening there is no such time left.
    return now + 60 < to * 60 ? upTo(now + 30, 30) : null;
  }
  return today && usual && usual <= now ? null : usual;
}

/**
 * Fills in what was left open with what is most likely, so that nobody is asked. Each one is marked, and the page
 * shows it, ready to be changed. Only a plan without any hint of a day stays open. `now` is in minutes.
 */
export function assume(drafts: Draft[], today: string, now: number): Draft[] {
  const days = drafts.map(({ input }) => (input.repeatDays.length > 0 ? null : input.date));
  const done: Draft[] = [];
  for (const [at, draft] of drafts.entries()) {
    if (!draft.placed) {
      done.push(draft);
      continue;
    }
    const input = { ...draft.input };
    const assumed: Assumed[] = [];
    const text = said(input.sourceText ?? '');
    const title = plain(input.title);
    const before = done.findLast(({ placed, input: { date, startTime } }) => placed && date && startTime);
    // "Wake up at 5 and go surfing"
    const awake: Other | null = before && done.at(-1) === before && /^(?:wake|get) up$/.test(plain(before.input.title)) ? { way: 'after', sure: false, input: before.input } : null;
    const other: Other | null = namedIn(text, drafts, at) ?? (draft.beside && !draft.beside.so && before ? { ...draft.beside, input: before.input } : awake);
    if (!input.date) {
      const hint = nearDay(text, today);
      // Plans in one message are mostly about one day: the one before, or else the next.
      input.date = hint ?? (other?.sure ? other.input.date : null) ?? days.slice(0, at).findLast(Boolean) ?? days.slice(at).find(Boolean) ?? null;
      const time = input.startTime ? minutesOf(input.startTime) : nearTime(text, title, true, now);
      if (!input.date && (input.startTime || input.endTime || hoursSaid(text) || untilSaid(text) || PART.test(text) || BESIDE.some(([words]) => words.test(text)))) input.date = time !== null && time <= now ? addDays(today, 1) : today;
      // "After that" says the day as well.
      if (input.date && (hint || !other?.sure)) assumed.push('date');
    }
    const place = !input.startTime && !input.allDay && other && other.input.date === input.date ? placeBeside(other, text, title, input.endTime) : null;
    if (place) {
      Object.assign(input, place);
      // "Two hours before" is no guess.
      if (!other!.gap) assumed.push('startTime');
    } else if (input.date && !input.startTime && !input.allDay) {
      const isToday = input.date === today && input.repeatDays.length === 0;
      const length = minutesSaid(text);
      const until = untilSaid(text);
      const time =
        nearTime(text, title, isToday, now) ??
        // "Library until 6" and "an hour tomorrow" need a place too.
        (until !== null ? Math.max(until - 120, isToday && now < until ? Math.min(upTo(now, 15), until - 15) : 0) : null) ??
        (length ? followed(before, input.date) ?? (!isToday ? 10 * 60 : now + 60 < 22 * 60 ? upTo(now + 60, 30) : null) : null);
      if (time !== null) input.startTime = timeOf(time);
      else input.allDay = true;
      // "In an hour", late in the evening
      if (time !== null && time >= 24 * 60) input.date = addDays(input.date, 1);
      // "At 7" on a later day can be morning or evening. Today, it is the next one.
      const hours = time !== null && hoursSaid(text);
      if (!hours || (minutesOf(hours[0]!) >= 6 * 60 && !(input.date === today && minutesOf(hours[0]!) <= now) && !PART.test(text))) assumed.push('startTime');
      input.endTime = time !== null && !input.endTime ? endSaid(text, time % (24 * 60)) : input.endTime;
    } else if (input.date === today && input.startTime && !input.endTime && input.repeatDays.length === 0 && !/\d ?[ap]\.?m\b|\b(?:morning|noon|afternoon|evening|night|midnight)\b|\b\d\d:\d\d\b|\b0\d/.test(text)) {
      // "Today at 9", said at noon, is tonight.
      const start = minutesOf(input.startTime);
      if (start <= now && start < 12 * 60 && start + 12 * 60 > now && hoursSaid(text)) {
        input.startTime = timeOf(start + 12 * 60);
        assumed.push('startTime');
      }
    }
    // "The flight is at 6:45 am, so I need to leave by 4:30"
    if (draft.beside?.so && /\b(?:by \d|leave|wake|get up|be (?:at|there))/.test(text) && before && input.startTime && before.input.date === input.date && hoursSaid(text) && input.startTime > before.input.startTime! && minutesOf(input.startTime) - 12 * 60 >= 0 && !PART.test(text) && !/\d ?[ap]\.?m\b/.test(text)) {
      const early = timeOf(minutesOf(input.startTime) - 12 * 60);
      if (early < before.input.startTime!) input.startTime = early;
    }
    const over = input.startTime && input.endTime && input.endTime > input.startTime ? input.endTime : input.startTime;
    if (input.date === today && input.startTime && over && minutesOf(over) < now && input.repeatDays.length === 0) {
      // "Tonight at 1" and "at midnight" are in the night that comes. "Friday at 5", said on a Friday at 6, is the next one.
      if (minutesOf(input.startTime) < 5 * 60) input.date = addDays(today, 1);
      else if (new RegExp(`\\b${weekdayOf(today)}[a-z]*day\\b`).test(text) && !/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/.test(text)) {
        input.date = addDays(today, 7);
        if (!assumed.includes('date')) assumed.push('date');
      }
    }
    if (draft.untilUnclear) assumed.push('repeatUntil');
    if (input.repeatDays.length === 0) days[at] = input.date;
    done.push({ ...draft, input, assumed, untilUnclear: false });
  }
  return inOrder(done, today, now);
}

/** "Pilates at 9, then nails at 11" is all in the morning, and tomorrow if that is over. */
function inOrder(drafts: Draft[], today: string, now: number): Draft[] {
  const all = drafts.map((one) => ({ ...one, input: { ...one.input }, assumed: [...one.assumed] }));
  for (let at = all.length - 2; at >= 0; at--) {
    const [one, two] = [all[at]!, all[at + 1]!];
    const [start, then] = [one.input.startTime, two.input.startTime];
    // "Read a chapter, then lights out at 11"
    const free = then && !start && one.input.allDay && one.assumed.includes('startTime') && two.beside?.way === 'after' && one.input.date === two.input.date;
    if (free) {
      const from = minutesOf(then) - (minutesSaid(said(one.input.sourceText ?? '')) ?? LONG);
      if (from >= (one.input.date === today ? now : 5 * 60)) Object.assign(one.input, { startTime: timeOf(from), allDay: false });
    }
    if (two.beside?.way !== 'after' || !start || !then || one.input.date !== two.input.date || start <= then) continue;
    const early = timeOf(minutesOf(start) - 12 * 60);
    const text = said(one.input.sourceText ?? '');
    if (minutesOf(start) < 12 * 60 || early >= then || !hoursSaid(text) || PART.test(text) || /\d ?[ap]\.?m\b|\bnoon\b/.test(text)) continue;
    if (one.input.date === today && minutesOf(early) <= now) {
      const group = all.filter(({ input }) => input.date === today);
      if (!group.every(({ assumed, input }) => assumed.includes('date') && !input.repeatDays.length)) continue;
      for (const { input } of group) input.date = addDays(today, 1);
    }
    one.input.startTime = early;
  }
  return all;
}

type Other = Beside & { input: Draft['input'] };
/** "Gym before class", when the class is in the message too. */
function namedIn(text: string, drafts: Draft[], at: number): Other | null {
  for (const [, way, name] of text.matchAll(/\b(after|before) (?:my |the )?([a-z]{3,})/g)) {
    const input = drafts.find((one, i) => i !== at && one.input.date && one.input.startTime && plain(one.input.title).split(' ').includes(name!))?.input;
    if (input) return { way: way as Other['way'], sure: true, input };
  }
  return null;
}

const LONG = 60;
/** The end of the plan before, or an hour after its start. */
const followed = (before: Draft | undefined, date: string): number | null =>
  before && before.input.date === date ? minutesOf(before.input.endTime && before.input.endTime > before.input.startTime! ? before.input.endTime : before.input.startTime!) + (before.input.endTime ? 0 : LONG) : null;

function placeBeside({ way, gap, sure, input }: Other, text: string, title: string, until: string | null): Pick<Draft['input'], 'startTime' | 'endTime'> | null {
  // "Then lunch" is at noon, if that is later. What says its own time keeps it.
  if (!sure && (hoursSaid(text) || PART.test(text) || BESIDE.some(([words]) => words.test(text)))) return null;
  const length = minutesSaid(text.replace(/\b(?:half an|an?|\d+) (?:hour|minute|min)s? (?:before|earlier|after|later)\b/g, (all, at: number) => (/\bfor (?:about |around |like )?$/.test(text.slice(0, at)) ? all : '')));
  const from = minutesOf(input.startTime!);
  if (way === 'before') {
    const start = from - (gap ?? length ?? LONG);
    return start < 0 ? null : { startTime: timeOf(start), endTime: length ? timeOf(start + length) : null };
  }
  const to = input.endTime ? minutesOf(input.endTime) : from + LONG;
  if (to < from) return null;
  const usual = USUAL.find(([name]) => name.test(title))?.[1];
  const start = !sure && usual && minutesOf(usual) >= to ? minutesOf(usual) : to + (gap ?? 0);
  return start >= 24 * 60 ? null : { startTime: timeOf(start), endTime: until ?? endSaid(text, start) };
}

const HOUR = String.raw`(\d{1,2})(?::(\d\d))?(?: ?-?ish| ?o'?clock)?(?![\w:]| ?(?:minutes?|mins?|hours?|[ap]\.?m\b))`;
/** What has a number and no time: "chapters 3 to 5", "room 204". */
export const COUNTED = /\b(?:chapters?|pages?|units?|levels?|acts?|episodes?|sections?|parts?|rooms?|rows?|questions?|problems?|exercises?|courts?|gates?|platforms?|numbers?|lessons?|verses?|steps?|grades?|bus|line|route|exit|channel|size) *$/;
const NUMBERED = new RegExp(`${COUNTED.source.replace(' *$', '')} \\d+(?: ?(?:-|to|and) ?\\d+)?`, 'g');
/** Both sides of noon for an hour like "at 7". After "no, 8" only the 8 counts. */
function hoursSaid(text: string): string[] | null {
  const now = new RegExp(String.raw`.*\b(?:no|wait|sorry|actually|i mean|make it|scratch that|let's (?:do|say|make it)|(?:moved|changed|pushed|switched) to),? (?:at )?(?=${HOUR})`).exec(text);
  const words = (now ? `at ${text.slice(now[0].length)}` : text).replace(UNTIL, '');
  const found = new RegExp(String.raw`\b(?:at|around|about|from|between|by|before|starting) (?:about |around |maybe |like )?${HOUR}`).exec(words) ?? new RegExp(String.raw`(?<![\w:/]|\b(?:until|till|to) (?:about |around |like )?)${HOUR}(?=(?: ?(?:-|to) ?\d{1,2}(?::\d\d)?(?! (?!this|class|gym)\w+s\b)(?!\d))|,? (?:tonight|this (?:evening|afternoon)|in the evening)|$)`).exec(words.replace(NUMBERED, '')) ?? new RegExp(`^${HOUR}(?! \\w+s\\b)`).exec(words) ?? /\b(\d{1,2}):(\d\d)\b/.exec(words);
  return found && bothHalves(found);
}
function bothHalves([, name, minutes = '00']: RegExpExecArray): string[] | null {
  const hour = Number(name);
  return hour >= 1 && hour <= 12 && Number(minutes) < 60 ? [hour % 12, (hour % 12) + 12].map((one) => `${String(one).padStart(2, '0')}:${minutes}`) : null;
}
const UNTIL = /\b(?:until|till) (?:about |around |like )?\d{1,2}(?::\d\d)?/g;
/** "Until 6", without a start. */
function untilSaid(text: string): number | null {
  const found = new RegExp(String.raw`\b(?:until|till) (?:about |around |like )?(?:(noon|midnight)|(\d{1,2})(?::(\d\d))? ?([ap])?\.?m?\b)`).exec(text);
  if (!found) return null;
  if (found[1]) return found[1] === 'noon' ? 12 * 60 : 24 * 60;
  const hour = Number(found[2]);
  if (hour < 1 || hour > 24) return null;
  const late = found[4] ? found[4] === 'p' : hour < 9;
  return ((hour === 12 ? 12 : hour) + (late && hour < 12 ? 12 : 0)) * 60 + Number(found[3] ?? 0);
}
/** The end of "from 7 to 8" or "for half an hour". */
function endSaid(text: string, start: number): string | null {
  const end = new RegExp(String.raw`(?:\b(?:to|until|till)|-|\bbetween \S+ and) ?(?:about |around |like )?${HOUR}`).exec(text);
  const to = (end && bothHalves(end))?.map(minutesOf).find((time) => time > start);
  const length = minutesSaid(text);
  const until = untilSaid(text);
  if (until !== null && until > start) return timeOf(until);
  return to ? timeOf(to) : length ? timeOf(start + length) : null;
}
/** How many minutes it takes, if somebody said so. */
export const lengthSaid = ({ sourceText }: Draft['input']): number | null => minutesSaid(said(sourceText ?? ''));
function minutesSaid(words: string): number | null {
  // "In half an hour" is when it starts, not how long it takes.
  const text = words.replace(/\bin (?:about )?(?:half an|a couple of|a few|\S+) (?:hour|minute|min)s?\b/g, '');
  if (/\bhalf (?:an )?hour\b/.test(text)) return 30;
  const found = /\b(an?|\d{1,3})[ -](hour|minute|min)s?( and a half)?\b/.exec(text);
  if (!found) return null;
  return ((Number(found[1]) || 1) + (found[3] ? 0.5 : 0)) * (found[2] === 'hour' ? 60 : 1);
}

/** Other likely times, for one tap: both sides of noon for "at 7", and a few hours for "Friday morning". */
export function timeIdeas({ sourceText }: Draft['input']): string[] {
  const text = said(sourceText ?? '');
  const part = /\b(?:to)?(morning|afternoon|evening|night)\b/.exec(text)?.[1] as keyof typeof PARTS | undefined;
  return hoursSaid(text) ?? (part ? [-1, 0, 1].map((step) => timeOf((PARTS[part][2] + step) * 60)) : []);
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

/** The same, with numbers as digits, for reading times and lengths. */
const said = (text: string) => digits(plain(tidy(text))).text;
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
