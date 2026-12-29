import { Capacitor } from '@capacitor/core';
import { deleteEverything } from '../core/backup.ts';
import { addDays, localDate } from '../core/dates.ts';
import { setSetting, Settings } from '../core/settings.ts';
import type { Db } from '../platform/db.ts';
import { framePhone, setNote } from './frame.ts';
import { fillSample } from './sample.ts';

/** How the lab was filled. Kept as a row of the settings table that nothing else reads, and that is never exported. */
type Start = { made: false } | { made: true; at: string; events: number; items: number };
const KEY = 'labStart';

/** Runs before anything else in a lab build. */
export function prepare(): void {
  // A page inside another one may not have web storage, and even asking for it can throw.
  try {
    localStorage.getItem('');
  } catch {
    Object.defineProperty(window, 'localStorage', { value: memoryStorage(), configurable: true });
  }
  if (Capacitor.isNativePlatform()) return;
  framePhone();
  pretendCalendar();
}

/** In a browser the lab opens with made-up weeks, on an iPhone it opens empty. */
export async function begin(db: Db, now: Date, native = Capacitor.isNativePlatform()): Promise<void> {
  const start = await read(db);
  if (start ? await isStale(db, start, now) : !native) await fill(db, now);
  setNote(await isMadeUp(db));
}

export const isMadeUp = async (db: Db): Promise<boolean> => (await read(db))?.made ?? false;

/** Replaces everything in this copy with the made-up weeks, ending yesterday. */
export async function fill(db: Db, now: Date): Promise<void> {
  await clear(db);
  await fillSample(db, now);
  await write(db, { made: true, at: now.toISOString(), ...(await count(db)) });
  setNote(true);
}

export async function startEmpty(db: Db): Promise<void> {
  await clear(db);
  await write(db, { made: false });
  setNote(false);
}

/** The theme stays, because it is about the eyes and not about the data. */
async function clear(db: Db): Promise<void> {
  const theme = await new Settings(db).get('theme');
  await deleteEverything(db);
  if (theme) await db.batch([setSetting('theme', theme)]);
}

/** Made on an earlier day, and nothing was written, rated or planned since. */
async function isStale(db: Db, start: Start, now: Date): Promise<boolean> {
  if (!start.made || localDate(new Date(start.at)) === localDate(now)) return false;
  const { events, items } = await count(db);
  const [own] = await db.all<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM entries WHERE updated_at > ?) + (SELECT COUNT(*) FROM ratings WHERE updated_at > ?)
          + (SELECT COUNT(*) FROM drafts) AS n`,
    [start.at, start.at],
  );
  return own!.n === 0 && events === start.events && items === start.items;
}

async function count(db: Db): Promise<{ events: number; items: number }> {
  const [row] = await db.all<{ events: number; items: number }>(
    'SELECT (SELECT COUNT(*) FROM events) AS events, (SELECT COUNT(*) FROM life_items) AS items',
  );
  return row!;
}

async function read(db: Db): Promise<Start | null> {
  const [row] = await db.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [KEY]);
  return row ? (JSON.parse(row.value) as Start) : null;
}
const write = (db: Db, start: Start) =>
  db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [KEY, JSON.stringify(start)]);

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, String(value)),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
}

/** Something to see when "iPhone calendar" is switched on in a browser. */
function pretendCalendar(): void {
  const before = JSON.parse(localStorage.getItem('dev_calendar') ?? '{}') as { allowed?: boolean };
  const today = localDate(new Date());
  const event = (id: string, title: string, days: number, from: string, to: string) => {
    const at = (time: string) => new Date(`${addDays(today, days)}T${time}:00`).getTime();
    return { id, title, calendarId: 'made-up', isAllDay: false, startDate: at(from), endDate: at(to) };
  };
  const events = [event('c-1', 'Haircut', 1, '17:30', '18:15'), event('c-2', 'Coffee with Theo', 3, '09:00', '09:45')];
  const calendars = [{ id: 'made-up', name: 'Made-up calendar' }];
  localStorage.setItem('dev_calendar', JSON.stringify({ allowed: before.allowed ?? false, answer: true, calendars, events }));
}
