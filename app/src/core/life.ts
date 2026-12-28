import type { Db, SqlValue, Statement } from '../platform/db.ts';
import { addDays, localDate, type Clock } from './dates.ts';
import type { Events } from './events.ts';
import { occurrences, weekStart } from './schedule.ts';

export type Period = 'week' | 'month' | 'year';

export interface Target {
  count: number;
  period: Period;
}

export interface LifeInput {
  type: 'bucket' | 'resolution';
  title: string;
  estimateMinutes: number | null;
  /** Resolutions only. */
  target: Target | null;
}

export interface LifeItem extends LifeInput {
  id: string;
  /** The date it was added. */
  since: string;
  doneOn: string | null;
  /** Not suggested before this date. */
  hiddenUntil: string | null;
  /** How often it was done in the current week, month or year. */
  progress: number;
  /** The same for the last eight weeks, oldest first. Only for goals by the week. */
  history: number[];
  /** The next date it is planned for, and those after it. Repeats are listed for some weeks ahead. */
  plannedFor: string | null;
  plannedDates: string[];
}

/** Something that was planned and has passed. Only the user knows if it happened. */
export interface Waiting {
  eventId: string;
  itemId: string;
  title: string;
  date: string;
}

interface ItemRow {
  id: string;
  type: 'bucket' | 'resolution';
  title: string;
  estimate_minutes: number | null;
  target_count: number | null;
  target_period: Period | null;
  done_on: string | null;
  hidden_until: string | null;
  created_at: string;
}

export const PERIOD_NAMES: Record<Period, string> = { week: 'this week', month: 'this month', year: 'this year' };

const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times'];
/** "Run twice a week" */
export const goalName = (title: string, { count, period }: Target): string => `${title} ${TIMES[count] ?? `${count} times`} a ${period}`;

const ASK_BACK_DAYS = 14;
/** For repeats, counted from today or from their first date. */
const LOOK_AHEAD_DAYS = 60;
const HISTORY_WEEKS = 8;

export function periodStart(date: string, period: Period): string {
  if (period === 'week') return weekStart(date);
  return period === 'month' ? `${date.slice(0, 7)}-01` : `${date.slice(0, 4)}-01-01`;
}

export function lifeProblem({ type, title, estimateMinutes, target }: LifeInput): 'title' | 'estimate' | 'target' | null {
  if (!title.trim()) return 'title';
  if (estimateMinutes !== null && !(Number.isInteger(estimateMinutes) && estimateMinutes > 0 && estimateMinutes <= 720)) return 'estimate';
  if (type === 'resolution' && !(target && Number.isInteger(target.count) && target.count >= 1 && target.count <= 1000)) return 'target';
  return null;
}

export class Life {
  private readonly db: Db;
  private readonly events: Events;
  private readonly clock: Clock;

  constructor(db: Db, events: Events, clock: Clock) {
    this.db = db;
    this.events = events;
    this.clock = clock;
  }

  async list(): Promise<LifeItem[]> {
    const rows = await this.db.all<ItemRow>('SELECT * FROM life_items ORDER BY created_at, id');
    const done = await this.db.all<{ item_id: string; date: string; amount: number }>('SELECT item_id, date, amount FROM life_progress');
    const now = this.clock();
    const today = localDate(now);
    const minute = now.getHours() * 60 + now.getMinutes();
    const planned = (await this.events.list())
      .filter((event) => event.lifeItemId)
      .flatMap((event) => {
        const from = event.date > today ? event.date : today;
        return occurrences([event], from, addDays(from, LOOK_AHEAD_DAYS));
      })
      .filter((one) => one.date > today || (one.date === today && one.end > minute));
    return rows.map((row) => {
      const target = row.target_count && row.target_period ? { count: row.target_count, period: row.target_period } : null;
      const from = target && periodStart(today, target.period);
      const mine = done.filter((one) => one.item_id === row.id);
      const total = (start: string, end: string) =>
        mine.filter((one) => one.date >= start && one.date <= end).reduce((sum, one) => sum + one.amount, 0);
      const plannedDates = planned.filter((one) => one.lifeItemId === row.id).map((one) => one.date).sort();
      return {
        id: row.id,
        type: row.type,
        title: row.title,
        since: localDate(new Date(row.created_at)),
        estimateMinutes: row.estimate_minutes,
        target,
        doneOn: row.done_on,
        hiddenUntil: row.hidden_until,
        progress: from ? total(from, today) : 0,
        history:
          target?.period === 'week'
            ? Array.from({ length: HISTORY_WEEKS }, (_, i) => {
                const monday = addDays(weekStart(today), (i + 1 - HISTORY_WEEKS) * 7);
                return total(monday, addDays(monday, 6));
              })
            : [],
        plannedFor: plannedDates[0] ?? null,
        plannedDates,
      };
    });
  }

