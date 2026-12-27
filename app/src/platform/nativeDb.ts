import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { Db, SqlValue, Statement } from './db.ts';

/** The iPhone's database file. The plugin switches foreign keys on when it opens. */
export async function openNativeDb(): Promise<Db> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  // After a web view reload the native side can still hold the old connection.
  await sqlite.checkConnectionsConsistency();
  const connection = (await sqlite.isConnection('insight', false)).result
    ? await sqlite.retrieveConnection('insight', false)
    : await sqlite.createConnection('insight', false, 'no-encryption', 1, false);
  await connection.open();

  const batch = async (statements: Statement[]) => {
    await connection.executeSet(statements.map(({ sql, params = [] }) => ({ statement: sql, values: params })), true);
  };
  return {
    batch,
    run: (sql, params) => batch([{ sql, params }]),
    all: async <T>(sql: string, params: SqlValue[] = []) => ((await connection.query(sql, params)).values ?? []) as T[],
  };
}
