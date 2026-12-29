import type { Weekday } from '../../../shared/contracts.ts';
import type { Db, SqlValue, Statement } from '../platform/db.ts';
import { addDays, isDate } from './dates.ts';
import { occurrences, weekdayOf, type EventInput, type Kind, type Occurrence, type PlannedEvent } from './schedule.ts';

interface EventRow {
  id: string;
  title: string;
  kind: Kind;
  date: string;
  start_time: string | null;
  end_time: string | null;
  all_day: number;
  repeat_days: string;
  repeat_until: string | null;
  source_text: string | null;
  life_item_id: string | null;
}

export type EventProblem = 'title' | 'date' | 'start' | 'end' | 'until';

/** What stops this event from being saved, if anything. */
export function problemWith(input: EventInput): EventProblem | null {
  if (!input.title.trim()) return 'title';
  if (!isDate(input.date)) return 'date';
  if (!input.allDay) {
    if (!input.startTime || !isTime(input.startTime)) return 'start';
    if (input.endTime !== null && (!isTime(input.endTime) || input.endTime === input.startTime)) return 'end';
  }
  if (input.repeatDays.length > 0 && input.repeatUntil && !(isDate(input.repeatUntil) && input.repeatUntil >= firstDate(input))) {
    return 'until';
  }
  return null;
}

export const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** A repeat can only start on one of its own weekdays. */
export function firstDate({ date, repeatDays }: Pick<EventInput, 'date' | 'repeatDays'>): string {
  let first = date;
  while (repeatDays.length > 0 && !repeatDays.includes(weekdayOf(first))) first = addDays(first, 1);
  return first;
}

