import type { Db } from '../platform/db.ts';
import type { Shown } from './stillTrue.ts';
import type { Aside } from './nextAsk.ts';

export const THEMES = ['dark', 'ocean', 'forest', 'fiery', 'light', 'beach'] as const;
export type Theme = (typeof THEMES)[number];
export const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

export interface SettingValues {
  name: string;
  theme: Theme;
  /** Missing until the user has answered. */
  aiConsent: boolean;
  onboarded: boolean;
  oldDataMoved: boolean;
  dayView: 'dial' | 'list';
  /** The share of planned hours meant for life, in percent. 0 is off. */
  lifeGoal: number;
  /** Ids of the iPhone calendars to show. Missing while this is off. */
  phoneCalendars: string[] | null;
  /** Shows a neutral line on the widget instead of the question. */
  hideWidgetText: boolean;
  /** The date on which the support card replaced the question. */
  supportDate: string;
  /** The user removed something they rated, so an empty list is what they want. */
  measuresChosen: boolean;
  /** A ticket on Life was pulled off once, so nobody has to be shown how. */
  ticketTorn: boolean;
  /** What "Still true?" brought back in the last weeks, so that it stays rare. See stillTrue.ts. */
  stillShown: Shown[];
  /** What Today does not ask again for now. */
  aside: Aside;
}
export const DEFAULT_LIFE_GOAL = 30;

export type SettingKey = keyof SettingValues;

/** What an export carries. The rest belongs to one phone only. */
export const PORTABLE_SETTINGS: readonly SettingKey[] = ['name', 'theme', 'dayView', 'lifeGoal', 'hideWidgetText'];

export const setSetting = <K extends SettingKey>(key: K, value: SettingValues[K]) => ({
  sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  params: [key, JSON.stringify(value)],
});

export class Settings {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async get<K extends SettingKey>(key: K): Promise<SettingValues[K] | null> {
    const [row] = await this.db.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return row ? (JSON.parse(row.value) as SettingValues[K]) : null;
  }

  async set<K extends SettingKey>(key: K, value: SettingValues[K]): Promise<void> {
    await this.db.batch([setSetting(key, value)]);
  }
}
