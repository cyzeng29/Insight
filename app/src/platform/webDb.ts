import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { Db } from './db.ts';
import { openFiles, openSqlJsDb } from './sqlJsDb.ts';

/** A stand-in for the iPhone's database, for development and tests in a browser. */
export async function openWebDb(): Promise<Db> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  return openSqlJsDb(SQL, await openFiles('insight'));
}
