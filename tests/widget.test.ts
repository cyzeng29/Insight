import { beforeEach, describe, expect, test, vi } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { Journal } from '../app/src/core/journal.ts';
import { Settings } from '../app/src/core/settings.ts';
import { linkedQuestion, Widget } from '../app/src/core/widget.ts';
import type { Db } from '../app/src/platform/db.ts';
import { clockAt, freshDb } from './helpers.ts';

const TODAY = '2026-12-27';
const TOMORROW = '2026-12-28';
const clock = clockAt(`${TODAY}T09:00:00`);
let db: Db;
let settings: Settings;
let sent: (string | null)[];
let widget: Widget;

const add = (id: string, date: string, state: 'active' | 'replaced' = 'active', to = db) =>
  to.run('INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, ?, ?)', [
    id, date, `${id}?`, state, '2026-12-27T14:00:00.000Z',
  ]);
const shown = async () => {
  expect(await widget.update()).toBe(true);
  const last = sent.at(-1)!;
  return last === null ? null : (JSON.parse(last) as { version: number; days: unknown[] });
};

beforeEach(async () => {
  clock.set(`${TODAY}T09:00:00`);
  db = await freshDb();
  settings = new Settings(db);
  sent = [];
  widget = new Widget(db, settings, clock, async (json) => void sent.push(json));
});

describe('what the widget gets', () => {
  test('today and tomorrow, oldest first, and no other day', async () => {
    await add('tomorrow', TOMORROW);
    await add('yesterday', '2026-12-26');
    await add('today', TODAY);
    await add('later', '2026-12-29');
    expect(await shown()).toEqual({
      version: 1,
      days: [
        { date: TODAY, questionId: 'today', text: 'today?' },
        { date: TOMORROW, questionId: 'tomorrow', text: 'tomorrow?' },
      ],
    });
  });

  test('nothing when there is no question', async () => {
    await add('yesterday', '2026-12-26');
    expect(await shown()).toBeNull();
  });

  test('the new question after one is replaced', async () => {
    await add('first', TODAY, 'replaced');
    await add('second', TODAY);
    expect((await shown())!.days).toEqual([{ date: TODAY, questionId: 'second', text: 'second?' }]);
  });

  test('no words when the user hides them, and the words again after', async () => {
    await add('today', TODAY);
    await settings.set('hideWidgetText', true);
    expect((await shown())!.days).toEqual([{ date: TODAY, questionId: 'today', text: null }]);
    await settings.set('hideWidgetText', false);
    expect((await shown())!.days).toEqual([{ date: TODAY, questionId: 'today', text: 'today?' }]);
  });

  test('nothing for a support day, and no trace of why', async () => {
    await add('today', TODAY);
    await settings.set('supportDate', TODAY);
    expect(await shown()).toBeNull();
    await add('tomorrow', TOMORROW);
    expect((await shown())!.days).toEqual([{ date: TOMORROW, questionId: 'tomorrow', text: 'tomorrow?' }]);
    clock.set(`${TOMORROW}T00:00:00`);
    expect((await shown())!.days).toHaveLength(1);
  });

  test('moves on at midnight, and back when a flight makes it yesterday again', async () => {
    await add('today', TODAY);
    await add('tomorrow', TOMORROW);
    clock.set(`${TODAY}T23:59:59`);
    expect((await shown())!.days).toHaveLength(2);
    clock.set(`${TOMORROW}T00:00:00`);
    expect((await shown())!.days).toMatchObject([{ questionId: 'tomorrow' }]);
    clock.set(`${TODAY}T21:00:00`);
    expect((await shown())!.days).toMatchObject([{ questionId: 'today' }, { questionId: 'tomorrow' }]);
  });

  test('a prepared question goes with the entry it came from', async () => {
    const journal = new Journal(db, clock);
    const entry = await journal.create({ text: 'one' });
    await add('today', TODAY);
    await add('tomorrow', TOMORROW);
    for (const id of ['today', 'tomorrow']) {
      await db.run('INSERT INTO question_sources (question_id, entry_id) VALUES (?, ?)', [id, entry.id]);
    }
    await journal.remove(entry.id);
    expect((await shown())!.days).toMatchObject([{ questionId: 'today' }]);
  });

  test('nothing after everything is deleted', async () => {
    await add('today', TODAY);
    expect(await shown()).not.toBeNull();
    await deleteEverything(db);
    expect(await shown()).toBeNull();
  });

  test('a hidden question stays hidden after an import', async () => {
    await add('today', TODAY);
    await settings.set('hideWidgetText', true);
    const file = await exportData(db, clock);
    db = await freshDb();
    settings = new Settings(db);
    widget = new Widget(db, settings, clock, async (json) => void sent.push(json));
    await importData(db, file);
    expect((await shown())!.days).toEqual([{ date: TODAY, questionId: 'today', text: null }]);
  });
});

describe('updates', () => {
  test('run in order, and the last one has the last state', async () => {
    const waiting: (() => void)[] = [];
    widget = new Widget(db, settings, clock, async (json) => {
      await new Promise<void>((done) => waiting.push(done));
      sent.push(json);
    });
    await add('today', TODAY);
    const first = widget.update();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    const second = widget.update();
    await deleteEverything(db);
    // The second must not start while the first is still writing.
    await new Promise((done) => setTimeout(done, 20));
    expect(waiting).toHaveLength(1);
    waiting[0]!();
    await first;
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting[1]!();
    await second;
    expect(sent.map((json) => json !== null)).toEqual([true, false]);
  });

  test('say when they fail, and the next one still runs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    widget = new Widget(db, settings, clock, async (json) => {
      if (broken) throw new Error('no app group');
      sent.push(json);
    });
    expect(await widget.update()).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
    broken = false;
    expect(await shown()).toBeNull();
  });
});

test('only a well-formed link names a question', () => {
  expect(linkedQuestion('insightplus://write?question=8c0f-AB_1')).toBe('8c0f-AB_1');
  for (const url of [
    'insightplus://today',
    'insightplus://write',
    'insightplus://write?question=',
    'insightplus://write?question=a&question=b',
    "insightplus://write?question=a'--",
    'https://write?question=a',
    ' insightplus://write?question=a',
  ]) {
    expect(linkedQuestion(url), url).toBeNull();
  }
});
