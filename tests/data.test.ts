import { beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { localDate } from '../app/src/core/dates.ts';
import { Journal } from '../app/src/core/journal.ts';
import { moveOldData } from '../app/src/core/oldData.ts';
import { Ratings } from '../app/src/core/ratings.ts';
import { PORTABLE_SETTINGS, Settings, type SettingKey, type SettingValues } from '../app/src/core/settings.ts';
import type { Db } from '../app/src/platform/db.ts';
import { migrate, VERSIONS } from '../app/src/platform/schema.ts';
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

test('entries from before dates were stored get the date they were written on', async () => {
  const older = memoryDb();
  await migrate(older, VERSIONS.slice(0, 3));
  const at = new Date('2026-06-18T23:30:00');
  await older.run("INSERT INTO entries (id, text, created_at, updated_at, tags) VALUES ('a', 'old', ?, ?, '[]')", [at.toISOString(), at.toISOString()]);
  await migrate(older);
  expect(await new Journal(older, clock).get('a')).toMatchObject({
    text: 'old', date: '2026-06-18', createdAt: at.toISOString(), aiCheck: 'settled',
  });
});

test('a phone in use gets the ratings, and the app from before them still opens its journal', async () => {
  const phone = memoryDb();
  const before = VERSIONS.slice(0, 4);
  await migrate(phone, before);
  const entry = await new Journal(phone, clock).create({ text: 'keep me' });
  await migrate(phone);
  const ratings = new Ratings(phone, clock);
  await ratings.measures();
  await ratings.rate('sleep', '2026-12-27', 7);
  await migrate(phone, before);
  expect(await new Journal(phone, clock).list()).toEqual([entry]);
  await migrate(phone);
  expect(await ratings.between()).toHaveLength(1);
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
    expect(entries[0]).toMatchObject({ createdAt: '2026-06-18T20:00:00.000Z', date: localDate(new Date('2026-06-18T20:00:00.000Z')) });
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

  test('an entry keeps the result of its safety check', async () => {
    const journal = new Journal(db, clock);
    for (const text of ['waiting', 'settled', 'flagged']) {
      await db.run('UPDATE entries SET ai_check = ? WHERE id = ?', [text, (await journal.create({ text })).id]);
    }
    const other = await freshDb();
    await importData(other, await exportData(db, clock));
    for (const entry of await new Journal(other, clock).list()) expect(entry.aiCheck).toBe(entry.text);
  });

  test('an export from before dates and checks were stored still imports', async () => {
    const entry = await new Journal(db, clock).create({ text: 'hello' });
    const file = JSON.parse(await exportData(db, clock));
    delete file.tables.entries[0].date;
    delete file.tables.entries[0].ai_check;
    const other = await freshDb();
    await importData(other, JSON.stringify(file));
    expect(await new Journal(other, clock).get(entry.id)).toEqual({ ...entry, aiCheck: 'settled' });
  });

  test.each([
    ['a resolution without a goal', 'life_items', {
      id: 'x', type: 'resolution', title: 'Read', estimate_minutes: null, target_count: null, target_period: null,
      done_on: null, hidden_until: null, created_at: '2026-12-01T00:00:00.000Z',
    }],
    ['a name that is not text', 'settings', { key: 'name', value: '{"first":"Ana"}' }],
    ['an unknown theme', 'settings', { key: 'theme', value: '"neon"' }],
    ['a life goal in words', 'settings', { key: 'lifeGoal', value: '"30"' }],
  ])('refuses %s', async (_name, table, row) => {
    const file = JSON.parse(await exportData(db, clock));
    file.tables[table].push(row);
    await expect(importData(db, JSON.stringify(file))).rejects.toThrow('not an Insight');
  });

  test('carries every setting that belongs to the user', async () => {
    const values: Partial<Record<SettingKey, unknown>> = { name: 'Ana', theme: 'beach', dayView: 'list', lifeGoal: 45, hideWidgetText: true } as object;
    for (const key of PORTABLE_SETTINGS) await new Settings(db).set(key, values[key] as SettingValues[typeof key]);
    const other = await freshDb();
    await importData(other, await exportData(db, clock));
    for (const key of PORTABLE_SETTINGS) expect(await new Settings(other).get(key), key).toEqual(values[key]);
  });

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
