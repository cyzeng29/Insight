import { Calendar } from '@capacitor/calendar';
import { Capacitor } from '@capacitor/core';
import type { PhoneEvent } from '../core/phoneCalendar.ts';

export interface PhoneCalendar {
  id: string;
  name: string;
}

/** Reading the iPhone's calendar. This app never writes to it. */
export interface CalendarReader {
  allowed(): Promise<boolean>;
  /** Shows the iOS question if it has not been answered yet. */
  ask(): Promise<boolean>;
  calendars(): Promise<PhoneCalendar[]>;
  events(from: number, to: number): Promise<(PhoneEvent & { calendarId?: string })[]>;
}

const native: CalendarReader = {
  allowed: async () => (await Calendar.checkPermissions()).readCalendar === 'granted',
  ask: async () => (await Calendar.requestPermissions({ permissions: ['readCalendar'] })).readCalendar === 'granted',
  calendars: async () => (await Calendar.listCalendars()).calendars.map(({ id, name }) => ({ id, name })),
  events: async (startDate, endDate) => (await Calendar.findEvents({ startDate, endDate })).events,
};

/** For development and tests in a browser: a pretend calendar kept in web storage. */
interface Pretend {
  allowed: boolean;
  answer: boolean;
  calendars: PhoneCalendar[];
  events: (PhoneEvent & { calendarId: string })[];
}
const pretend = (): Pretend =>
  JSON.parse(localStorage.getItem('dev_calendar') ?? '{"allowed":false,"answer":false,"calendars":[],"events":[]}') as Pretend;
const browser: CalendarReader = {
  allowed: async () => pretend().allowed,
  async ask() {
    const { answer, ...rest } = pretend();
    localStorage.setItem('dev_calendar', JSON.stringify({ ...rest, answer, allowed: answer }));
    return answer;
  },
  calendars: async () => pretend().calendars,
  events: async (from, to) => pretend().events.filter((event) => event.startDate < to && event.endDate > from),
};

export const phoneCalendar: CalendarReader = Capacitor.isNativePlatform() ? native : browser;
