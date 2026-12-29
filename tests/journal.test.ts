import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { exportData, importData } from '../app/src/core/backup.ts';
import { entryDate, Journal } from '../app/src/core/journal.ts';
import type { Db } from '../app/src/platform/db.ts';
import { clockAt, freshDb } from './helpers.ts';

let db: Db;
let journal: Journal;
const clock = clockAt('2026-12-27T21:00:00');

beforeEach(async () => {
  clock.set('2026-12-27T21:00:00');
  db = await freshDb();
  journal = new Journal(db, clock);
});

describe('journal', () => {
  test('saves an entry of any length and reads it back', async () => {
    const saved = await journal.create({ text: ' Ok. ' });
    expect(await journal.get(saved.id)).toMatchObject({ text: 'Ok.', questionId: null });
  });

  test('refuses an entry with no text', async () => {
    await expect(journal.create({ text: '  \n ' })).rejects.toThrow('empty');
  });

  test('lists the newest entry first', async () => {
    await journal.create({ text: 'first' });
    clock.set('2026-12-28T09:00:00');
    await journal.create({ text: 'second' });
    expect((await journal.list()).map((e) => e.text)).toEqual(['second', 'first']);
  });

  test('editing keeps the original date', async () => {
    const saved = await journal.create({ text: 'before' });
    clock.set('2026-12-30T09:00:00');
    await journal.update(saved.id, 'after');
    expect(await journal.get(saved.id)).toMatchObject({ text: 'after', createdAt: saved.createdAt });
  });

  test('deleting removes only that entry', async () => {
    const a = await journal.create({ text: 'a' });
    await journal.create({ text: 'b' });
    await journal.remove(a.id);
    expect((await journal.list()).map((e) => e.text)).toEqual(['b']);
  });

  test('tags are worked out from whole words', async () => {
    const work = await journal.create({ text: 'Big meeting with my boss' });
    const none = await journal.create({ text: 'I ate a momentous sandwich' });
    expect(work.tags).toEqual(['work']);
    expect(none.tags).toEqual(['reflection']);
  });

  test('a draft survives, one per place, and saving the entry clears it', async () => {
    await journal.saveDraft('new', 'half a thought');
    await journal.saveDraft('new', 'half a thought, longer');
    expect(await new Journal(db, clock).draft('new')).toBe('half a thought, longer');
    await journal.create({ text: 'done', draftKey: 'new' });
    expect(await journal.draft('new')).toBe('');
  });

  test('deleting an entry also deletes its unsaved edit', async () => {
    const saved = await journal.create({ text: 'a' });
    await journal.saveDraft(`entry:${saved.id}`, 'edited');
    await journal.remove(saved.id);
    expect(await journal.draft(`entry:${saved.id}`)).toBe('');
  });

  test('counts nights in a row, allowing today to be unwritten', async () => {
    for (const day of ['24', '25', '26']) {
      clock.set(`2026-12-${day}T22:00:00`);
      await journal.create({ text: `day ${day}` });
    }
    clock.set('2026-12-27T08:00:00');
    expect(await journal.streak()).toBe(3);
    clock.set('2026-12-28T08:00:00');
    expect(await journal.streak()).toBe(0);
  });
});

describe('when the phone travels', () => {
  const home = process.env.TZ;
  beforeEach(() => void (process.env.TZ = 'America/Detroit'));
  afterEach(() => {
    if (home === undefined) delete process.env.TZ;
    else process.env.TZ = home;
  });

  test('an entry keeps its date, also after export and import', async () => {
    clock.set('2026-12-27T22:00:00');
    const entry = await journal.create({ text: 'Last night before the flight.' });
    expect(entryDate(entry)).toBe('2026-12-27');
    process.env.TZ = 'Europe/London';
    expect(entryDate((await journal.get(entry.id))!)).toBe('2026-12-27');
    const other = await freshDb();
    await importData(other, await exportData(db, clock));
    expect(await new Journal(other, clock).list()).toEqual(await journal.list());
  });

  test('the streak stays', async () => {
    for (const day of ['26', '27']) {
      clock.set(`2026-12-${day}T22:00:00`);
      await journal.create({ text: day });
    }
    process.env.TZ = 'Asia/Tokyo';
    clock.set('2026-12-28T20:00:00');
    expect(await journal.streak()).toBe(2);
  });
});
