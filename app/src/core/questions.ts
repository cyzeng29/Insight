import { MAX_AVOID, MAX_ENTRY_CHARS, MAX_SOURCES } from '../../../shared/contracts.ts';
import { AiOff, ApiError, type ApiErrorCode, type InsightApi } from '../platform/api.ts';
import type { Db, Statement } from '../platform/db.ts';
import { isAfterTicket, NOT_AFTER_TICKET, type AfterTicket } from './afterTicket.ts';
import { needsSupport } from './care.ts';
import { echoes, forPictures, mayShow, readAhead } from './patterns.ts';
import { addDays, localDate, type Clock } from './dates.ts';
import { UNANSWERED, type AiCheck, type Entry, type Journal } from './journal.ts';
import { seeded } from './seed.ts';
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

/** A question that was once asked, with every answer to it, newest first. */
export interface PastQuestion {
  id: string;
  text: string;
  /** The day it was asked, or asked last. */
  askedOn: string;
  answers: Entry[];
}

export type Today =
  | {
      state: 'ready';
      question: Question;
      sources: Source[];
      /** 0 while AI is off, and when there is no entry to ask about. */
      replacementsLeft: number;
    }
  /** Nothing to ask about: no entries, or only ones about being in danger. */
  | { state: 'no-entries' }
  /** AI is not allowed. */
  | { state: 'off' }
  | { state: 'support' }
  | { state: 'problem'; code: ApiErrorCode };

/** How a request ended. `changed`: its entries, or the permission, changed meanwhile, so nothing was saved. */
type Outcome = 'question' | 'support' | 'changed';

export class Questions {
  private readonly db: Db;
  private readonly api: Pick<InsightApi, 'question' | 'pages'>;
  private readonly journal: Journal;
  private readonly settings: Settings;
  private readonly clock: Clock;
  private readonly random: (() => number) | undefined;
  /** One request at a time per date, so opening the app twice cannot ask twice. */
  private readonly pending = new Map<string, Promise<Outcome>>();
  /** When the daily limit that the server spoke of is over. */
  private limitedUntil = 0;
  /** The preparation that is running, and the one that follows it. */
  private running: Promise<boolean> | null = null;
  private next: Promise<boolean> | null = null;
  private readonly onChange: () => void;
  private readonly afterTicket: AfterTicket | undefined;

  constructor(
    db: Db,
    api: Pick<InsightApi, 'question' | 'pages'>,
    journal: Journal,
    settings: Settings,
    clock: Clock,
    /** Without it, the entries for a question are always the same ones for a day, until another is asked for. */
    random?: () => number,
    /** Called after saved questions or `supportDate` may have changed. */
    onChange: () => void = () => {},
    /** The question about something from Life, which goes before the others. */
    afterTicket?: AfterTicket,
  ) {
    this.db = db;
    this.api = api;
    this.journal = journal;
    this.settings = settings;
    this.clock = clock;
    this.random = random;
    this.onChange = onChange;
    this.afterTicket = afterTicket;
  }

  async today(): Promise<Today> {
    const date = localDate(this.clock());
    if ((await this.settings.get('supportDate')) === date || (await this.noticeDanger())) return { state: 'support' };
    if (await this.afterTicket?.settle()) this.onChange();
    const saved = await this.saved(date);
    if (saved) return saved;

    if (!(await this.journal.list()).some(usable)) return { state: 'no-entries' };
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

  /** Changes when something from Life is over and can be asked about. */
  due = async (): Promise<string | null> => (await this.afterTicket?.due()) ?? null;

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
    if (await this.noticeDanger()) return { support: true };
    // Saving an edit can drop tomorrow's question.
    this.onChange();
    if (!(await this.settings.get('aiConsent'))) {
      // No check is owed, so that turning AI on later does not spend days of requests on old entries.
      await this.db.batch([settle(entry)]);
      return { support: false };
    }
    return { support: await this.prepareInTurn() };
  }