  async get(id: string): Promise<LifeItem | null> {
    return (await this.list()).find((item) => item.id === id) ?? null;
  }

  async add(input: LifeInput): Promise<string> {
    const { id, statement } = insertItem(input, this.clock);
    await this.db.batch([statement]);
    return id;
  }

  async change(id: string, input: LifeInput): Promise<void> {
    const columns = columnsOf(input);
    await this.db.run(
      `UPDATE life_items SET ${Object.keys(columns).map((name) => `${name} = ?`).join(', ')} WHERE id = ?`,
      [...Object.values(columns), id],
    );
  }

  async remove(id: string): Promise<void> {
    await this.db.run('DELETE FROM life_items WHERE id = ?', [id]);
  }

  async setDone(id: string, done: boolean): Promise<void> {
    await this.db.batch([setDoneOn(id, done ? localDate(this.clock()) : null)]);
  }

  /** Counts it once, today. Returns the way to take that back. */
  async record(id: string): Promise<() => Promise<void>> {
    const progressId = crypto.randomUUID();
    await this.db.run('INSERT INTO life_progress (id, item_id, date, amount, event_id) VALUES (?, ?, ?, 1, NULL)', [
      progressId,
      id,
      localDate(this.clock()),
    ]);
    return () => this.db.run('DELETE FROM life_progress WHERE id = ?', [progressId]);
  }

  /** "Not this week". Returns the way to take that back. */
  async hide(id: string): Promise<() => Promise<void>> {
    const set = (until: string | null) => this.db.run('UPDATE life_items SET hidden_until = ? WHERE id = ?', [until, id]);
    await set(addDays(localDate(this.clock()), 7));
    return () => set(null);
  }

  /** Planned things that have passed and were not answered yet, oldest first. */
  async waiting(days = ASK_BACK_DAYS): Promise<Waiting[]> {
    const now = this.clock();
    const today = localDate(now);
    const minute = now.getHours() * 60 + now.getMinutes();
    const answered = await this.db.all<{ event_id: string; date: string }>(
      'SELECT event_id, date FROM life_progress WHERE event_id IS NOT NULL',
    );
    const items = new Map((await this.list()).map((item) => [item.id, item]));
    const from = addDays(today, -days);
    return (await this.events.between(from, today))
      .filter((one) => one.date >= from && (one.date < today ? one.date < addDays(today, -1) || one.end <= 1440 + minute : one.end <= minute))
      .filter((one) => one.lifeItemId && !items.get(one.lifeItemId)?.doneOn)
      .filter((one) => !answered.some((answer) => answer.event_id === one.eventId && answer.date === one.date))
      .map((one) => ({ eventId: one.eventId, itemId: one.lifeItemId!, title: one.title, date: one.date }));
  }

  /** Returns the way to take the answer back. */
  async answer({ eventId, itemId, date }: Waiting, happened: boolean): Promise<() => Promise<void>> {
    const progressId = crypto.randomUUID();
    const item = await this.get(itemId);
    const finishes = happened && item?.type === 'bucket';
    await this.db.batch([
      {
        // One answer per event and date, however often it is given.
        sql: 'INSERT OR IGNORE INTO life_progress (id, item_id, date, amount, event_id) VALUES (?, ?, ?, ?, ?)',
        params: [progressId, itemId, date, happened ? 1 : 0, eventId],
      },
      ...(finishes ? [setDoneOn(itemId, date)] : []),
    ]);
    return () =>
      this.db.batch([
        { sql: 'DELETE FROM life_progress WHERE id = ?', params: [progressId] },
        ...(finishes ? [setDoneOn(itemId, item.doneOn)] : []),
      ]);
  }
}

const setDoneOn = (id: string, date: string | null): Statement => ({
  sql: 'UPDATE life_items SET done_on = ? WHERE id = ?',
  params: [date, id],
});

function columnsOf(input: LifeInput): Record<string, SqlValue> {
  const problem = lifeProblem(input);
  if (problem) throw new Error(`This item has a problem with its ${problem}`);
  const target = input.type === 'resolution' ? input.target : null;
  return {
    type: input.type,
    title: input.title.trim(),
    estimate_minutes: input.estimateMinutes,
    target_count: target?.count ?? null,
    target_period: target?.period ?? null,
  };
}

export function insertItem(input: LifeInput, clock: Clock): { id: string; statement: Statement } {
  const id = crypto.randomUUID();
  const columns = { id, ...columnsOf(input), created_at: clock().toISOString() };
  const names = Object.keys(columns);
  return {
    id,
    statement: {
      sql: `INSERT INTO life_items (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      params: Object.values(columns),
    },
  };
}
