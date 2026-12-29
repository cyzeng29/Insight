import type { Db, Statement } from '../platform/db.ts';
import { needsSupport } from './care.ts';
import { localDate, type Clock } from './dates.ts';
import type { Entry } from './journal.ts';
import { wordsOf } from './language.ts';
import type { Life, LifeItem } from './life.ts';
import type { Events } from './events.ts';
import { PAST, verbOf } from './verbs.ts';

/**
 * Today's question, once a ticket from Life was done today, or its planned time is over: "What came of it?"
 * It is made on the phone. Its id names the ticket and the day, so that the answer is found again with the ticket,
 * also in an export, and so that it is asked only once.
 */

const START = 'ticket-';
const idOf = (itemId: string, date: string) => `${START}${itemId}-${date}`;
export const isAfterTicket = (questionId: string): boolean => questionId.startsWith(START);
/** A condition on `questions`: not one of these. */
export const NOT_AFTER_TICKET = `substr(id, 1, ${START.length}) <> '${START}'`;

/** What was written as an answer to the question about this ticket, on any day. */
export const answersTo = (itemId: string, entries: Entry[]): Entry[] =>
  entries.filter(({ questionId }) => questionId?.startsWith(`${START}${itemId}-`) && questionId.length === idOf(itemId, '0000-00-00').length);

/** From when on something without a time has had its day. */
const EVENING = 17 * 60;
/** After something that was done. */
const KEEP = 'What do you want to remember about it?';
/** Nobody knows yet whether it happened, and this fits both. */
const CAME = 'What came of it?';
/** Words that only fit where they were written: "before I turn 30", "this summer". */
const HARD_TO_SAY = /\b(?:i|i['’]\w+|we|before|by|until|someday|this|next|every|again|if|or|today|tomorrow|tonight)\b|[?:;()“”"]/i;

/** What is said about it is always true: that it was planned, or that it was done. If the words do not fit, only its name. */
export function askAfter(title: string, done: boolean): string {
  const name = title.trim().replace(/[.!…]+$/, '');
  const verb = verbOf(name);
  const rest = name
    .slice(verb?.length ?? 0)
    .replace(/\bmyself\b/gi, 'yourself')
    .replace(/\bmy\b/gi, 'your')
    .replace(/\bme\b/gi, 'you');
  // A title with quotes of its own stands without others.
  const quoted = /[“”"]/.test(name) ? name : `“${name}”`;
  const plain = done ? `You marked ${quoted} as done today. ${KEEP}` : `${quoted} was planned for today. ${CAME}`;
  if (!verb || HARD_TO_SAY.test(name) || name.length > 70) return plain;
  if (!done) return `You planned to ${verb}${rest} today. ${CAME}`;
  // "Cook and eat", "Go see a play" and "Try and call" have a second verb.
  if (/\band\b|,/i.test(name) || (verb === 'go' && PAST.has(rest.trim().split(/\s+/)[0]!.toLowerCase()))) return plain;
  return `You ${PAST.get(verb)}${rest} today. ${KEEP}`;
}

export class AfterTicket {
  private readonly db: Db;
  private readonly events: Events;
  private readonly life: Life;
  private readonly clock: Clock;
  private turn: Promise<unknown> = Promise.resolve();

  constructor(db: Db, events: Events, life: Life, clock: Clock) {
    this.db = db;
    this.events = events;
    this.life = life;
    this.clock = clock;
  }

  /** The tickets that today can be asked about: first what was done, then what was planned, the latest first. */
  private async over(): Promise<{ item: LifeItem; done: boolean }[]> {
    const now = this.clock();
    const today = localDate(now);
    const minute = now.getHours() * 60 + now.getMinutes();
    const items = (await this.life.list()).filter(
      ({ type, title, doneOn }) => type === 'bucket' && (!doneOn || doneOn === today) && !needsSupport(title) && !wordsOf(title).some(({ weight }) => weight === 'barred'),
    );
    if (items.length === 0) return [];
    const no = await this.db.all<{ event_id: string }>('SELECT event_id FROM life_progress WHERE date = ? AND amount = 0 AND event_id IS NOT NULL', [today]);
    const passed = (await this.events.between(today, today))
      .filter((one) => one.date === today && (one.allDay ? minute >= EVENING : one.end <= minute))
      .filter(({ eventId }) => !no.some(({ event_id }) => event_id === eventId))
      .sort((a, b) => b.end - a.end);
    const planned = passed.flatMap(({ lifeItemId }) => items.find(({ id, doneOn }) => id === lifeItemId && !doneOn) ?? []);
    return [...items.filter(({ doneOn }) => doneOn).map((item) => ({ item, done: true })), ...planned.map((item) => ({ item, done: false }))];
  }

  /** Changes when there is something else to ask about. Null for nothing. */
  async due(): Promise<string | null> {
    return (await this.over()).map(({ item }) => item.id).join(' ') || null;
  }

  /**
   * Puts the question in its place, or takes it back if it no longer fits, such as after "No, it did not happen".
   * A question that was answered, or that has a page begun, stays. Says whether something changed.
   */
  settle(): Promise<boolean> {
    const next = this.turn.then(() => this.place());
    this.turn = next.catch(() => {});
    return next;
  }

  private async place(): Promise<boolean> {
    const today = localDate(this.clock());
    const rows = await this.db.all<{ id: string; state: string; used: number }>(
      `SELECT id, state, EXISTS (SELECT 1 FROM entries WHERE question_id = questions.id)
         OR EXISTS (SELECT 1 FROM drafts WHERE drafts.id = 'question:' || questions.id AND TRIM(text) <> '') AS used
       FROM questions WHERE for_date = ? ORDER BY created_at DESC, rowid DESC`,
      [today],
    );
    const asked = rows.find(({ id }) => isAfterTicket(id));
    const active = rows.find(({ state }) => state === 'active');
    if (active?.used || (asked && asked !== active)) return false;
    const over = await this.over();
    if (asked) {
      if (over.some(({ item }) => idOf(item.id, today) === asked.id)) return false;
      const before = rows.find(({ id }) => id !== asked.id);
      await this.db.batch([
        { sql: 'DELETE FROM questions WHERE id = ?', params: [asked.id] },
        ...(before ? [{ sql: "UPDATE questions SET state = 'active' WHERE id = ?", params: [before.id] }] : []),
      ]);
      return true;
    }
    const [first] = over;
    if (!first) return false;
    const statements: Statement[] = [
      { sql: "UPDATE questions SET state = 'replaced' WHERE for_date = ? AND state = 'active'", params: [today] },
      {
        sql: "INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, 'active', ?)",
        params: [idOf(first.item.id, today), today, askAfter(first.item.title, first.done), this.clock().toISOString()],
      },
    ];
    await this.db.batch(statements);
    return true;
  }
}
