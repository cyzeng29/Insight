import type { Db } from '../platform/db.ts';
import { addDays, localDate, type Clock } from './dates.ts';
import type { Settings } from './settings.ts';

interface Day {
  date: string;
  questionId: string;
  /** Null when the user hides it, so that the words never leave the database. */
  text: string | null;
}

/** Keeps the iPhone widget's copy of the question right. See docs/decisions/0004-widget.md. */
export class Widget {
  private readonly db: Db;
  private readonly settings: Settings;
  private readonly clock: Clock;
  private readonly send: (json: string | null) => Promise<void>;
  private last: Promise<unknown> = Promise.resolve();

  constructor(db: Db, settings: Settings, clock: Clock, send: (json: string | null) => Promise<void>) {
    this.db = db;
    this.settings = settings;
    this.clock = clock;
    this.send = send;
  }

  /** One at a time, each reading the database in its turn, so the last one is right. Resolves to false if it failed. */
  update(): Promise<boolean> {
    const turn = this.last.then(async () => {
      try {
        const days = await this.days();
        await this.send(days.length > 0 ? JSON.stringify({ version: 1, days }) : null);
        return true;
      } catch (error) {
        console.error('The widget could not be changed', error);
        return false;
      }
    });
    this.last = turn;
    return turn;
  }

  private async days(): Promise<Day[]> {
    const today = localDate(this.clock());
    const hidden = await this.settings.get('hideWidgetText');
    const support = await this.settings.get('supportDate');
    const rows = await this.db.all<Day>(
      `SELECT for_date AS date, id AS questionId, text FROM questions
       WHERE state = 'active' AND for_date IN (?, ?) ORDER BY for_date`,
      [today, addDays(today, 1)],
    );
    return rows.filter(({ date }) => date !== support).map((day) => (hidden ? { ...day, text: null } : day));
  }
}

/** The question that a widget link is about. Null for any other link, which just opens Today. */
export const linkedQuestion = (url: string): string | null =>
  /^insightplus:\/\/write\?question=([\w-]+)$/.exec(url)?.[1] ?? null;
