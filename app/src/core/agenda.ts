import type { CalendarReader } from '../platform/calendar.ts';
import { addDays } from './dates.ts';
import type { Events } from './events.ts';
import { momentsOf, phoneOccurrences } from './phoneCalendar.ts';
import type { Occurrence } from './schedule.ts';
import type { Settings } from './settings.ts';

/** Everything planned: Insight+ events, and the iPhone's if the user turned that on. */
export class Agenda {
  private readonly events: Events;
  private readonly calendar: CalendarReader;
  private readonly settings: Settings;

  constructor(events: Events, calendar: CalendarReader, settings: Settings) {
    this.events = events;
    this.calendar = calendar;
    this.settings = settings;
  }

  async between(from: string, to: string): Promise<Occurrence[]> {
    return [...(await this.events.between(from, to)), ...(await this.phone(addDays(from, -1), to))];
  }

  private async phone(from: string, to: string): Promise<Occurrence[]> {
    const chosen = await this.settings.get('phoneCalendars');
    // Access can be taken away in iOS Settings at any time. The rest of the app goes on without it.
    if (!chosen || !(await this.calendar.allowed().catch(() => false))) return [];
    const { startDate, endDate } = momentsOf(from, to);
    const events = await this.calendar.events(startDate, endDate).catch(() => []);
    return phoneOccurrences(events.filter((event) => event.calendarId && chosen.includes(event.calendarId)));
  }
}
