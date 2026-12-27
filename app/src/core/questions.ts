import { MAX_AVOID, MAX_ENTRY_CHARS, MAX_SOURCES } from '../../../shared/contracts.ts';
import { AiOff, ApiError, type ApiErrorCode, type InsightApi } from '../platform/api.ts';
import type { Db } from '../platform/db.ts';
import { needsSupport } from './care.ts';
import { addDays, localDate, type Clock } from './dates.ts';
import type { Entry, Journal } from './journal.ts';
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
  | {
      state: 'ready';
      question: Question;
      sources: Source[];
      /** 0 while AI is off. */
      replacementsLeft: number;
    }
  | { state: 'no-entries' }
  /** AI is not allowed. */
  | { state: 'off' }
  | { state: 'support' }
  | { state: 'problem'; code: ApiErrorCode };

/** How a request ended. `changed`: what it was about was edited or deleted meanwhile, so nothing was saved. */
type Outcome = 'question' | 'support' | 'changed';

export class Questions {
  private readonly db: Db;
  private readonly api: Pick<InsightApi, 'question'>;
  private readonly journal: Journal;
  private readonly settings: Settings;
  private readonly clock: Clock;
  private readonly random: () => number;
  /** One request at a time per date, so opening the app twice cannot ask twice. */
  private readonly pending = new Map<string, Promise<Outcome>>();
  /** Saved entries that no AI reply has covered yet. */
  private readonly unchecked = new Set<string>();
  /** The preparation that is running, and the one that follows it. */
  private running: Promise<boolean> | null = null;
  private next: Promise<boolean> | null = null;
  private readonly onChange: () => void;

  constructor(
    db: Db,
    api: Pick<InsightApi, 'question'>,
    journal: Journal,
    settings: Settings,
    clock: Clock,
    random: () => number = Math.random,
    /** Called after saved questions or `supportDate` may have changed. */
    onChange: () => void = () => {},
  ) {
    this.db = db;
    this.api = api;
    this.journal = journal;
    this.settings = settings;
    this.clock = clock;
    this.random = random;
    this.onChange = onChange;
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
    let outcome: Outcome;
    try {
      outcome = await this.ask(date);
    } catch (error) {
      if (error instanceof AiOff) return { state: 'off' };
      if (error instanceof ApiError) return { state: 'problem', code: error.code };
      throw error;
    }
    return outcome === 'support' ? { state: 'support' } : this.today();
  }

  /** "Ask me something else". Keeps the current question if this fails. */
  async replace(): Promise<Today> {
    const current = await this.today();
    if (current.state === 'ready' && current.replacementsLeft > 0) {
      try {
        await this.ask(current.question.forDate, true);
      } catch (error) {
        if (!(error instanceof AiOff)) throw error;
      }
    }
    return this.today();
  }

  /** After an entry is saved or edited: check on the writer, and prepare tomorrow's question from the newest writing. */
  async afterSave(entry: Entry): Promise<{ support: boolean }> {
    if (needsSupport(entry.text)) {
      await this.settings.set('supportDate', localDate(this.clock()));
      this.onChange();
      return { support: true };
    }
    // Saving an edit can drop tomorrow's question.
    this.onChange();
    this.unchecked.add(entry.id);
    return { support: await this.prepareInTurn() };
  }

  /**
   * For when the app comes back into view: does what a stopped or failed request left undone.
   * Asks nothing if the last saved entries were covered and tomorrow's question is there.
   */
  async catchUp(): Promise<{ support: boolean }> {
    while (this.running) await this.running;
    const today = localDate(this.clock());
    if ((await this.settings.get('supportDate')) === today) return { support: false };
    const entries = (await this.journal.list()).filter(usable);
    const missing = entries.some((entry) => entry.date === today) && !(await this.saved(addDays(today, 1)));
    if (!missing && !entries.some((entry) => this.unchecked.has(entry.id))) return { support: false };
    return { support: await (this.running ?? this.prepareInTurn()) };
  }

  /** One preparation at a time. Everything saved while it runs shares the one after it. */
  private prepareInTurn(): Promise<boolean> {
    if (!this.running) {
      this.running = this.prepare().finally(() => (this.running = null));
      return this.running;
    }
    const start = () => {
      this.next = null;
      return this.prepareInTurn();
    };
    return (this.next ??= this.running.then(start, start));
  }

  /** Asks for tomorrow's question. Resolves to true if the reply was the support flag instead. */
  private async prepare(): Promise<boolean> {
    try {
      while (await this.settings.get('aiConsent')) {
        const outcome = await this.ask(addDays(localDate(this.clock()), 1));
        if (outcome !== 'changed') return outcome === 'support';
        // An entry in the request was edited or deleted. Others in it may still need their check.
        const waiting = (await this.journal.list()).some((entry) => usable(entry) && this.unchecked.has(entry.id));
        if (this.next || !waiting) return false;
      }
    } catch (error) {
      // Tomorrow's opening, or coming back to the app, will try again.
      if (!(error instanceof ApiError)) throw error;
    }
    return false;
  }

