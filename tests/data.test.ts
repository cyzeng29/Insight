import { beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { Journal } from '../app/src/core/journal.ts';
import { moveOldData } from '../app/src/core/oldData.ts';
import { Settings } from '../app/src/core/settings.ts';
import type { Db } from '../app/src/platform/db.ts';
import { migrate } from '../app/src/platform/schema.ts';
import { clockAt, freshDb, memoryDb, memoryStorage } from './helpers.ts';

const clock = clockAt('2026-12-27T09:00:00');
const old = (id: number, text: string) => ({ id, date: '2026-06-18T20:00:00.000Z', text, tags: ['mood'] });
let db: Db;

beforeEach(async () => {
  db = await freshDb();
});

test('upgrading an up-to-date database changes nothing', async () => {
  await new Journal(db, clock).create({ text: 'keep me' });
  await migrate(db);
  expect(await new Journal(db, clock).list()).toHaveLength(1);
});

test('a failed upgrade leaves nothing half done', async () => {
  const broken = memoryDb();
  await expect(migrate(broken, [['CREATE TABLE a (x TEXT)', 'NOT SQL']])).rejects.toThrow();
  expect(await broken.all("SELECT name FROM sqlite_master WHERE name = 'a'")).toEqual([]);
});

describe('moving data from the first version of the app', () => {
  const storage = () =>
    memoryStorage({
      groq_key: 'gsk_secret',
      insight_theme: 'ocean',
      insight_0123456789abcdef_entries: JSON.stringify([old(1, 'one'), old(2, 'two')]),
      insight_fedcba9876543210_entries: JSON.stringify([old(1, 'other key')]),
    });

  test('copies entries from every key, with dates, and removes the Groq key', async () => {
    const web = storage();
    expect(await moveOldData(db, web)).toBe(3);
    const entries = await new Journal(db, clock).list();
    expect(entries.map((e) => e.text).sort()).toEqual(['one', 'other key', 'two']);
    expect(entries[0]!.createdAt).toBe('2026-06-18T20:00:00.000Z');
    expect(web.getItem('groq_key')).toBeNull();
    expect(web.getItem('insight_0123456789abcdef_entries')).not.toBeNull();
    expect(await new Settings(db).get('theme')).toBe('ocean');
  });

  test('runs once, so a deleted entry does not come back', async () => {
    const web = storage();
    await moveOldData(db, web);
    const journal = new Journal(db, clock);
    await journal.remove((await journal.list())[0]!.id);
    expect(await moveOldData(db, web)).toBe(0);
    expect(await journal.list()).toHaveLength(2);
  });

  test('skips damaged data without losing the rest', async () => {
    const web = storage();
    web.setItem('insight_0123456789abcdef_entries', '{broken');
    expect(await moveOldData(db, web)).toBe(1);
  });
});

describe('export and import', () => {
  test('a full export restores into an empty app', async () => {
    const journal = new Journal(db, clock);
    await journal.create({ text: 'hello' });
    await new Settings(db).set('name', 'Colin');
    const file = await exportData(db, clock);
    const other = await freshDb();
    expect(await importData(other, file)).toMatchObject({ added: 1 });
    expect(await new Journal(other, clock).list()).toEqual(await journal.list());
    expect(await new Settings(other).get('name')).toBe('Colin');
  });

  test('importing twice adds nothing the second time', async () => {
    await new Journal(db, clock).create({ text: 'hello' });
    const file = await exportData(db, clock);
    expect(await importData(db, file)).toMatchObject({ added: 0 });
  });

  test('accepts the first version of the app’s export', async () => {
    expect(await importData(db, JSON.stringify([old(1, 'one'), old(2, 'two')]))).toMatchObject({ added: 2 });
  });

  test('does not carry AI permission to another phone', async () => {
    await new Settings(db).set('aiConsent', true);
    const other = await freshDb();
    await importData(other, await exportData(db, clock));
    expect(await new Settings(other).get('aiConsent')).toBeNull();
  });

  test('keeps today’s question when both sides have one', async () => {
    const add = (target: Db, id: string) =>
      target.run('INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, ?, ?)', [
        id, '2026-12-27', `${id}?`, 'active', '2026-12-27T00:00:00.000Z',
      ]);
    const other = await freshDb();
    await add(db, 'here');
    await add(other, 'there');
    await importData(db, await exportData(other, clock));
    expect(await db.all('SELECT id, state FROM questions ORDER BY id')).toEqual([
      { id: 'here', state: 'active' },
      { id: 'there', state: 'replaced' },
    ]);
  });

  test.each(['nope', '{}', '{"app":"insight","format":99,"tables":{}}', '[{"id":1}]'])(
    'refuses an unknown file and changes nothing: %s',
    async (file) => {
      await expect(importData(db, file)).rejects.toThrow('not an Insight');
      expect(await new Journal(db, clock).list()).toEqual([]);
    },
  );

  test('a bad row stops the whole import', async () => {
    const file = JSON.parse(await exportData(db, clock));
    file.tables.entries = [
      { id: 'a', text: 'good', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', question_id: null, tags: '[]' },
      { id: 'b', text: 42 },
    ];
    await expect(importData(db, JSON.stringify(file))).rejects.toThrow('not an Insight');
    expect(await new Journal(db, clock).list()).toEqual([]);
  });
});

test('deleting everything leaves an empty, working app', async () => {
  const journal = new Journal(db, clock);
  await journal.create({ text: 'private' });
  await journal.saveDraft('new', 'private too');
  await new Settings(db).set('name', 'Colin');
  await deleteEverything(db);
  for (const { name } of await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")) {
    if (name !== 'schema_version') expect(await db.all(`SELECT * FROM ${name}`), name).toEqual([]);
  }
  await migrate(db);
  await journal.create({ text: 'fresh start' });
  expect(await journal.list()).toHaveLength(1);
});
