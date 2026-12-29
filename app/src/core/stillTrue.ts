import type { Db } from '../platform/db.ts';
import { needsSupport } from './care.ts';
import { addDays, daysBetween, localDate, type Clock } from './dates.ts';
import type { Entry, Journal } from './journal.ts';
import { mayShow } from './patterns.ts';
import type { PastQuestion, Questions } from './questions.ts';
import { TOP, type Measure, type Rating, type Ratings } from './ratings.ts';
import type { Settings } from './settings.ts';
import { isLoss, isTender, soundsHeavy, stanceOf } from './stance.ts';

/**
 * "Still true?" brings one answer back beside its question, a few weeks later. All of it happens on the phone, and the
 * old answer is never changed. What may come back is decided here, and in stance.ts by its words. When in doubt, nothing does.
 */

/** How old an answer is when it comes back, in days: three to ten weeks. */
const YOUNGEST = 21;
const OLDEST = 70;
/** At most one a week. It waits for a few days, and then goes by itself. */
const WEEK = 7;
const WAITS = 3;
/** What was shown and set aside does not come right back. */
const REST = 28;
/** Quiet after a day with the support card, and for answers from around one. */
const AFTER_SUPPORT = 14;
const AROUND = 7;
/** Not on a heavy day either, or right after one. */
const LATELY = 2;
/** The average of a day's ratings, turned so that 10 is pleasant, below which the day counts as heavy. */
const HEAVY_DAY = 3.5;

/** That an answer was shown. `waiting`: on the card. `changing`: "Not anymore" was pressed, and the page is not saved yet. */
export interface Shown {
  entryId: string;
  on: string;
  state: 'waiting' | 'changing' | 'done';
}

export interface Offer {
  entry: Entry;
  question: string;
  /** The question to write a new answer to. */
  questionId: string;
  /** What was said then, word for word. */
  quote: string;
}

/** "Still true" on that day, or changed: then `nowId` is the page about it. */
export interface Mark {
  entryId: string;
  date: string;
  nowId: string | null;
}

export interface Known {
  today: string;
  /** Every question that was asked, with its answers, newest first. Without those that touch a flagged page. */
  past: PastQuestion[];
  entries: Entry[];
  marks: Mark[];
  shown: Shown[];
  /** Days that were rated as heavy. */
  heavyDays: Set<string>;
  /** The last day of the support card. */
  supportDate: string | null;
  /** Questions with a page that was begun. */
  begun: Set<string>;
}

/** Days whose ratings were mostly on the unpleasant side. One number alone says little. */
export function heavyDays(measures: Measure[], ratings: Rating[]): Set<string> {
  const better = new Map(measures.map((one) => [one.id, one.better]));
  const days = new Map<string, number[]>();
  for (const { date, measureId, value } of ratings) {
    const way = better.get(measureId);
    if (way) days.set(date, [...(days.get(date) ?? []), way === 'high' ? value : TOP - value]);
  }
  return new Set([...days].filter(([, all]) => all.length > 1 && all.reduce((a, b) => a + b, 0) / all.length < HEAVY_DAY).map(([date]) => date));
}

/** Every answer that could come back today, the clearest first. */
export function answersToBringBack({ today, past, entries, marks, heavyDays: heavy, supportDate, begun }: Known): Offer[] {
  const hard = new Set(entries.filter((entry) => !mayShow(entry)).map(({ date }) => date));
  if (supportDate) hard.add(supportDate);
  const since = (date: string) => daysBetween(date, today);
  if ([...hard].some((date) => since(date) <= AFTER_SUPPORT)) return [];
  if ([...heavy].some((date) => since(date) >= 0 && since(date) <= LATELY)) return [];
  if (entries.some(({ date, text }) => since(date) <= LATELY && soundsHeavy(text))) return [];
  // Whoever wrote about a loss since then is not asked whether what was before it is still true.
  const lately = entries.filter(({ date }) => since(date) <= OLDEST + AROUND);
  const loss = lately.filter(({ text }) => isLoss(text)).reduce((last, { date }) => (date > last ? date : last), '');
  const marked = new Set(marks.map(({ entryId }) => entryId));

  const found: (Offer & { strength: number })[] = [];
  for (const { text: question, answers } of past) {
    const [entry] = answers;
    // Answered again since: what is true now is already there.
    if (!entry?.questionId || marked.has(entry.id) || !mayShow(entry)) continue;
    if (answers.some(({ questionId }) => questionId && begun.has(questionId))) continue;
    const age = since(entry.date);
    if (age < YOUNGEST || age > OLDEST) continue;
    // Changed a short while ago: the words are not that old.
    if (since(localDate(new Date(entry.updatedAt))) < YOUNGEST) continue;
    if (loss && entry.date <= addDays(loss, AROUND)) continue;
    if (heavy.has(entry.date) || [...hard].some((date) => Math.abs(daysBetween(date, entry.date)) <= AROUND)) continue;
    if (isTender(question) || needsSupport(question)) continue;
    const stance = stanceOf(entry.text);
    if (stance) found.push({ entry, question, questionId: entry.questionId, ...stance });
  }
  // The older one of two, because it has less time left.
  return found
    .sort((a, b) => b.strength - a.strength || a.entry.date.localeCompare(b.entry.date) || a.entry.id.localeCompare(b.entry.id))
    .map(({ strength: _, ...offer }) => offer);
}

