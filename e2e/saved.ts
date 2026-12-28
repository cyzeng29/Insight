import type { Page } from '@playwright/test';
import initSqlJs from 'sql.js';
import { stored } from './helpers.ts';

/** A copy of the saved database. */
async function saved(page: Page) {
  await stored(page);
  const bytes = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const open = indexedDB.open('insight');
        open.onsuccess = () => {
          const read = open.result.transaction('files').objectStore('files').get('db');
          read.onsuccess = () => (open.result.close(), resolve([...(read.result as Uint8Array)]));
        };
      }),
  );
  const SQL = await initSqlJs();
  return new SQL.Database(new Uint8Array(bytes));
}

/** The first number that a query finds in what is saved. */
export const ask = async (page: Page, sql: string) => Number((await saved(page)).exec(sql)[0]?.values[0]?.[0]);

/** Changes the saved database behind the app's back, and starts the app again. */
export async function change(page: Page, sql: string) {
  const db = await saved(page);
  db.exec(sql);
  await page.evaluate(
    (next) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('insight');
        open.onsuccess = () => {
          const turn = open.result.transaction('files', 'readwrite');
          turn.objectStore('files').put(new Uint8Array(next), 'db');
          turn.oncomplete = () => (open.result.close(), resolve());
        };
      }),
    [...db.export()],
  );
  await page.reload();
}

export const addEntry = (id: string, date: string, text: string, aiCheck = 'settled') =>
  `INSERT INTO entries (id, text, date, created_at, updated_at, question_id, tags, ai_check) VALUES ('${id}', '${text}', '${date}', '${date}T17:00:00.000Z', '${date}T17:00:00.000Z', NULL, '[]', '${aiCheck}');`;
export const addMeasure = (id: string, name: string, better: string, slot: number) =>
  `INSERT OR IGNORE INTO measures (id, name, low, high, better, slot, hidden, created_at) VALUES ('${id}', '${name}', 'Low end', 'High end', '${better}', ${slot}, 0, '2026-12-01T12:00:00.000Z');`;
export const addRating = (id: string, date: string, value: number) =>
  `INSERT INTO ratings (measure_id, date, value, updated_at) VALUES ('${id}', '${date}', ${value}, '${date}T17:00:00.000Z');`;
