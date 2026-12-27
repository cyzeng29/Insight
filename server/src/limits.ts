import type { D1Database } from '@cloudflare/workers-types';
import { Failure } from './errors.ts';

export const LIMITS = {
  /** Every saved entry uses one. */
  question: 8,
  plan: 10,
  /** Groq's free plan allows 100 a day for the whole account. */
  all: 95,
  installsPerAddress: 10,
} as const;

const dayOf = (now: Date) => now.toISOString().slice(0, 10);

function secondsToMidnight(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.ceil((next - now.getTime()) / 1000);
}

/** Counts one use, or fails if the day's limit is reached. The check and the count are one statement. */
export async function countUse(db: D1Database, now: Date, who: string, kind: string, limit: number): Promise<void> {
  const row = await db
    .prepare(
      `INSERT INTO usage (day, who, kind, count) VALUES (?, ?, ?, 1)
       ON CONFLICT (day, who, kind) DO UPDATE SET count = count + 1 WHERE count < ?
       RETURNING count`,
    )
    .bind(dayOf(now), who, kind, limit)
    .first();
  if (!row) throw new Failure('daily_limit', secondsToMidnight(now));
}

export async function giveBack(db: D1Database, now: Date, who: string, kind: string): Promise<void> {
  await db
    .prepare('UPDATE usage SET count = count - 1 WHERE day = ? AND who = ? AND kind = ? AND count > 0')
    .bind(dayOf(now), who, kind)
    .run();
}

export async function forgetOldDays(db: D1Database, now: Date): Promise<void> {
  await db.prepare('DELETE FROM usage WHERE day < ?').bind(dayOf(now)).run();
}

export const today = dayOf;
