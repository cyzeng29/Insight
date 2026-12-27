import type { Db, Statement } from '../platform/db.ts';
import { addDays, localDate, type Clock } from './dates.ts';

/**
 * The AI's safety check. `waiting`: still to come, also after an edit. `settled`: done, or not allowed.
 * `flagged`: the AI or the phone saw danger, so no question is made from it.
 */
export type AiCheck = 'waiting' | 'settled' | 'flagged';

export interface Entry {
  id: string;
  text: string;
  /** The local date it was written on, wherever the phone is now. */
  date: string;
  createdAt: string;
  updatedAt: string;
  questionId: string | null;
  tags: string[];
  aiCheck: AiCheck;
}

interface EntryRow {
  id: string;
  text: string;
  date: string;
  created_at: string;
  updated_at: string;
  question_id: string | null;
  tags: string;
  ai_check: AiCheck;
}

const toEntry = (row: EntryRow): Entry => ({
  id: row.id,
  text: row.text,
  date: row.date,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  questionId: row.question_id,
  tags: JSON.parse(row.tags) as string[],
  aiCheck: row.ai_check,
});

const TAG_WORDS: [tag: string, words: RegExp][] = [
  ['work', /\b(work(ing|ed)?|jobs?|meetings?|projects?|boss|colleagues?|deadlines?|exams?|class(es)?)\b/i],
  ['mood', /\b(feel(s|ing|ings)?|felt|emotions?|moods?|happy|sad|anxious|scared|joy)\b/i],
  ['relationships', /\b(friends?|family|sisters?|brothers?|mom|dad|partner|relationships?)\b/i],
  ['meaning', /\b(meaning|purpose|goals?|future|direction)\b/i],
];

export function tagsFor(text: string): string[] {
  const tags = TAG_WORDS.filter(([, words]) => words.test(text)).map(([tag]) => tag);
  return tags.length ? tags : ['reflection'];
}

export const entryDate = (entry: Entry): string => entry.date;

/** Where the unsaved edit of an entry is kept. */
export const editDraftKey = (entryId: string) => `entry:${entryId}`;

/** A draft, with the question it answers or the entry it changes. */
export interface Unfinished {
  key: string;
  text: string;
  questionId: string | null;
  entryId: string | null;
}

/**
 * A condition on `questions`. A question for tomorrow has normally not been seen, but after a flight west
 * it can be one that was answered. That one is never deleted.
 */
export const UNANSWERED = 'NOT EXISTS (SELECT 1 FROM entries WHERE entries.question_id = questions.id)';

export class Journal {
  private readonly db: Db;
  private readonly clock: Clock;

  constructor(db: Db, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  async list(): Promise<Entry[]> {
    return (await this.db.all<EntryRow>('SELECT * FROM entries ORDER BY created_at DESC, id')).map(toEntry);
  }

  async get(id: string): Promise<Entry | null> {
    const [row] = await this.db.all<EntryRow>('SELECT * FROM entries WHERE id = ?', [id]);
    return row ? toEntry(row) : null;
  }

  /** Saves an entry and, in the same step, clears the draft it came from. */
  async create(input: { text: string; questionId?: string | null; draftKey?: string; tags?: string[] }): Promise<Entry> {
    const text = cleanText(input.text);
    const at = this.clock();
    const now = at.toISOString();
    const entry: Entry = {
      id: crypto.randomUUID(),
      text,
      date: localDate(at),
      createdAt: now,
      updatedAt: now,
      questionId: input.questionId ?? null,
      tags: input.tags ?? tagsFor(text),
      aiCheck: 'waiting',
    };
    await this.db.batch([
      {
        sql: `INSERT INTO entries (id, text, date, created_at, updated_at, question_id, tags, ai_check)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [entry.id, text, entry.date, now, now, entry.questionId, JSON.stringify(entry.tags), entry.aiCheck],
      },
      { sql: 'DELETE FROM drafts WHERE id = ?', params: [input.draftKey ?? ''] },
    ]);
    return entry;
  }

  /** Also drops an unseen question about the old words, and asks for a new safety check. */
  async update(id: string, input: string, draftKey = ''): Promise<void> {
    const text = cleanText(input);
    await this.db.batch([
      this.dropUnseen(id),
      {
        sql: "UPDATE entries SET text = ?, updated_at = ?, tags = ?, ai_check = 'waiting' WHERE id = ?",
        params: [text, this.clock().toISOString(), JSON.stringify(tagsFor(text)), id],
      },
      { sql: 'DELETE FROM drafts WHERE id = ?', params: [draftKey] },
    ]);
  }

  /** Also drops an unseen question about it. */
  async remove(id: string): Promise<void> {
    await this.db.batch([
      this.dropUnseen(id),
      { sql: 'DELETE FROM drafts WHERE id = ?', params: [editDraftKey(id)] },
      { sql: 'DELETE FROM entries WHERE id = ?', params: [id] },
    ]);
  }

  /** A question prepared from this entry that nobody has seen yet may quote it. */
  private dropUnseen(entryId: string): Statement {
    return {
      sql: `DELETE FROM questions WHERE for_date > ? AND ${UNANSWERED}
            AND id IN (SELECT question_id FROM question_sources WHERE entry_id = ?)`,
      params: [localDate(this.clock()), entryId],
    };
  }

  async draft(key: string): Promise<string> {
    const [row] = await this.db.all<{ text: string }>('SELECT text FROM drafts WHERE id = ?', [key]);
    return row?.text ?? '';
  }

  async saveDraft(key: string, text: string): Promise<void> {
    await this.db.run(
      `INSERT INTO drafts (id, text, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
      [key, text, this.clock().toISOString()],
    );
  }

  async removeDraft(key: string): Promise<void> {
    await this.db.run('DELETE FROM drafts WHERE id = ?', [key]);
  }

  /** Journal pages that were started but not saved, newest first. */
  async unfinished(): Promise<Unfinished[]> {
    const rows = await this.db.all<{ id: string; text: string }>(
      "SELECT id, text FROM drafts WHERE id = 'new' OR id LIKE 'question:%' OR id LIKE 'entry:%' ORDER BY updated_at DESC, id",
    );
    return rows
      .filter(({ text }) => text.trim())
      .map(({ id: key, text }) => {
        const [type, id] = key.split(':');
        return { key, text, questionId: type === 'question' ? id! : null, entryId: type === 'entry' ? id! : null };
      });
  }

  /** Days in a row with an entry, ending today or yesterday. */
  async streak(): Promise<number> {
    const rows = await this.db.all<{ date: string }>('SELECT DISTINCT date FROM entries');
    const days = new Set(rows.map((row) => row.date));
    const today = localDate(this.clock());
    let day = days.has(today) ? today : addDays(today, -1);
    let count = 0;
    for (; days.has(day); day = addDays(day, -1)) count++;
    return count;
  }
}

function cleanText(text: string): string {
  const clean = text.trim();
  if (!clean) throw new Error('This entry is empty');
  return clean;
}
