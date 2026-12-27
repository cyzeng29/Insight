import type { Db } from '../platform/db.ts';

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
  /** The date on which the support card replaced the question. */
  supportDate: string;
}
export type SettingKey = keyof SettingValues;

/** What an export carries. The rest belongs to one phone only. */
export const PORTABLE_SETTINGS: readonly SettingKey[] = ['name', 'theme'];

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
