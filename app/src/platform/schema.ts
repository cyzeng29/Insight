import type { Db } from './db.ts';

/** One list of statements per version. Never change a released version: add the next one. */
export const VERSIONS: string[][] = [
  [
    `CREATE TABLE questions (
      id TEXT PRIMARY KEY,
      for_date TEXT NOT NULL,
      text TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('active', 'replaced')),
      created_at TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX one_active_question ON questions (for_date) WHERE state = 'active'`,
    `CREATE TABLE entries (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      question_id TEXT REFERENCES questions (id) ON DELETE SET NULL,
      tags TEXT NOT NULL
    )`,
    `CREATE INDEX entries_by_date ON entries (created_at)`,
    `CREATE TABLE question_sources (
      question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
      entry_id TEXT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
      PRIMARY KEY (question_id, entry_id)
    )`,
    `CREATE TABLE drafts (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
  ],
  [
    `CREATE TABLE events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('work', 'life')),
      date TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      time_zone TEXT NOT NULL,
      all_day INTEGER NOT NULL,
      repeat_days TEXT NOT NULL,
      repeat_until TEXT,
      source_text TEXT
    )`,
    `CREATE TABLE event_skips (
      event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      PRIMARY KEY (event_id, date)
    )`,
  ],
  [
    `CREATE TABLE life_items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('bucket', 'resolution')),
      title TEXT NOT NULL,
      estimate_minutes INTEGER,
      target_count INTEGER,
      target_period TEXT CHECK (target_period IN ('week', 'month', 'year')),
      done_on TEXT,
      hidden_until TEXT,
      created_at TEXT NOT NULL
    )`,
    `ALTER TABLE events ADD COLUMN life_item_id TEXT REFERENCES life_items (id) ON DELETE SET NULL`,
    `CREATE TABLE life_progress (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES life_items (id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      amount INTEGER NOT NULL,
      event_id TEXT REFERENCES events (id) ON DELETE SET NULL
    )`,
    `CREATE UNIQUE INDEX one_answer_per_event ON life_progress (event_id, date)`,
  ],
  [
    // The local date on which it was written. It must not change when the phone travels.
    `ALTER TABLE entries ADD COLUMN date TEXT NOT NULL DEFAULT ''`,
    `UPDATE entries SET date = COALESCE(date(created_at, 'localtime'), substr(created_at, 1, 10))`,
    // Whether the AI's safety check is still to come. Entries from before this column are left as they are.
    `ALTER TABLE entries ADD COLUMN ai_check TEXT NOT NULL DEFAULT 'settled'
      CHECK (ai_check IN ('waiting', 'settled', 'flagged'))`,
  ],
  [
    // Lab: things rated from 0 to 10, once a day each.
    `CREATE TABLE measures (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      low TEXT NOT NULL,
      high TEXT NOT NULL,
      better TEXT NOT NULL CHECK (better IN ('high', 'low')),
      slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 6),
      hidden INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE ratings (
      measure_id TEXT NOT NULL REFERENCES measures (id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      value INTEGER NOT NULL CHECK (value BETWEEN 0 AND 10),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (measure_id, date)
    )`,
    `CREATE INDEX ratings_by_date ON ratings (date)`,
  ],
  [
    // Lab: what became of a planned event on one date. `start_time` is when it really began, if it moved.
    `CREATE TABLE lived (
      event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('kept', 'moved', 'slipped')),
      start_time TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (event_id, date)
    )`,
  ],
  [
    // Lab: a sixth thing to rate, only for those who still have the usual five just as they came.
    `INSERT INTO measures (id, name, low, high, better, slot, hidden, created_at)
      SELECT 'focus', 'Focus', 'Scattered', 'Absorbed', 'high', 6, 0, (SELECT MAX(created_at) FROM measures)
      WHERE (SELECT COUNT(*) FROM measures) = 5
        AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'measuresChosen')
        AND NOT EXISTS (SELECT 1 FROM measures WHERE hidden = 1 OR (id, name, low, high, better) NOT IN (VALUES
          ('sleep', 'Sleep', 'Barely slept', 'Slept deeply', 'high'),
          ('stress', 'Stress', 'Calm', 'Stretched thin', 'low'),
          ('energy', 'Energy', 'Empty', 'Full', 'high'),
          ('balance', 'Work-life balance', 'All work', 'Room to live', 'high'),
          ('people', 'People', 'Distant', 'Close', 'high')))`,
  ],
  [
    // Lab: what the user said when an old answer came back. `now_id` is the page that says what changed. Without it, it was still true.
    `CREATE TABLE still_true (
      entry_id TEXT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      now_id TEXT REFERENCES entries (id) ON DELETE CASCADE,
      PRIMARY KEY (entry_id, date)
    )`,
  ],
];

export async function migrate(db: Db, versions: string[][] = VERSIONS): Promise<void> {
  await db.run('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  const [row] = await db.all<{ version: number | null }>('SELECT MAX(version) AS version FROM schema_version');
  for (let version = row?.version ?? 0; version < versions.length; version++) {
    await db.batch([
      ...versions[version]!.map((sql) => ({ sql })),
      { sql: 'INSERT INTO schema_version (version) VALUES (?)', params: [version + 1] },
    ]);
  }
}