  /**
   * For when the app starts or comes back into view: does what a stopped or failed request left undone.
   * Asks nothing if every entry had its check and tomorrow's question is there.
   */
  async catchUp(): Promise<{ support: boolean }> {
    while (this.running) await this.running;
    const today = localDate(this.clock());
    if ((await this.settings.get('supportDate')) === today) return { support: false };
    if (await this.noticeDanger()) return { support: true };
    // The app was just opened, so a large journal is read in short steps.
    await readAhead(await this.journal.list());
    // Another check may have finished meanwhile.
    const entries = (await this.journal.list()).filter(usable);
    const missing = entries.some((entry) => entry.date === today) && !(await this.saved(addDays(today, 1)));
    if (!missing && !entries.some(waiting)) return { support: false };
    if (this.clock().getTime() < this.limitedUntil) return { support: false };
    return { support: await (this.running ?? this.prepareInTurn()) };
  }

  /** The phone's own check of new and edited entries. True if one of them shows danger. */
  private async noticeDanger(): Promise<boolean> {
    const found = (await this.journal.list()).filter((entry) => waiting(entry) && needsSupport(entry.text));
    if (found.length > 0) await this.flag(found);
    return found.length > 0;
  }

  /** Shows the support card for the rest of the day. The entries stay out of later questions, so it does not return daily. */
  private async flag(entries: Entry[]): Promise<void> {
    const today = localDate(this.clock());
    await this.db.batch([
      setSetting('supportDate', today),
      ...entries.map((entry) => mark(entry, 'flagged')),
      // A question prepared earlier no longer fits.
      { sql: `DELETE FROM questions WHERE for_date > ? AND ${UNANSWERED}`, params: [today] },
    ]);
    this.onChange();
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
        const left = (await this.journal.list()).some((entry) => usable(entry) && waiting(entry));
        if (this.next || !left) return false;
      }
    } catch (error) {
      // Tomorrow's opening, or coming back to the app, will try again.
      if (!(error instanceof ApiError)) throw error;
      if (error.code === 'daily_limit') this.limitedUntil = this.clock().getTime() + (error.retryAfter ?? 0) * 1000;
    }
    return false;
  }

  async get(id: string): Promise<Question | null> {
    const [row] = await this.db.all<Question>('SELECT id, for_date AS forDate, text FROM questions WHERE id = ?', [id]);
    return row ?? null;
  }

  /**
   * Every question that was once asked, the last answered first, then those without an answer. Not today's open
   * question, which has its own place, and none about a ticket, which belongs to its day. Nothing about danger: not such an answer, and not a question made from one.
   */
  async past(): Promise<PastQuestion[]> {
    const today = localDate(this.clock());
    if ((await this.settings.get('supportDate')) === today) return [];
    const rows = await this.db.all<{ id: string; text: string; askedOn: string; state: string }>(
      'SELECT id, text, for_date AS askedOn, state FROM questions WHERE for_date <= ? ORDER BY for_date DESC, created_at DESC, rowid DESC',
      [today],
    );
    if (rows.length === 0) return [];
    const all = await this.journal.list();
    const safe = new Set(await forPictures(all));
    const hidden = new Set(all.flatMap((entry) => (safe.has(entry) ? [] : entry.id)));
    const from = await this.db.all<{ question: string; entry: string }>('SELECT question_id AS question, entry_id AS entry FROM question_sources');
    const unfit = new Set(from.flatMap(({ question, entry }) => (hidden.has(entry) ? question : [])));
    for (const { id, questionId } of all) if (questionId && hidden.has(id)) unfit.add(questionId);

    // The same words count as the same question.
    const found = new Map<string, PastQuestion>();
    for (const { id, text, askedOn, state } of rows) {
      if (unfit.has(id) || isAfterTicket(id) || needsSupport(text)) continue;
      const answers = all.filter((entry) => entry.questionId === id);
      if (askedOn === today && state === 'active' && answers.length === 0) continue;
      const same = found.get(text);
      if (same) same.answers.push(...answers);
      else found.set(text, { id, text, askedOn, answers });
    }
    const last = ({ answers }: PastQuestion) => answers[0]?.createdAt ?? '';
    for (const one of found.values()) one.answers.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return [...found.values()].sort((a, b) => last(b).localeCompare(last(a)));
  }

  /** The answer to compare an entry with: the one before it, or else the newest after it. Null on a hard day. */
  async otherAnswer(entry: Entry): Promise<Entry | null> {
    if (!entry.questionId || !mayShow(entry) || (await this.settings.get('supportDate')) === localDate(this.clock())) return null;
    const rows = await this.db.all<{ id: string }>(
      `SELECT entries.id FROM entries JOIN questions ON questions.id = question_id
       WHERE questions.text = (SELECT text FROM questions WHERE id = ?) AND entries.id <> ? ORDER BY entries.created_at DESC`,
      [entry.questionId, entry.id],
    );
    const others: Entry[] = [];
    for (const { id } of rows) {
      const one = await this.journal.get(id);
      if (one && mayShow(one)) others.push(one);
    }
    return others.find((one) => one.createdAt <= entry.createdAt) ?? others[0] ?? null;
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
      // The question about a ticket came by itself, so it took nobody's turn.
      `SELECT COUNT(*) - EXISTS (SELECT 1 FROM questions WHERE for_date = ? AND NOT ${NOT_AFTER_TICKET}) AS count
       FROM questions WHERE for_date = ? AND state = 'replaced'`,
      [date, date],
    );
    const canAsk = (await this.settings.get('aiConsent')) && (await this.journal.list()).some(usable);
    return {
      state: 'ready',
      question,
      sources: await this.sources(question.id),
      replacementsLeft: canAsk ? Math.max(0, REPLACEMENTS_PER_DAY - Math.max(0, replaced?.count ?? 0)) : 0,
    };
  }

  /** Asks for a question and saves it. `replace` takes the place of one the user has seen. */
  private ask(date: string, replace = false): Promise<Outcome> {
    const running = this.pending.get(date);
    if (running) return running;
    // One after the other, so that the second question can differ from the first.
    const before = [...this.pending.values()];
    const request = (before.length > 0 ? this.requestAfter(before, date, replace) : this.request(date, replace)).finally(() => this.pending.delete(date));
    this.pending.set(date, request);
    return request;
  }

  private async requestAfter(before: Promise<Outcome>[], date: string, replace: boolean): Promise<Outcome> {
    const outcomes = await Promise.allSettled(before);
    if (outcomes.some((one) => one.status === 'fulfilled' && one.value === 'support')) return 'support';
    return this.request(date, replace);
  }

  private async request(date: string, replace: boolean): Promise<Outcome> {
    const entries = (await this.journal.list()).filter(usable);
    const wanted = (await this.api.pages?.(entries))?.map((n) => entries[n]!);
    if (!wanted) await readAhead(entries);
    const sources = this.pick(entries, await this.chance(date), wanted);
    if (sources.length === 0) return 'changed';
    const avoid = await this.earlier(sources);
    const supportDate = await this.settings.get('supportDate');
    const reply = await this.api.question({
      entries: sources.map((entry) => ({ date: entry.date, text: shorten(entry.text) })),
      avoid,
    });
    if (!(await this.unchanged(sources))) return 'changed';
    if (reply.kind === 'support') {
      // The reply does not say which entry it means. Those it had not read before are the likely ones, or else the newest.
      const unread = sources.filter(waiting);
      await this.flag(unread.length > 0 ? unread : sources.slice(0, 1));
      return 'support';
    }
    if (!(await this.settings.get('aiConsent'))) return 'changed';
    await this.db.batch(sources.map(settle));
    // Only the pages it is really about are named below it.
    const { from } = reply;
    const about = sources.filter((_, i) => !from || from.includes(i));
    // Danger found while this was on its way: the question no longer fits.
    if ((await this.settings.get('supportDate')) !== supportDate) return 'changed';

    const today = localDate(this.clock());
    // Midnight can pass during a request. A question the user may have seen stays, unless they asked for another.
    const seen = date <= today || (await this.answered(date));
    if (seen && !replace && (await this.saved(date))) return 'question';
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
        ...about.map((entry) => ({ sql: 'INSERT INTO question_sources (question_id, entry_id) VALUES (?, ?)', params: [id, entry.id] })),
      ]);
    } catch (error) {
      if (await this.unchanged(sources)) throw error;
      return 'changed';
    }
    this.onChange();
    return 'question';
  }

  /** What not to ask again, the newest first: the last two questions, then those from the same pages, then others. */
  private async earlier(sources: Entry[]): Promise<string[]> {
    const rows = await this.db.all<{ text: string; same: number }>(
      // What is on a ticket stays on the phone.
      `SELECT text, id IN (SELECT question_id FROM question_sources WHERE entry_id IN (${sources.map(() => '?').join(', ')})) AS same
       FROM questions WHERE ${NOT_AFTER_TICKET} ORDER BY created_at DESC, rowid DESC`,
      sources.map(({ id }) => id),
    );
    const [last, before] = [rows.slice(0, 2), rows.slice(2)];
    const all = [...last, ...before.filter(({ same }) => same), ...before.filter(({ same }) => !same)];
    return [...new Set(all.map(({ text }) => text))].slice(0, MAX_AVOID);
  }

  /** Opening the app twice asks about the same entries, also if the first question could not be kept. */
  private async chance(date: string): Promise<() => number> {
    if (this.random) return this.random;
    const [asked] = await this.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM questions WHERE for_date = ?', [date]);
    return seeded(`${date} ${asked!.n}`);
  }

  private async unchanged(sources: Entry[]): Promise<boolean> {
    const now = new Map((await this.journal.list()).map((entry) => [entry.id, entry.text]));
    return sources.every((entry) => now.get(entry.id) === entry.text);
  }

  private async answered(date: string): Promise<boolean> {
    const rows = await this.db.all(
      "SELECT 1 FROM entries JOIN questions ON questions.id = question_id WHERE for_date = ? AND state = 'active' LIMIT 1",
      [date],
    );
    return rows.length > 0;
  }

  /** The newest entry, those that still need their check, last written first, the one most like the newest, and others chosen at random. */
  private pick(entries: Entry[], random: () => number, wanted?: Entry[]): Entry[] {
    const unread = entries.slice(1).filter(waiting).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const first = [...entries.slice(0, 1), ...unread].slice(0, MAX_SOURCES);
    // A question can only see a change or a contradiction between pages that have something in common.
    const like = wanted ?? (entries[0] ? echoes(entries[0], entries, 3).map(({ entry }) => entry).filter((entry) => !first.includes(entry)).slice(0, 1) : []);
    for (const entry of like) if (first.length < MAX_SOURCES && !first.includes(entry)) first.push(entry);
    const others = entries.filter((entry) => !first.includes(entry));
    while (first.length < MAX_SOURCES && others.length > 0) {
      first.push(...others.splice(Math.floor(random() * others.length), 1));
    }
    return first;
  }
}

/** Entries about being in danger are never turned into a question. */
const usable = (entry: Entry) => entry.aiCheck !== 'flagged' && !needsSupport(entry.text);
const waiting = (entry: Entry) => entry.aiCheck === 'waiting';

/** Not if the entry was edited meanwhile: the new words still need their check. */
const mark = (entry: Entry, check: AiCheck): Statement => ({
  sql: "UPDATE entries SET ai_check = ? WHERE id = ? AND text = ? AND ai_check <> 'flagged'",
  params: [check, entry.id, entry.text],
});
const settle = (entry: Entry) => mark(entry, 'settled');

const GAP = '\n[…]\n';
const PART = Math.floor((MAX_ENTRY_CHARS - GAP.length) / 2);

/** The start and the end of a long entry, without half an emoji at the cuts. */
const shorten = (text: string) =>
  text.length <= MAX_ENTRY_CHARS
    ? text
    : text.slice(0, PART).replace(/[\uD800-\uDBFF]$/, '') + GAP + text.slice(-PART).replace(/^[\uDC00-\uDFFF]/, '');