  async get(id: string): Promise<Question | null> {
    const [row] = await this.db.all<Question>('SELECT id, for_date AS forDate, text FROM questions WHERE id = ?', [id]);
    return row ?? null;
  }

  /** The entries a question came from, oldest first. */
  sources(id: string): Promise<Source[]> {
    return this.db.all<Source>(
      `SELECT e.id AS entryId, e.date FROM question_sources s JOIN entries e ON e.id = s.entry_id
       WHERE s.question_id = ? ORDER BY e.created_at`,
      [id],
    );
  }

  private async saved(date: string): Promise<Extract<Today, { state: 'ready' }> | null> {
    const [question] = await this.db.all<Question>(
      "SELECT id, for_date AS forDate, text FROM questions WHERE for_date = ? AND state = 'active'",
      [date],
    );
    if (!question) return null;
    const [replaced] = await this.db.all<{ count: number }>(
      "SELECT COUNT(*) AS count FROM questions WHERE for_date = ? AND state = 'replaced'",
      [date],
    );
    const allowed = await this.settings.get('aiConsent');
    return {
      state: 'ready',
      question,
      sources: await this.sources(question.id),
      replacementsLeft: allowed ? Math.max(0, REPLACEMENTS_PER_DAY - (replaced?.count ?? 0)) : 0,
    };
  }

  /** Asks for a question and saves it. `replace` takes the place of one the user has seen. */
  private ask(date: string, replace = false): Promise<Outcome> {
    const running = this.pending.get(date);
    if (running) return running;
    const request = this.request(date, replace).finally(() => this.pending.delete(date));
    this.pending.set(date, request);
    return request;
  }

  private async request(date: string, replace: boolean): Promise<Outcome> {
    const sources = this.pick((await this.journal.list()).filter(usable));
    if (sources.length === 0) return 'changed';
    const earlier = await this.db.all<{ text: string }>(
      'SELECT text FROM questions ORDER BY created_at DESC, rowid DESC LIMIT ?',
      [MAX_AVOID],
    );
    const reply = await this.api.question({
      entries: sources.map((entry) => ({ date: entry.date, text: shorten(entry.text) })),
      avoid: earlier.map((q) => q.text),
    });
    if (!(await this.unchanged(sources))) return 'changed';
    for (const { id } of sources) this.unchecked.delete(id);

    const today = localDate(this.clock());
    if (reply.kind === 'support') {
      // A question prepared earlier no longer fits. The next day's opening asks again.
      await this.db.batch([setSetting('supportDate', today), { sql: 'DELETE FROM questions WHERE for_date > ?', params: [today] }]);
      this.onChange();
      return 'support';
    }
    // Midnight can pass during a request. A question the user may have seen stays, unless they asked for another.
    if (date <= today && !replace && (await this.saved(date))) return 'question';
    const id = crypto.randomUUID();
    try {
      await this.db.batch([
        // One that nobody has seen does not count as "Ask me something else".
        {
          sql: date > today
            ? "DELETE FROM questions WHERE for_date = ? AND state = 'active'"
            : "UPDATE questions SET state = 'replaced' WHERE for_date = ? AND state = 'active'",
          params: [date],
        },
        {
          sql: "INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, 'active', ?)",
          params: [id, date, reply.text, this.clock().toISOString()],
        },
        // Fails, and saves nothing, if an entry was deleted a moment ago.
        ...sources.map((entry) => ({ sql: 'INSERT INTO question_sources (question_id, entry_id) VALUES (?, ?)', params: [id, entry.id] })),
      ]);
    } catch (error) {
      if (await this.unchanged(sources)) throw error;
      return 'changed';
    }
    this.onChange();
    return 'question';
  }

  private async unchanged(sources: Entry[]): Promise<boolean> {
    const now = new Map((await this.journal.list()).map((entry) => [entry.id, entry.text]));
    return sources.every((entry) => now.get(entry.id) === entry.text);
  }

  /** The newest entry, any that still need their check, and others chosen at random. */
  private pick(entries: Entry[]): Entry[] {
    const first = entries.filter((entry, i) => i === 0 || this.unchecked.has(entry.id)).slice(0, MAX_SOURCES);
    const others = entries.filter((entry) => !first.includes(entry));
    while (first.length < MAX_SOURCES && others.length > 0) {
      first.push(...others.splice(Math.floor(this.random() * others.length), 1));
    }
    return first;
  }
}

/** Entries about being in danger are never turned into a question. */
const usable = (entry: Entry) => !needsSupport(entry.text);

const shorten = (text: string) => text.slice(0, MAX_ENTRY_CHARS).replace(/[\uD800-\uDBFF]$/, '');