export class Events {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async list(): Promise<PlannedEvent[]> {
    const rows = await this.db.all<EventRow>('SELECT * FROM events ORDER BY date, start_time');
    const skips = await this.db.all<{ event_id: string; date: string }>('SELECT * FROM event_skips ORDER BY date');
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      kind: row.kind,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      allDay: row.all_day === 1,
      repeatDays: JSON.parse(row.repeat_days) as Weekday[],
      repeatUntil: row.repeat_until,
      sourceText: row.source_text,
      lifeItemId: row.life_item_id,
      skips: skips.filter((skip) => skip.event_id === row.id).map((skip) => skip.date),
    }));
  }

  async get(id: string): Promise<PlannedEvent | null> {
    return (await this.list()).find((event) => event.id === id) ?? null;
  }

  async between(from: string, to: string): Promise<Occurrence[]> {
    return occurrences(await this.list(), from, to);
  }

  /** Saves all of these or none. Returns their ids, which `remove` takes to undo it. */
  async add(inputs: EventInput[]): Promise<string[]> {
    const added = inputs.map((input) => ({ id: crypto.randomUUID(), input }));
    await this.db.batch(added.map(({ id, input }) => insertEvent(id, input)));
    return added.map(({ id }) => id);
  }

  /**
   * Changes every date of an event. `skips` replaces the dates that were taken out of a repeat. With `shift`, one of
   * its weekdays moved: the answers for those dates go along, so that nothing is asked or counted twice.
   */
  async change(id: string, input: EventInput, skips?: string[], shift?: Shift): Promise<void> {
    const columns = columnsOf(input);
    await this.db.batch([
      ...(shift ? shiftAnswers(id, shift) : []),
      {
        // Something that is known to have happened keeps its answer on its new date.
        sql: `UPDATE OR IGNORE life_progress SET date = ? WHERE event_id = ? AND amount > 0
              AND date = (SELECT date FROM events WHERE id = ? AND repeat_days = '[]')`,
        params: [columns.date!, id, id],
      },
      {
        sql: `UPDATE OR IGNORE lived SET date = ? WHERE event_id = ? AND state <> 'slipped'
              AND date = (SELECT date FROM events WHERE id = ? AND repeat_days = '[]')`,
        params: [columns.date!, id, id],
      },
      {
        sql: `UPDATE events SET ${Object.keys(columns).map((name) => `${name} = ?`).join(', ')} WHERE id = ?`,
        params: [...Object.values(columns), id],
      },
      ...(skips ? [{ sql: 'DELETE FROM event_skips WHERE event_id = ?', params: [id] }, ...skips.map((date) => skip(id, date))] : []),
    ]);
  }

  /** Changes one date of a repeat, by taking it out and adding a single event in its place. Returns the new id. */
  async changeOne(id: string, date: string, input: EventInput): Promise<string> {
    const newId = crypto.randomUUID();
    await this.db.batch([
      skip(id, date),
      insertEvent(newId, { ...input, repeatDays: [], repeatUntil: null }),
      {
        // The answer to "Did it happen?" goes along. Only a "no" is asked again on another date.
        sql: 'UPDATE life_progress SET event_id = ?, date = ? WHERE event_id = ? AND date = ? AND (amount > 0 OR date = ?)',
        params: [newId, input.date, id, date, input.date],
      },
      {
        // So does the answer from closing the ring.
        sql: "UPDATE lived SET event_id = ?, date = ? WHERE event_id = ? AND date = ? AND (state <> 'slipped' OR date = ?)",
        params: [newId, input.date, id, date, input.date],
      },
    ]);
    return newId;
  }

  /** Puts a date back into its repeat, after `changeOne`. Its answers go back too. */
  async putBack(id: string, date: string, newId: string): Promise<void> {
    await this.db.batch([
      ...['life_progress', 'lived'].map((table) => ({ sql: `UPDATE OR IGNORE ${table} SET event_id = ?, date = ? WHERE event_id = ?`, params: [id, date, newId] })),
      { sql: 'DELETE FROM events WHERE id = ?', params: [newId] },
      { sql: 'DELETE FROM event_skips WHERE event_id = ? AND date = ?', params: [id, date] },
    ]);
  }

  /** Remembers an event with its cancelled dates and answers. What comes back puts all of it as it was, also after `remove`. */
  async remember(id: string): Promise<() => Promise<void>> {
    const kept: Statement[] = [];
    for (const [table, column] of [['events', 'id'], ['event_skips', 'event_id'], ['lived', 'event_id'], ['life_progress', 'event_id']] as const) {
      for (const row of await this.db.all<Record<string, SqlValue>>(`SELECT * FROM ${table} WHERE ${column} = ?`, [id])) {
        const names = Object.keys(row);
        kept.push({ sql: `INSERT OR REPLACE INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, params: Object.values(row) });
      }
    }
    return () => this.db.batch([{ sql: 'DELETE FROM events WHERE id = ?', params: [id] }, ...kept]);
  }

  async removeOne(id: string, date: string): Promise<void> {
    await this.db.batch([skip(id, date)]);
  }

  async remove(ids: string[]): Promise<void> {
    await this.db.batch(ids.map((id) => ({ sql: 'DELETE FROM events WHERE id = ?', params: [id] })));
  }
}

/** The weekday of `from` moves by some days. */
export interface Shift {
  from: string;
  by: number;
}

/** Only a "no" for the date itself stays: on its new one, it is asked again. */
const shiftAnswers = (id: string, { from, by }: Shift): Statement[] =>
  [['life_progress', 'amount > 0'], ['lived', "state <> 'slipped'"]].map(([table, happened]) => ({
    sql: `UPDATE OR IGNORE ${table} SET date = date(date, ? || ' days')
          WHERE event_id = ? AND strftime('%w', date) = strftime('%w', ?) AND (date <> ? OR ${happened})`,
    params: [by, id, from, from],
  }));

const skip = (id: string, date: string): Statement => ({
  sql: 'INSERT OR IGNORE INTO event_skips (event_id, date) VALUES (?, ?)',
  params: [id, date],
});

function columnsOf(input: EventInput): Record<string, SqlValue> {
  const problem = problemWith(input);
  if (problem) throw new Error(`This event has a problem with its ${problem}`);
  return {
    title: input.title.trim(),
    kind: input.kind,
    date: firstDate(input),
    start_time: input.allDay ? null : input.startTime,
    end_time: input.allDay ? null : input.endTime,
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    all_day: input.allDay ? 1 : 0,
    repeat_days: JSON.stringify(input.repeatDays),
    repeat_until: input.repeatDays.length > 0 ? input.repeatUntil : null,
    source_text: input.sourceText,
    life_item_id: input.lifeItemId,
  };
}

export function insertEvent(id: string, input: EventInput): Statement {
  const columns = { id, ...columnsOf(input) };
  const names = Object.keys(columns);
  return {
    sql: `INSERT INTO events (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    params: Object.values(columns),
  };
}
