import type { PlanItem } from '../../../shared/contracts.ts';
import { isDate } from './dates.ts';
import { firstDate, isTime } from './events.ts';
import { weekdayOf, type EventInput } from './schedule.ts';

/** An event the AI understood, which may still have open questions. */
export interface Draft {
  key: string;
  input: Omit<EventInput, 'date'> & { date: string | null };
  /** A goal to add to Life as well. */
  resolution: PlanItem['resolution'];
  /** False for a goal that has no day yet, which goes to Life only. */
  placed: boolean;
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
    const until = item.repeatUntil;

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
        repeatUntil: until && isDate(until) && date && until >= date ? until : null,
        sourceText: quoted ? item.sourceText : null,
        lifeItemId: null,
      },
      resolution: item.resolution,
      placed: !item.resolution || date !== null || startTime !== null,
    };
  });
}

/** What the user still has to fill in before this can be saved. */
export function openQuestions({ input, placed }: Draft): ('date' | 'startTime')[] {
  if (!placed) return [];
  return [
    ...(input.date ? [] : ['date' as const]),
    ...(input.allDay || input.startTime ? [] : ['startTime' as const]),
  ];
}

const plain = (text: string) => text.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();
