import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Db, SqlValue, Statement } from '../app/src/platform/db.ts';
import { migrate } from '../app/src/platform/schema.ts';

/** The app's database interface on top of a real SQLite database. */
export function memoryDb(): Db {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  const run = ({ sql, params = [] }: Statement) => {
    sqlite.prepare(sql).run(...(params as SQLInputValue[]));
  };
  return {
    async run(sql: string, params?: SqlValue[]) {
      run({ sql, params });
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return sqlite.prepare(sql).all(...(params as SQLInputValue[])).map((row) => ({ ...row })) as T[];
    },
    async batch(statements: Statement[]) {
      sqlite.exec('BEGIN');
      try {
        statements.forEach(run);
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export async function freshDb(): Promise<Db> {
  const db = memoryDb();
  await migrate(db);
  return db;
}

/** A clock that tests can move. Times are local. */
export function clockAt(iso: string) {
  let now = new Date(iso);
  return Object.assign(() => new Date(now), { set: (next: string) => void (now = new Date(next)) });
}

export function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
}
