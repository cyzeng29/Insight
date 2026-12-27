import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Agenda } from './core/agenda.ts';
import type { Clock } from './core/dates.ts';
import { Events } from './core/events.ts';
import { Journal } from './core/journal.ts';
import { Life, type LifeItem } from './core/life.ts';
import { moveOldData } from './core/oldData.ts';
import { Questions } from './core/questions.ts';
import { Settings, type SettingValues, type Theme } from './core/settings.ts';
import { Widget } from './core/widget.ts';
import { createApi, type InsightApi } from './platform/api.ts';
import { phoneCalendar, type CalendarReader } from './platform/calendar.ts';
import type { Db } from './platform/db.ts';
import { openDb, setWidget, tokens } from './platform/device.ts';
import { migrate } from './platform/schema.ts';

/** Everything the screens can use. */
export interface App {
  db: Db;
  api: InsightApi;
  clock: Clock;
  journal: Journal;
  questions: Questions;
  settings: Settings;
  events: Events;
  agenda: Agenda;
  life: Life;
  calendar: CalendarReader;
  widget: Widget;
}

export async function startApp(): Promise<App> {
  const db = await openDb();
  await migrate(db);
  await moveOldData(db, localStorage);
  const clock = () => new Date();
  const api = createApi({ baseUrl: import.meta.env.VITE_SERVER_URL, tokens });
  const journal = new Journal(db, clock);
  const settings = new Settings(db);
  const widget = new Widget(db, settings, clock, setWidget);
  // @ts-ignore TODO(merge): remove this line once Questions takes `onChange` as its last argument.
  const questions = new Questions(db, api, journal, settings, clock, undefined, () => void widget.update());
  const events = new Events(db);
  const life = new Life(db, events, clock);
  const agenda = new Agenda(events, phoneCalendar, settings);
  if (!(await settings.get('onboarded'))) {
    // After "Delete everything" or a reinstall, a record of the earlier use may be left on the server.
    void api.forget().catch(() => {});
  }
  void widget.update();
  showTheme((await settings.get('theme')) ?? 'dark');
  return { db, api, clock, journal, questions, settings, events, agenda, life, calendar: phoneCalendar, widget };
}

export const showTheme = (theme: Theme) => document.documentElement.setAttribute('data-theme', theme);

export type Tab = 'today' | 'week' | 'journal' | 'life';
export type Page =
  | { name: 'plan' }
  | { name: 'new-event'; date?: string; item?: LifeItem }
  | { name: 'life-item'; itemId?: string }
  | { name: 'event'; eventId: string; date: string }
  | { name: 'entries' }
  | { name: 'write'; questionId?: string; talk?: boolean }
  | { name: 'edit'; entryId: string }
  | { name: 'entry'; entryId: string }
  | { name: 'settings' }
  | { name: 'licences' }
  | { name: 'support' };

export interface Nav {
  /** Shows a tab. Week can open on a chosen date. */
  tab(tab: Tab, date?: string): void;
  open(page: Page): void;
  /** Shows a page in place of the current one. */
  swap(page: Page): void;
  back(): void;
  /** Shows a short message, with a way back if there is one. */
  say(message: string, undo?: () => Promise<void>): void;
  /** Goes up when something is undone, so that screens load again. */
  changes: number;
  /** Goes back to the first launch. */
  restart(): void;
}

export const AppContext = createContext<App | null>(null);
export const NavContext = createContext<Nav | null>(null);

export const useApp = (): App => useContext(AppContext)!;
export const useNav = (): Nav => useContext(NavContext)!;

/** Loads something, and again on `reload` or when `deps` change. Errors go to the error screen. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []): [T | undefined, () => void] {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(
      (next) => current && setValue(() => next),
      (problem) => current && setError(problem ?? new Error('Could not load')),
    );
    return () => {
      current = false;
    };
  }, [turn, ...deps]);
  if (error) throw error;
  return [value, () => setTurn((n) => n + 1)];
}

export function useSetting<K extends keyof SettingValues>(key: K) {
  const { settings } = useApp();
  const [saved] = useLoad(() => settings.get(key), [key]);
  const [changed, setChanged] = useState<{ to: SettingValues[K] }>();
  const save = async (next: SettingValues[K]) => {
    // Shown at once, so that a switch moves under the finger.
    setChanged({ to: next });
    await settings.set(key, next);
  };
  return [changed ? changed.to : saved, save] as const;
}

/** Runs when the user comes back to the app, which can be on another day. */
export function useOnReturn(action: () => void): void {
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    const onReturn = () => document.visibilityState === 'visible' && latest.current();
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, []);
}
