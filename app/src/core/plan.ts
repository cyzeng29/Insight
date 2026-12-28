import type { PlanItem } from '../../../shared/contracts.ts';
import { addDays, isDate } from './dates.ts';
import { firstDate, isTime } from './events.ts';
import { weekdayOf, weekStart, type EventInput, type Kind } from './schedule.ts';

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
}

/**
 * Turns the AI's items into drafts. Anything that does not add up is emptied, so the
 * user is asked about it. It is never quietly corrected.
 */
export function checkPlan(items: PlanItem[], message: string, today: string): Draft[] {
  return items.map((item, index) => {
    const quoted = plain(item.sourceText) !== '' && plain(message).includes(plain(item.sourceText));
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
    const someday = quoted && !item.resolution && !date && !startTime && !item.allDay && repeatDays.length === 0 && SOMEDAY.test(plain(item.sourceText));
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
    };
  });
}

/** "Learn to bake bread someday", "I want to see Kyoto". */
const SOMEDAY = /\b(?:some ?day|one day(?! (?:next|this|in)\b)|eventually|at some point)\b|\bi(?:'d| would)? (?:(?:also|really|always|still) )*(?:want(?:ed)?|like|love|hope|wish) to\b/;

/** Likely days for a plan that has none, for an answer with one tap. */
export function dayIdeas({ sourceText }: Draft['input'], today: string): string[] {
  if (!/\bweekend\b/i.test(sourceText ?? '')) return [today, addDays(today, 1)];
  const monday = addDays(weekStart(today), /\bnext weekend\b/i.test(sourceText!) ? 7 : 0);
  return [addDays(monday, 5), addDays(monday, 6)].filter((date) => date >= today);
}

const HOURS = { morning: [8, 9, 10], afternoon: [13, 14, 15], evening: [18, 19, 20], night: [19, 20, 21] };
/** Likely times: both sides of noon for "at 7", and a few hours for "Friday morning". */
export function timeIdeas({ sourceText }: Draft['input']): string[] {
  const text = plain(sourceText ?? '');
  const said = /\b(?:at|around|about|from|by) (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?::(\d\d)|( thirty))?(?![\w:])/.exec(text);
  if (said) {
    const hour = /\d/.test(said[1]!) ? Number(said[1]) : NAMES.indexOf(said[1]!) + 1;
    const minute = said[2] ?? (said[3] ? '30' : '00');
    if (hour >= 1 && hour <= 12 && Number(minute) < 60) return [hour % 12, (hour % 12) + 12].map((one) => `${String(one).padStart(2, '0')}:${minute}`);
  }
  const part = /\b(?:to)?(morning|afternoon|evening|night)\b/.exec(text)?.[1] as keyof typeof HOURS | undefined;
  return part ? HOURS[part].map((hour) => `${String(hour).padStart(2, '0')}:00`) : [];
}
const NAMES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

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
    .map(({ sourceText, kind }) => {
      const start = sourceText ? message.toLowerCase().indexOf(sourceText.toLowerCase()) : -1;
      return { start, end: start + (sourceText?.length ?? 0), kind };
    })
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