/** The one for today, if any. The one that is on the card stays there, as long as it may. */
export function choose(known: Known): Offer | null {
  const { shown, today } = known;
  const [last] = [...shown].sort((a, b) => b.on.localeCompare(a.on));
  const all = answersToBringBack(known);
  if (last && daysBetween(last.on, today) < WEEK) {
    if (last.state === 'done' || daysBetween(last.on, today) >= WAITS) return null;
    return all.find(({ entry }) => entry.id === last.entryId) ?? null;
  }
  const rests = new Set(shown.filter(({ on }) => daysBetween(on, today) < REST).map(({ entryId }) => entryId));
  return all.find(({ entry }) => !rests.has(entry.id)) ?? null;
}

export class StillTrue {
  private readonly db: Db;
  private readonly journal: Journal;
  private readonly questions: Questions;
  private readonly ratings: Ratings;
  private readonly settings: Settings;
  private readonly clock: Clock;

  constructor(db: Db, journal: Journal, questions: Questions, ratings: Ratings, settings: Settings, clock: Clock) {
    this.db = db;
    this.journal = journal;
    this.questions = questions;
    this.ratings = ratings;
    this.settings = settings;
    this.clock = clock;
  }

  /** The answer to bring back today, or null. It is remembered as shown. Never on a day with the support card. */
  async offer(): Promise<Offer | null> {
    const today = localDate(this.clock());
    const past = await this.questions.past();
    if (past.length === 0) return null;
    const shown = await this.shown();
    // Most days end here, without reading anything.
    const last = shown.find(({ on }) => daysBetween(on, today) < WEEK);
    if (last && (last.state === 'done' || daysBetween(last.on, today) >= WAITS)) return null;
    const drafts = await this.journal.unfinished();
    const found = choose({
      today,
      past,
      entries: await this.journal.list(),
      marks: await this.marks(),
      shown,
      heavyDays: heavyDays(await this.ratings.measures({ hidden: true }), await this.ratings.between(addDays(today, -OLDEST), today)),
      supportDate: await this.settings.get('supportDate'),
      begun: new Set(drafts.flatMap(({ questionId }) => questionId ?? [])),
    });
    // A page that was closed again without a word leaves the question open.
    if (found && !(last?.entryId === found.entry.id && last.state === 'waiting')) await this.note(found.entry.id, 'waiting');
    return found;
  }

  /** Keeps a quiet mark with the date. Resolves to a way back. */
  async keep({ entry }: Offer): Promise<() => Promise<void>> {
    const date = localDate(this.clock());
    await this.db.run('INSERT OR REPLACE INTO still_true (entry_id, date, now_id) VALUES (?, ?, NULL)', [entry.id, date]);
    await this.note(entry.id, 'done');
    return async () => {
      await this.db.run('DELETE FROM still_true WHERE entry_id = ? AND date = ? AND now_id IS NULL', [entry.id, date]);
      await this.note(entry.id, 'waiting');
    };
  }

  /** "Not now": gone for this time. Nothing is kept with the entry. */
  async leave({ entry }: Offer): Promise<() => Promise<void>> {
    await this.note(entry.id, 'done');
    return () => this.note(entry.id, 'waiting');
  }

  /** "Not anymore": the next page saved to this question says what changed. */
  change = ({ entry }: Offer): Promise<void> => this.note(entry.id, 'changing');

  /** The old answer that a page to this question is about, if "Not anymore" led to it. */
  async changing(questionId: string): Promise<Entry | null> {
    const open = (await this.shown()).find(({ state }) => state === 'changing');
    const entry = open ? await this.journal.get(open.entryId) : null;
    return entry?.questionId === questionId ? entry : null;
  }

  /** The page about what changed is saved. */
  async changed(old: Entry, now: Entry): Promise<void> {
    await this.db.run('INSERT OR REPLACE INTO still_true (entry_id, date, now_id) VALUES (?, ?, ?)', [old.id, now.date, now.id]);
    await this.note(old.id, 'done');
  }

  /** Every mark, or those of some entries, the newest first. */
  async marks(entryIds?: string[]): Promise<Mark[]> {
    const all = await this.db.all<Mark>('SELECT entry_id AS entryId, date, now_id AS nowId FROM still_true ORDER BY date DESC, rowid DESC');
    return entryIds ? all.filter(({ entryId }) => entryIds.includes(entryId)) : all;
  }

  private shown = async (): Promise<Shown[]> => (await this.settings.get('stillShown')) ?? [];

  /** The day it was first shown stays, so that a week is a week. */
  private async note(entryId: string, state: Shown['state']): Promise<void> {
    const today = localDate(this.clock());
    const shown = await this.shown();
    const first = shown.find((one) => one.entryId === entryId && daysBetween(one.on, today) < REST)?.on ?? today;
    const others = shown.filter((one) => one.entryId !== entryId && daysBetween(one.on, today) < REST);
    await this.settings.set('stillShown', [{ entryId, on: first, state }, ...others]);
  }
}
