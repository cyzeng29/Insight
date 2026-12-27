import type { Db } from './db.ts';

/** One list of statements per version. Never change a released version: add the next one. */
const VERSIONS: string[][] = [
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
