import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AfterTicket } from './core/afterTicket.ts';
import { Agenda } from './core/agenda.ts';
import { localDate, type Clock } from './core/dates.ts';
import { Events } from './core/events.ts';
import { Journal } from './core/journal.ts';
import { Life, type LifeItem } from './core/life.ts';
import { Lived } from './core/lived.ts';
import { moveOldData } from './core/oldData.ts';
import { Questions } from './core/questions.ts';
import { Ratings } from './core/ratings.ts';
import type { Kind } from './core/schedule.ts';
import { Settings, type SettingValues, type Theme } from './core/settings.ts';
import { StillTrue } from './core/stillTrue.ts';
import { Widget } from './core/widget.ts';
import { createApi, type InsightApi } from './platform/api.ts';
import { phoneCalendar, type CalendarReader } from './platform/calendar.ts';
import type { Db } from './platform/db.ts';
import { openDb, setWidget, tokens } from './platform/device.ts';
import { prepareVoice } from './platform/speech.ts';
import { migrate } from './platform/schema.ts';

/** Everything the screens can use. */
export interface App {
  db: Db;
  api: InsightApi;
  clock: Clock;
  journal: Journal;
  questions: Questions;
  stillTrue: StillTrue;
  settings: Settings;
  events: Events;
  agenda: Agenda;
  life: Life;
  ratings: Ratings;
  lived: Lived;
  calendar: CalendarReader;
  widget: Widget;
}

export async function startApp(): Promise<App> {
  // Lab: the copy for trying things out. See docs/lab.md.
  const lab = import.meta.env.MODE === 'lab' ? await import('./lab/start.ts') : null;
  if (lab) lab.prepare();
  prepareVoice();
  const db = await openDb();
  await migrate(db);
  if (lab) await lab.begin(db, new Date());
  await moveOldData(db, localStorage);
  const clock = () => new Date();
  const settings = new Settings(db);
  const allowed = async () => (await settings.get('aiConsent')) ?? false;
  const api =
    import.meta.env.MODE === 'lab'
      ? (await import('./lab/labApi.ts')).labApi(db)
      : createApi({ baseUrl: import.meta.env.VITE_SERVER_URL, tokens, allowed });
  const journal = new Journal(db, clock);
  const widget = new Widget(db, settings, clock, setWidget);
  const events = new Events(db);
  const life = new Life(db, events, clock);
  const questions = new Questions(db, api, journal, settings, clock, undefined, () => void widget.update(), new AfterTicket(db, events, life, clock));
  const ratings = new Ratings(db, clock);
  const lived = new Lived(db, clock);
  const stillTrue = new StillTrue(db, journal, questions, ratings, settings, clock);
  const agenda = new Agenda(events, phoneCalendar, settings);
  // Without AI the server needs no record. One may also be left from a "Delete everything" that had no connection.
  void ((await allowed()) ? api.finishForgetting() : api.forget()).catch(() => {});
  void widget.update();
  await showSavedTheme(settings);
  return { db, api, clock, journal, questions, stillTrue, settings, events, agenda, life, ratings, lived, calendar: phoneCalendar, widget };
}

export const showTheme = (theme: Theme) => document.documentElement.setAttribute('data-theme', theme);
export const showSavedTheme = async (settings: Settings) => showTheme((await settings.get('theme')) ?? 'dark');

export type Tab = 'today' | 'week' | 'journal' | 'life';
export type Page =
  | { name: 'plan' }
  | { name: 'new-event'; date?: string; startTime?: string; endTime?: string; kind?: Kind; item?: LifeItem }
  | { name: 'life-item'; itemId?: string; type?: LifeItem['type'] }
  | { name: 'event'; eventId: string; date: string }
  | { name: 'entries' }
  /** Every question that was once asked, to answer again. */
  | { name: 'past-questions' }
  /** `about` is what the blank page is for, such as "running". `ask` is a question to go with it, and `then` where saving leads. */
  | { name: 'write'; questionId?: string; about?: string; ask?: string; then?: Tab }
  | { name: 'edit'; entryId: string }
  | { name: 'entry'; entryId: string }
  | { name: 'settings' }
  | { name: 'licences' }
  | { name: 'support' }
  /** Rates how a day was. */
  | { name: 'check-in'; date?: string }
  /** What is rated, and one of them. Without an id it is a new one. */
  | { name: 'measures' }
  | { name: 'measure'; measureId?: string }
  /** Ratings over time, and what they go with in the journal. */
  | { name: 'patterns' }
  /** Every time a theme was written about. With a measure, each has that day's rating. */
  | { name: 'word'; theme: string; measureId?: string }
  /** A week told back in a minute. */
  | { name: 'story'; monday: string }
  /** What was done from the bucket list, as stamps. */
  | { name: 'done' }
  /** One of them, with what was written that day. */
  | { name: 'memory'; itemId: string }
  /** Lays the life of a good past day over a coming one. */
  | { name: 'borrow'; date: string }
  /** The work and life hours of a week, next to the goal. */
  | { name: 'balance'; monday: string }
  /** One day of a week: what was planned, written and rated. */
  | { name: 'day'; date: string }
  /** What was planned on a day, next to what became of it. */
  | { name: 'ring'; date: string };

