import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { Db } from '../platform/db.ts';
import { openFiles, openSqlJsDb, type Files } from '../platform/sqlJsDb.ts';

/** The browser database of the lab. It needs no .wasm file, and works where a page may not store anything. */
export async function openLabDb(): Promise<Db> {
  return openSqlJsDb(await initSqlJs(), await keep());
}

/** Keeps the data between visits if the browser lets us. Otherwise it lives as long as the page. */
async function keep(): Promise<Files> {
  try {
    const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No answer')), 2000));
    const files = await Promise.race([openFiles('insight-lab'), late]);
    const saved = await Promise.race([files.read(), late]);
    return { read: async () => saved, write: (bytes) => files.write(bytes).catch(() => {}) };
  } catch {
    return { read: async () => undefined, write: async () => {} };
  }
}
