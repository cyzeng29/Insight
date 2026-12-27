import { addDays, localDate, toDate } from './dates.ts';
import { DAY, type Occurrence } from './schedule.ts';

/** An event as the iPhone's calendar gives it. It is shown, but never saved or sent anywhere. */
export interface PhoneEvent {
  id: string;
  title?: string;
  startDate: number;
  endDate: number;
  isAllDay?: boolean;
}

/** Splits each event into the days it touches, in local time. */
export function phoneOccurrences(events: PhoneEvent[]): Occurrence[] {
  return events.flatMap((event) => {
    const start = new Date(event.startDate);
    const end = new Date(event.endDate);
    const first = localDate(start);
    // An event that ends exactly at midnight does not touch the new day.
    const last = localDate(new Date(Math.max(event.startDate, event.endDate - 1)));
    const days: Occurrence[] = [];
    for (let date = first; date <= last; date = addDays(date, 1)) {
      days.push({
        eventId: `phone:${event.id}`,
        title: event.title || 'Busy',
        kind: 'phone',
        date,
        allDay: event.isAllDay ?? false,
        start: date === first && !event.isAllDay ? minutesIn(start) : 0,
        end: date === last && localDate(end) === last && !event.isAllDay ? minutesIn(end) : DAY,
        ...(date === first && last === addDays(first, 1) && !event.isAllDay && { realEnd: DAY + minutesIn(end) }),
        openEnded: false,
        repeats: false,
      });
    }
    return days;
  });
}

const minutesIn = (at: Date) => at.getHours() * 60 + at.getMinutes();

/** The first and last moment of a range of dates. */
export const momentsOf = (from: string, to: string) => ({
  startDate: toDate(from).setHours(0, 0, 0, 0),
  endDate: toDate(addDays(to, 1)).setHours(0, 0, 0, 0),
});