export interface Nav {
  /** Shows a tab. Week can open on a chosen date. Week and Today point out events that were just planned. */
  tab(tab: Tab, date?: string, newEvents?: string[]): void;
  /**
   * Leads to where something that was just saved can be seen, and lets it land there: on the clock of Today for
   * something today that began on Today, or else in Week. `changed` is for something that was there already.
   */
  show(date: string, ids: string[], changed?: boolean): void;
  /** The tab below the pages. */
  from(): Tab;
  open(page: Page): void;
  /** Shows a page in place of the current one. */
  swap(page: Page): void;
  back(): void;
  /**
   * Shows a short message, with a way back if there is one. `high`: at the top, when something happens at the bottom.
   * `see` goes to where the thing is now.
   */
  say(message: string, undo?: () => Promise<void>, high?: boolean, see?: () => void): void;
  /** Goes up when something is undone or imported, so that screens load again. */
  changes: number;
  refresh(): void;
  /** Goes back to the first launch. */
  restart(): void;
}

export const AppContext = createContext<App | null>(null);
export const NavContext = createContext<Nav | null>(null);

export const useApp = (): App => useContext(AppContext)!;
export const useNav = (): Nav => useContext(NavContext)!;

/**
 * Loads something, and again on `reload` or when `deps` change. Errors go to the error screen.
 * It also loads again when a page that was covered comes back. `reload` ends when the new value is there.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []): [T | undefined, () => Promise<void>] {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [turn, setTurn] = useState(0);
  const waiting = useRef<(() => void)[]>([]);
  /** What the value on the screen was loaded for. */
  const loaded = useRef<unknown[]>(undefined);
  useEffect(() => {
    let current = true;
    const wanted = [turn, ...deps];
    const start = () => load().then(
      (next) => {
        if (!current) return;
        loaded.current = wanted;
        setValue(() => next);
        for (const done of waiting.current.splice(0)) done();
      },
      (problem) => current && setError(problem ?? new Error('Could not load')),
    );
    // A screen that comes back shows at once what it had, and loads right after.
    const back = loaded.current?.length === wanted.length && loaded.current.every((one, i) => Object.is(one, wanted[i]));
    const timer = back ? setTimeout(start, 32) : void start();
    return () => {
      current = false;
      clearTimeout(timer ?? undefined);
    };
  }, [turn, ...deps]);
  if (error) throw error;
  const reload = () =>
    new Promise<void>((done) => {
      waiting.current.push(done);
      setTurn((n) => n + 1);
    });
  return [value, reload];
}

/**
 * The guard for anything that should happen once per tap. While one action runs, `run` ignores
 * other taps. If it fails, the user is told and can try again.
 */
export function useAction() {
  const nav = useContext(NavContext);
  const state = useRef<'free' | 'running' | 'done'>('free');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [finished, setFinished] = useState(0);
  // Taps count again only once the result is on the screen, which often no longer has the button.
  useLayoutEffect(() => {
    if (state.current === 'done') state.current = 'free';
  }, [finished]);

  async function run(action: () => Promise<unknown>, failure = 'This could not be saved. Please try again.'): Promise<void> {
    if (state.current !== 'free') return;
    state.current = 'running';
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
    } catch (error) {
      console.error('An action failed', error);
      setProblem(failure);
      nav?.say(failure);
    }
    state.current = 'done';
    setBusy(false);
    setFinished((n) => n + 1);
  }
  return { run, busy, problem };
}

export function useSetting<K extends keyof SettingValues>(key: K) {
  const { settings } = useApp();
  const nav = useNav();
  const [saved, reload] = useLoad(() => settings.get(key), [key, nav.changes]);
  const [changed, setChanged] = useState<{ to: SettingValues[K]; at: number }>();
  /** Every change counts here, also a quick second one: the last position of a switch or slider is what the user wants. */
  const save = async (next: SettingValues[K]) => {
    // Shown at once, so that a switch moves under the finger.
    const change = { to: next, at: nav.changes };
    setChanged(change);
    try {
      await settings.set(key, next);
    } catch (error) {
      console.error('A setting was not saved', error);
      nav.say('This could not be saved. Please try again.');
      await reload();
      setChanged((now) => (now === change ? undefined : now));
    }
  };
  // An import replaces what was changed before it.
  return [changed?.at === nav.changes ? changed.to : saved, save] as const;
}

/** The current time, moving with the clock. */
export function useNow(): Date {
  const { clock } = useApp();
  const [now, setNow] = useState(clock);
  useEffect(() => {
    setNow(clock());
    const timer = setInterval(() => setNow(clock()), 20_000);
    return () => clearInterval(timer);
  }, [clock]);
  useOnReturn(() => setNow(clock()));
  return now;
}

/** Today's date. Changes at midnight, also while a screen is open. */
export const useDate = (): string => localDate(useNow());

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
