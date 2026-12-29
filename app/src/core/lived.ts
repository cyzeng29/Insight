import type { Db, Statement } from '../platform/db.ts';
import { needsSupport } from './care.ts';
import { localDate, type Clock } from './dates.ts';
import { DAY, minutesOf, type DayPlan, type Occurrence } from './schedule.ts';

/** What became of something planned. "Slipped" is a fact like the others. */
export type LivedState = 'kept' | 'moved' | 'slipped';
export interface Answer {
  state: LivedState;
  /** When it really began, in minutes after midnight. Only for what moved. */
  start: number | null;
}

interface Row {
  date: string;
  event_id: string;
  state: LivedState;
  start_time: string | null;
}
const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export class Lived {
  private readonly db: Db;
  private readonly clock: Clock;

  constructor(db: Db, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  /** The answers for one date, by event. An answer to "Did it happen?" counts here too. */
  async on(date: string): Promise<Map<string, Answer>> {
    return (await this.between(date, date)).get(date) ?? new Map();
  }

  /** The same for each date that has any. */
  async between(from: string, to: string): Promise<Map<string, Map<string, Answer>>> {
    const happened = await this.db.all<{ date: string; event_id: string; amount: number }>(
      'SELECT date, event_id, amount FROM life_progress WHERE date BETWEEN ? AND ? AND event_id IS NOT NULL',
      [from, to],
    );
    const rows = await this.db.all<Row>('SELECT date, event_id, state, start_time FROM lived WHERE date BETWEEN ? AND ?', [from, to]);
    const days = new Map<string, Map<string, Answer>>();
    const put = (date: string, id: string, answer: Answer) => days.set(date, (days.get(date) ?? new Map<string, Answer>()).set(id, answer));
    for (const { date, event_id, amount } of happened) put(date, event_id, { state: amount > 0 ? 'kept' : 'slipped', start: null });
    for (const { date, event_id, state, start_time } of rows) put(date, event_id, { state, start: start_time ? minutesOf(start_time) : null });
    return days;
  }

  /** Null takes an answer back. Something from Life also counts there, or no longer does. */
  async set({ eventId, date, lifeItemId }: Pick<Occurrence, 'eventId' | 'date' | 'lifeItemId'>, answer: Answer | null): Promise<void> {
    const key = [eventId, date];
    const statements: Statement[] = [{ sql: 'DELETE FROM lived WHERE event_id = ? AND date = ?', params: key }];
    if (answer) {
      statements.push({
        sql: 'INSERT INTO lived (event_id, date, state, start_time, updated_at) VALUES (?, ?, ?, ?, ?)',
        params: [...key, answer.state, answer.state === 'moved' ? timeOf(answer.start!) : null, this.clock().toISOString()],
      });
    }
    if (lifeItemId) {
      const happened = answer !== null && answer.state !== 'slipped';
      statements.push(
        // A bucket list item was done because of this answer only if it was done on this date.
        {
          sql: `UPDATE life_items SET done_on = NULL WHERE id = ? AND type = 'bucket' AND done_on = ?
                AND EXISTS (SELECT 1 FROM life_progress WHERE event_id = ? AND date = ? AND amount > 0)`,
          params: [lifeItemId, date, ...key],
        },
        { sql: 'DELETE FROM life_progress WHERE event_id = ? AND date = ?', params: key },
      );
      if (answer) {
        statements.push({
          sql: 'INSERT INTO life_progress (id, item_id, date, amount, event_id) VALUES (?, ?, ?, ?, ?)',
          params: [crypto.randomUUID(), lifeItemId, date, happened ? 1 : 0, eventId],
        });
      }
      if (happened) {
        statements.push({ sql: "UPDATE life_items SET done_on = ? WHERE id = ? AND type = 'bucket' AND done_on IS NULL", params: [date, lifeItemId] });
      }
    }
    await this.db.batch(statements);
  }
}

/** From when on today can be looked back on. */
export const CLOSING = 20 * 60;

/** What can be asked about: it has begun and ended, and it is not from the iPhone's calendar. Never about words of danger. */
export function passed({ blocks }: DayPlan, date: string, today: string, minutes: number): Occurrence[] {
  if (date > today) return [];
  return blocks.filter((one) => one.kind !== 'phone' && one.date === date && !needsSupport(one.title) && (date < today || one.end <= minutes));
}

/** Whether a day has a ring to close: a past one with plans, or this one in the evening. */
export function mayClose(plan: DayPlan, date: string, now: Date): boolean {
  const [today, minutes] = [localDate(now), now.getHours() * 60 + now.getMinutes()];
  return (date < today || (date === today && minutes >= CLOSING)) && passed(plan, date, today, minutes).length > 0;
}

/** A new start in steps of a quarter of an hour, within the day. */
export const movedStart = (start: number): number => Math.max(0, Math.min(DAY - 15, Math.round(start / 15) * 15));

export interface Count {
  kept: number;
  moved: number;
  slipped: number;
  open: number;
}
export function countAnswers(asked: Occurrence[], answers: Map<string, Answer>): Count {
  const count: Count = { kept: 0, moved: 0, slipped: 0, open: 0 };
  for (const { eventId } of asked) count[answers.get(eventId)?.state ?? 'open']++;
  return count;
}

export const countLine = ({ kept, moved, slipped, open }: Count): string =>
  [kept && `${kept} happened`, moved && `${moved} moved`, slipped && `${slipped} didn’t happen`, open && open + kept + moved + slipped > open && `${open} open`]
    .filter(Boolean)
    .join(', ') || 'What became of your plans?';
