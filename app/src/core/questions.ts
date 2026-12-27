import { MAX_AVOID, MAX_ENTRY_CHARS, MAX_SOURCES } from '../../../shared/contracts.ts';
import { ApiError, type ApiErrorCode, type InsightApi } from '../platform/api.ts';
import type { Db, Statement } from '../platform/db.ts';
import { needsSupport } from './care.ts';
import { addDays, localDate, type Clock } from './dates.ts';
import { entryDate, type Entry, type Journal } from './journal.ts';
import { setSetting, type Settings } from './settings.ts';

export const REPLACEMENTS_PER_DAY = 2;

export interface Question {
  id: string;
  forDate: string;
  text: string;
}
export interface Source {
  entryId: string;
  date: string;
}

export type Today =
  | { state: 'ready'; question: Question; sources: Source[]; replacementsLeft: number }
  | { state: 'no-entries' }
  /** AI is not allowed. */
  | { state: 'off' }
  | { state: 'support' }
  | { state: 'problem'; code: ApiErrorCode };

export class Questions {
  private readonly db: Db;
  private readonly api: Pick<InsightApi, 'question'>;
  private readonly journal: Journal;
  private readonly settings: Settings;
  private readonly clock: Clock;
  private readonly random: () => number;
  /** One request at a time per date, so opening the app twice cannot ask twice. */
  private readonly pending = new Map<string, Promise<boolean>>();

  constructor(
    db: Db,
    api: Pick<InsightApi, 'question'>,
    journal: Journal,
    settings: Settings,
    clock: Clock,
    random: () => number = Math.random,
  ) {
    this.db = db;
    this.api = api;
    this.journal = journal;
    this.settings = settings;
    this.clock = clock;
    this.random = random;
  }

  async today(): Promise<Today> {
    const date = localDate(this.clock());
    if ((await this.settings.get('supportDate')) === date) return { state: 'support' };
    const saved = await this.saved(date);
    if (saved) return saved;

    const entries = await this.journal.list();
    if (entries.length === 0) return { state: 'no-entries' };
    if (!entries.some(usable)) return { state: 'support' };
    if (!(await this.settings.get('aiConsent'))) return { state: 'off' };
    try {
      await this.ask(date);
    } catch (error) {
      if (error instanceof ApiError) return { state: 'problem', code: error.code };
      throw error;
    }
    return (await this.saved(date)) ?? { state: 'support' };
  }

  /** "Ask me something else". Keeps the current question if this fails. */
  async replace(): Promise<Today> {
    const current = await this.today();
    if (current.state === 'ready' && current.replacementsLeft > 0) await this.ask(current.question.forDate);
    return this.today();
  }

  /** After an entry is saved: check on the writer, and prepare tomorrow's question if there is none yet. */
  async afterSave(entry: Entry): Promise<{ support: boolean }> {
    const today = localDate(this.clock());
    if (needsSupport(entry.text)) {
      await this.settings.set('supportDate', today);
      return { support: true };
    }
    const tomorrow = addDays(today, 1);
    if (!(await this.settings.get('aiConsent')) || (await this.saved(tomorrow))) return { support: false };
    try {
      return { support: await this.ask(tomorrow) };
    } catch (error) {
      // Tomorrow's opening will try again.
      if (error instanceof ApiError) return { support: false };
      throw error;
    }
  }

  async get(id: string): Promise<Question | null> {
    const [row] = await this.db.all<Question>('SELECT id, for_date AS forDate, text FROM questions WHERE id = ?', [id]);
    return row ?? null;
  }

  private async saved(date: string): Promise<Extract<Today, { state: 'ready' }> | null> {
    const [question] = await this.db.all<Question>(
      "SELECT id, for_date AS forDate, text FROM questions WHERE for_date = ? AND state = 'active'",
      [date],
    );
    if (!question) return null;
    const sources = await this.db.all<{ id: string; created_at: string }>(
      `SELECT e.id, e.created_at FROM question_sources s JOIN entries e ON e.id = s.entry_id
       WHERE s.question_id = ? ORDER BY e.created_at`,
      [question.id],
    );
    const [replaced] = await this.db.all<{ count: number }>(
      "SELECT COUNT(*) AS count FROM questions WHERE for_date = ? AND state = 'replaced'",
      [date],
    );
    return {
      state: 'ready',
      question,
      sources: sources.map((s) => ({ entryId: s.id, date: localDate(new Date(s.created_at)) })),
      replacementsLeft: Math.max(0, REPLACEMENTS_PER_DAY - (replaced?.count ?? 0)),
    };
  }

  /** Asks for a question and saves it. Resolves to true if the reply was the support flag instead. */
  private ask(date: string): Promise<boolean> {
    const running = this.pending.get(date);
    if (running) return running;
    const request = this.request(date).finally(() => this.pending.delete(date));
    this.pending.set(date, request);
    return request;
  }

  private async request(date: string): Promise<boolean> {
    const sources = this.pick(await this.journal.list());
    const earlier = await this.db.all<{ text: string }>(
      'SELECT text FROM questions ORDER BY created_at DESC, rowid DESC LIMIT ?',
      [MAX_AVOID],
    );
    const reply = await this.api.question({
      entries: sources.map((entry) => ({ date: entryDate(entry), text: shorten(entry.text) })),
      avoid: earlier.map((q) => q.text),
    });
    if (reply.kind === 'support') {
      await this.db.batch([setSetting('supportDate', localDate(this.clock()))]);
      return true;
    }
    const id = crypto.randomUUID();
    await this.db.batch([
      { sql: "UPDATE questions SET state = 'replaced' WHERE for_date = ? AND state = 'active'", params: [date] },
      {
        sql: "INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, 'active', ?)",
        params: [id, date, reply.text, this.clock().toISOString()],
      },
      // An entry may have been deleted while the request was on its way.
      ...sources.map(
        (entry): Statement => ({
          sql: 'INSERT INTO question_sources (question_id, entry_id) SELECT ?, id FROM entries WHERE id = ?',
          params: [id, entry.id],
        }),
      ),
    ]);
    return false;
  }

  /** The newest entry and up to three others, chosen at random. */
  private pick(entries: Entry[]): Entry[] {
    const [newest, ...others] = entries.filter(usable);
    if (!newest) return [];
    const picked = [newest];
    while (picked.length < MAX_SOURCES && others.length > 0) {
      picked.push(...others.splice(Math.floor(this.random() * others.length), 1));
    }
    return picked;
  }
}

/** Entries about being in danger are never turned into a question. */
const usable = (entry: Entry) => !needsSupport(entry.text);

const shorten = (text: string) => text.slice(0, MAX_ENTRY_CHARS).replace(/[\uD800-\uDBFF]$/, '');
