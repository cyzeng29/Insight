import { createContext, useContext, useEffect, useState } from 'react';
import type { Clock } from './core/dates.ts';
import { Journal } from './core/journal.ts';
import { moveOldData } from './core/oldData.ts';
import { Questions } from './core/questions.ts';
import { Settings, type SettingValues, type Theme } from './core/settings.ts';
import { createApi, type InsightApi } from './platform/api.ts';
import type { Db } from './platform/db.ts';
import { openDb, tokens } from './platform/device.ts';
import { migrate } from './platform/schema.ts';

/** Everything the screens can use. */
export interface App {
  db: Db;
  api: InsightApi;
  clock: Clock;
  journal: Journal;
  questions: Questions;
  settings: Settings;
}

export async function startApp(): Promise<App> {
  const db = await openDb();
  await migrate(db);
  await moveOldData(db, localStorage);
  const clock = () => new Date();
  const api = createApi({ baseUrl: import.meta.env.VITE_SERVER_URL, tokens });
  const journal = new Journal(db, clock);
  const settings = new Settings(db);
  const questions = new Questions(db, api, journal, settings, clock);
  if (!(await settings.get('onboarded'))) {
    // After "Delete everything" or a reinstall, a record of the earlier use may be left on the server.
    void api.forget().catch(() => {});
  }
  showTheme((await settings.get('theme')) ?? 'dark');
  return { db, api, clock, journal, questions, settings };
}

export const showTheme = (theme: Theme) => document.documentElement.setAttribute('data-theme', theme);

export type Tab = 'today' | 'journal';
export type Page =
  | { name: 'write'; questionId?: string }
  | { name: 'edit'; entryId: string }
  | { name: 'entry'; entryId: string }
  | { name: 'settings' }
  | { name: 'support' };

export interface Nav {
  tab(tab: Tab): void;
  open(page: Page): void;
  back(): void;
  say(message: string): void;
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
  const [value, reload] = useLoad(() => settings.get(key), [key]);
  const save = async (next: SettingValues[K]) => {
    await settings.set(key, next);
    reload();
  };
  return [value, save] as const;
}
