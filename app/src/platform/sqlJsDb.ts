import type { SqlJsStatic } from 'sql.js';
import type { Db, SqlValue, Statement } from './db.ts';

/** Where the whole database is kept between visits. */
export interface Files {
  read(): Promise<Uint8Array | undefined>;
  write(bytes: Uint8Array): Promise<unknown>;
}

/** A database in the browser's memory. Every change also goes to `files`. */
export async function openSqlJsDb(SQL: SqlJsStatic, files: Files): Promise<Db> {
  const sqlite = new SQL.Database(await files.read());
  sqlite.run('PRAGMA foreign_keys = ON');

  const batch = async (statements: Statement[]) => {
    sqlite.run('BEGIN');
    try {
      for (const { sql, params = [] } of statements) sqlite.run(sql, params);
      sqlite.run('COMMIT');
    } catch (error) {
      sqlite.run('ROLLBACK');
      throw error;
    }
    const bytes = sqlite.export();
    // Exporting switches foreign keys off again.
    sqlite.run('PRAGMA foreign_keys = ON');
    await files.write(bytes);
  };
  return {
    batch,
    run: (sql, params) => batch([{ sql, params }]),
    async all<T>(sql: string, params: SqlValue[] = []) {
      const statement = sqlite.prepare(sql, params);
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      statement.free();
      return rows;
    },
  };
}

export async function openFiles(name: string): Promise<Files> {
  const store = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const result = <T>(request: IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const files = (mode: IDBTransactionMode) => store.transaction('files', mode).objectStore('files');
  return {
    read: () => result<Uint8Array | undefined>(files('readonly').get('db')),
    write: (bytes) => result(files('readwrite').put(bytes, 'db')),
  };
}
