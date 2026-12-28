import type { Db } from '../platform/db.ts';
import { addDays, type Clock } from './dates.ts';
import { Settings, setSetting } from './settings.ts';

/** Something the user rates from 0 to 10, at most once a day. */
export interface Measure {
  id: string;
  name: string;
  /** What 0 and 10 mean, in a word or two. */
  low: string;
  high: string;
  /** Whether a high or a low number is the pleasant end. High stress is not. */
  better: 'high' | 'low';
  /** Its fixed color, `--m1` to `--m6`. It never changes, so that a color keeps its meaning. */
  slot: number;
  /** No longer rated. Its history stays. */
  hidden: boolean;
}

export interface Rating {
  measureId: string;
  date: string;
  value: number;
}

export type NewMeasure = Pick<Measure, 'name' | 'low' | 'high' | 'better'>;

/** How many can be rated at once. There is one color for each. */
export const MOST_MEASURES = 6;
export const TOP = 10;

export const FIRST_MEASURES: readonly (NewMeasure & { id: string })[] = [
  { id: 'sleep', name: 'Sleep', low: 'Barely slept', high: 'Slept deeply', better: 'high' },
  { id: 'stress', name: 'Stress', low: 'Calm', high: 'Stretched thin', better: 'low' },
  { id: 'energy', name: 'Energy', low: 'Empty', high: 'Full', better: 'high' },
  { id: 'balance', name: 'Work-life balance', low: 'All work', high: 'Room to live', better: 'high' },
  { id: 'people', name: 'People', low: 'Distant', high: 'Close', better: 'high' },
  // A phone that already had the five above gets this one in schema.ts, unless anything was changed there.
  { id: 'focus', name: 'Focus', low: 'Scattered', high: 'Absorbed', better: 'high' },
];

interface MeasureRow extends Omit<Measure, 'hidden'> {
  hidden: number;
}

export class Ratings {
  private readonly db: Db;
  private readonly clock: Clock;

  constructor(db: Db, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  /** The first call on a new phone adds the usual ones. They do not come back after all were removed. */
  async measures({ hidden = false } = {}): Promise<Measure[]> {
    const all = await this.readMeasures();
    const list = all.length > 0 || (await new Settings(this.db).get('measuresChosen')) ? all : await this.addFirst();
    return hidden ? list : list.filter((one) => !one.hidden);
  }

  async add(measure: NewMeasure): Promise<Measure> {
    const shown = await this.measures();
    const slot = Array.from({ length: MOST_MEASURES }, (_, i) => i + 1).find((n) => !shown.some((one) => one.slot === n));
    if (!slot) throw new Error('There is no room for another one');
    const added: Measure = { ...clean(measure), id: crypto.randomUUID(), slot, hidden: false };
    await this.db.batch([this.insert(added)]);
    return added;
  }

  async change(id: string, measure: NewMeasure): Promise<void> {
    const { name, low, high, better } = clean(measure);
    await this.db.run('UPDATE measures SET name = ?, low = ?, high = ?, better = ? WHERE id = ?', [name, low, high, better, id]);
  }

  /** Stops asking for it, and keeps what was rated. */
  async hide(id: string): Promise<void> {
    await this.db.run('UPDATE measures SET hidden = 1 WHERE id = ?', [id]);
  }

  /** Asks for it again. It gets a free color if another one took its own. */
  async bringBack(id: string): Promise<void> {
    const shown = await this.measures();
    const back = (await this.measures({ hidden: true })).find((one) => one.id === id);
    if (!back?.hidden) return;
    const taken = new Set(shown.map((one) => one.slot));
    const slot = [back.slot, 1, 2, 3, 4, 5, 6].find((n) => !taken.has(n));
    if (!slot) throw new Error('There is no room for another one');
    await this.db.run('UPDATE measures SET hidden = 0, slot = ? WHERE id = ?', [slot, id]);
  }

  /** Also takes away everything rated for it. */
  async remove(id: string): Promise<void> {
    await this.db.batch([{ sql: 'DELETE FROM measures WHERE id = ?', params: [id] }, setSetting('measuresChosen', true)]);
  }

  /** Null takes a rating back. */
  async rate(measureId: string, date: string, value: number | null): Promise<void> {
    if (value === null) return this.db.run('DELETE FROM ratings WHERE measure_id = ? AND date = ?', [measureId, date]);
    if (!Number.isInteger(value) || value < 0 || value > TOP) throw new Error('A rating goes from 0 to 10');
    await this.db.run(
      `INSERT INTO ratings (measure_id, date, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (measure_id, date) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [measureId, date, value, this.clock().toISOString()],
    );
  }

  /** What was rated on one date, by measure. */
  async on(date: string): Promise<Map<string, number>> {
    return new Map((await this.between(date, date)).map(({ measureId, value }) => [measureId, value]));
  }

  /** Oldest first. Without dates, everything. */
  async between(from = '0000-01-01', to = '9999-12-31'): Promise<Rating[]> {
    return this.db.all<Rating>(
      'SELECT measure_id AS measureId, date, value FROM ratings WHERE date BETWEEN ? AND ? ORDER BY date, measure_id',
      [from, to],
    );
  }

  private async readMeasures(): Promise<Measure[]> {
    const rows = await this.db.all<MeasureRow>(
      'SELECT id, name, low, high, better, slot, hidden FROM measures ORDER BY created_at, slot',
    );
    return rows.map((row) => ({ ...row, hidden: row.hidden === 1 }));
  }

  private async addFirst(): Promise<Measure[]> {
    const first = FIRST_MEASURES.map((one, i): Measure => ({ ...one, slot: i + 1, hidden: false }));
    await this.db.batch(first.map((one) => this.insert(one)));
    return first;
  }

  /** Two screens can ask for the first ones at the same time. */
  private insert({ id, name, low, high, better, slot, hidden }: Measure) {
    return {
      sql: `INSERT OR IGNORE INTO measures (id, name, low, high, better, slot, hidden, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, name, low, high, better, slot, Number(hidden), this.clock().toISOString()],
    };
  }
}

/** What was rated on each date, by measure. */
export function byDay(ratings: Rating[]): Map<string, Map<string, number>> {
  const days = new Map<string, Map<string, number>>();
  for (const { measureId, date, value } of ratings) days.set(date, (days.get(date) ?? new Map()).set(measureId, value));
  return days;
}

/** What is usual comes from the two weeks before a day, and needs a few rated days. */
const USUAL = { days: 14, atLeast: 5 };

/** The average of each measure in the two weeks before a date. */
export function usualOf(ratings: Rating[], date: string): Map<string, number> {
  const from = addDays(date, -USUAL.days);
  const found = new Map<string, number[]>();
  for (const one of ratings) if (one.date >= from && one.date < date) found.set(one.measureId, [...(found.get(one.measureId) ?? []), one.value]);
  return new Map([...found].filter(([, all]) => all.length >= USUAL.atLeast).map(([id, all]) => [id, all.reduce((a, b) => a + b, 0) / all.length]));
}

/** How many leaves a number grows: none, unless it is clearly better than usual. For stress, lower is better. */
export function leavesOf({ better }: Pick<Measure, 'better'>, value: number | undefined, usual: number | undefined): number {
  if (value === undefined || usual === undefined) return 0;
  const gain = better === 'high' ? value - usual : usual - value;
  return gain >= 2 ? 2 : gain >= 0.5 ? 1 : 0;
}

function clean(measure: NewMeasure): NewMeasure {
  const name = measure.name.trim();
  if (!name) throw new Error('It needs a name');
  return { name, low: measure.low.trim(), high: measure.high.trim(), better: measure.better };
}
