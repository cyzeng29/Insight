import type { Db } from '../platform/db.ts';
import { addDays, localDate, type Clock } from './dates.ts';

export interface Entry {
  id: string;
  text: string;
  createdAt: string;
  updatedAt: string;
  questionId: string | null;
  tags: string[];
}

interface EntryRow {
  id: string;
  text: string;
  created_at: string;
  updated_at: string;
  question_id: string | null;
  tags: string;
}

const toEntry = (row: EntryRow): Entry => ({
  id: row.id,
  text: row.text,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  questionId: row.question_id,
  tags: JSON.parse(row.tags) as string[],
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

export const entryDate = (entry: Entry): string => localDate(new Date(entry.createdAt));

/** Where the unsaved edit of an entry is kept. */
export const editDraftKey = (entryId: string) => `entry:${entryId}`;

/** A draft, with the question it answers or the entry it changes. */
export interface Unfinished {
  key: string;
  text: string;
  questionId: string | null;
  entryId: string | null;
}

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
    const now = this.clock().toISOString();
    const entry: Entry = {
      id: crypto.randomUUID(),
      text,
      createdAt: now,
      updatedAt: now,
      questionId: input.questionId ?? null,
      tags: input.tags ?? tagsFor(text),
    };
    await this.db.batch([
      {
        sql: 'INSERT INTO entries (id, text, created_at, updated_at, question_id, tags) VALUES (?, ?, ?, ?, ?, ?)',
        params: [entry.id, text, now, now, entry.questionId, JSON.stringify(entry.tags)],
      },
      { sql: 'DELETE FROM drafts WHERE id = ?', params: [input.draftKey ?? ''] },
    ]);
    return entry;
  }

  async update(id: string, input: string, draftKey = ''): Promise<void> {
    const text = cleanText(input);
    await this.db.batch([
      {
        sql: 'UPDATE entries SET text = ?, updated_at = ?, tags = ? WHERE id = ?',
        params: [text, this.clock().toISOString(), JSON.stringify(tagsFor(text)), id],
      },
      { sql: 'DELETE FROM drafts WHERE id = ?', params: [draftKey] },
    ]);
  }

  /** Also drops questions prepared from this entry that nobody has seen yet, because they may quote it. */
  async remove(id: string): Promise<void> {
    await this.db.batch([
      {
        sql: `DELETE FROM questions WHERE for_date > ?
              AND id IN (SELECT question_id FROM question_sources WHERE entry_id = ?)`,
        params: [localDate(this.clock()), id],
      },
      { sql: 'DELETE FROM drafts WHERE id = ?', params: [editDraftKey(id)] },
      { sql: 'DELETE FROM entries WHERE id = ?', params: [id] },
    ]);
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
    const rows = await this.db.all<{ created_at: string }>('SELECT created_at FROM entries');
    const days = new Set(rows.map((row) => localDate(new Date(row.created_at))));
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
