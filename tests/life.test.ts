import { beforeEach, describe, expect, test } from 'vitest';
import { exportData, importData } from '../app/src/core/backup.ts';
import { Events } from '../app/src/core/events.ts';
import { Life, pastWeeks, type LifeInput } from '../app/src/core/life.ts';
import { checkPlan } from '../app/src/core/plan.ts';
import { readPlans } from '../app/src/core/planWords.ts';
import { place } from '../app/src/core/place.ts';
import type { EventInput } from '../app/src/core/schedule.ts';
import type { Db } from '../app/src/platform/db.ts';
import { suggest } from '../app/src/core/suggest.ts';
import { clockAt, freshDb } from './helpers.ts';

const clock = clockAt('2026-12-30T12:00:00'); // a Wednesday
const run: LifeInput = { type: 'resolution', title: 'Run', estimateMinutes: 45, target: { count: 2, period: 'week' } };
const pottery: LifeInput = { type: 'bucket', title: 'Pottery class', estimateMinutes: 120, target: null };
const event = (over: Partial<EventInput>): EventInput => ({
  title: 'Run', kind: 'life', date: '2026-12-29', startTime: '07:00', endTime: '07:45', allDay: false,
  repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, ...over,
});
let db: Db;
let events: Events;
let life: Life;

beforeEach(async () => {
  clock.set('2026-12-30T12:00:00');
  db = await freshDb();
  events = new Events(db);
  life = new Life(db, events, clock);
});

test('saves, changes and deletes items', async () => {
  const id = await life.add(pottery);
  expect(await life.get(id)).toMatchObject({ ...pottery, doneOn: null, plannedFor: null });
  await life.change(id, { ...pottery, title: 'Wheel throwing' });
  expect((await life.get(id))!.title).toBe('Wheel throwing');
  await life.remove(id);
  expect(await life.list()).toEqual([]);
});

test.each([
  [{ ...pottery, title: ' ' }],
  [{ ...run, target: { count: 0, period: 'week' as const } }],
  [{ ...run, target: null }],
  [{ ...pottery, estimateMinutes: 0 }],
])('refuses %j', async (input) => {
  await expect(life.add(input)).rejects.toThrow();
});

describe('bucket list', () => {
  test('goes from someday to planned to done, and back', async () => {
    const id = await life.add(pottery);
    const [planned] = await events.add([event({ title: 'Pottery', date: '2027-01-02', lifeItemId: id })]);
    expect((await life.get(id))!.plannedFor).toBe('2027-01-02');
    await life.setDone(id, true);
    expect((await life.get(id))!.doneOn).toBe('2026-12-30');
    await life.setDone(id, false);
    await events.remove([planned!]);
    expect(await life.get(id)).toMatchObject({ doneOn: null, plannedFor: null });
  });

  test('is planned however far ahead that is, and not suggested again', async () => {
    const id = await life.add(pottery);
    await events.add([event({ date: '2027-06-20', lifeItemId: id })]);
    expect((await life.get(id))!.plannedFor).toBe('2027-06-20');
    expect(suggest(await life.list(), [], '2026-12-30', 540)).toBeNull();
    await events.add([event({ date: '2027-05-03', repeatDays: ['mon'], lifeItemId: id })]);
    expect((await life.get(id))!.plannedFor).toBe('2027-05-03');
  });

  test('deleting an item keeps its event', async () => {
    const id = await life.add(pottery);
    const [planned] = await events.add([event({ lifeItemId: id })]);
    await life.remove(id);
    expect((await events.get(planned!))!.lifeItemId).toBeNull();
  });
});

describe('resolutions', () => {
  test('progress counts for this week only, and can be undone', async () => {
    const id = await life.add(run);
    clock.set('2026-12-27T12:00:00');
    await life.record(id);
    clock.set('2026-12-30T12:00:00');
    expect((await life.get(id))!.progress).toBe(0);
    const undo = await life.record(id);
    await life.record(id);
    expect((await life.get(id))!.progress).toBe(2);
    await undo();
    expect((await life.get(id))!.progress).toBe(1);
  });

  test('a year is counted from January 1', async () => {
    const id = await life.add({ ...run, title: 'Books', target: { count: 24, period: 'year' } });
    await life.record(id);
    expect((await life.get(id))!.progress).toBe(1);
    clock.set('2027-01-01T00:30:00');
    expect((await life.get(id))!.progress).toBe(0);
  });
});

describe('asking whether it happened', () => {
  test('asks after the event has ended, not before', async () => {
    const id = await life.add(run);
    await events.add([event({ date: '2026-12-30', startTime: '11:30', endTime: '12:30', lifeItemId: id })]);
    expect(await life.waiting()).toEqual([]);
    clock.set('2026-12-30T12:31:00');
    expect(await life.waiting()).toMatchObject([{ itemId: id, title: 'Run', date: '2026-12-30' }]);
    expect((await life.get(id))!.progress).toBe(0);
  });

  test('yes counts once, no counts nothing, and neither is asked again', async () => {
    const id = await life.add(run);
    await events.add([event({ repeatDays: ['mon', 'tue'], date: '2026-12-28', lifeItemId: id })]);
    const [first, second] = await life.waiting();
    await life.answer(first!, true);
    await life.answer(first!, true);
    await life.answer(second!, false);
    expect(await life.waiting()).toEqual([]);
    expect((await life.get(id))!.progress).toBe(1);
  });

  test('yes finishes a bucket list item, on the day it happened', async () => {
    const id = await life.add(pottery);
    await events.add([event({ lifeItemId: id })]);
    const [question] = await life.waiting();
    await life.answer(question!, true);
    expect((await life.get(id))!.doneOn).toBe('2026-12-29');
  });

  test('an answer can be taken back', async () => {
    const wish = await life.add(pottery);
    await events.add([event({ lifeItemId: wish })]);
    const [question] = await life.waiting();
    const undo = await life.answer(question!, true);
    const undoAgain = await life.answer(question!, true);
    await undoAgain();
    expect((await life.get(wish))!.doneOn).toBe('2026-12-29');
    await undo();
    expect((await life.get(wish))!.doneOn).toBeNull();
    expect(await life.waiting()).toEqual([question]);
  });

  describe('after an answered event is changed', () => {
    const change = async (happened: boolean, over: Partial<EventInput>, repeatDays: EventInput['repeatDays'] = ['tue']) => {
      const id = await life.add(run);
      const planned = event({ repeatDays, lifeItemId: id });
      const [eventId] = await events.add([planned]);
      await life.answer((await life.waiting())[0]!, happened);
      if (repeatDays.length > 0) await events.changeOne(eventId!, planned.date, { ...planned, ...over });
      else await events.change(eventId!, { ...planned, ...over });
      return { waiting: (await life.waiting()).map((one) => one.date), progress: (await life.get(id))!.progress };
    };

    test.each([
      ['one date of a repeat', ['tue' as const]],
      ['a single event', []],
    ])('%s does not ask or count again', async (_name, repeatDays) => {
      expect(await change(true, { endTime: '08:30' }, repeatDays)).toEqual({ waiting: [], progress: 1 });
      expect(await change(false, { endTime: '08:30' }, repeatDays)).toEqual({ waiting: [], progress: 0 });
      expect(await change(true, { date: '2026-12-28' }, repeatDays)).toEqual({ waiting: [], progress: 1 });
    });

    test('something that did not happen, and was moved, is asked about again', async () => {
      expect(await change(false, { date: '2026-12-30' })).toEqual({ waiting: ['2026-12-30'], progress: 0 });
    });
  });

  test('asks only about the last three days', async () => {
    const id = await life.add(run);
    await events.add([event({ date: '2026-12-26', lifeItemId: id }), event({ date: '2026-12-27', lifeItemId: id })]);
    clock.set('2026-12-30T21:00:00');
    expect((await life.waiting()).map(({ date }) => date)).toEqual(['2026-12-27']);
  });
});

test('a plan can add an event and its resolution together, and undo both', async () => {
  const drafts = checkPlan(
    [{
      title: 'Go for a run', kind: 'life', sourceText: 'run on Saturday at 9', date: '2027-01-02', weekday: 'sat', startTime: '09:00', endTime: null,
      allDay: false, repeatDays: [], repeatUntil: null, resolution: { title: 'Run', targetCount: 2, targetPeriod: 'week' }, unclear: [],
    }],
    'run on Saturday at 9, every week from now on',
    '2026-12-30',
  );
  const undo = await place(db, clock, drafts);
  const [item] = await life.list();
  expect(item).toMatchObject({ type: 'resolution', title: 'Run', target: { count: 2, period: 'week' }, plannedFor: '2027-01-02' });
  await undo();
  expect(await life.list()).toEqual([]);
  expect(await events.list()).toEqual([]);

  await place(db, clock, drafts.map((draft) => ({ ...draft, resolution: null })));
  expect(await life.list()).toEqual([]);
  expect(await events.list()).toHaveLength(1);
});

test('"someday" in a message goes to Someday, and undo takes it back', async () => {
  const text = 'I want to learn to bake bread someday';
  const drafts = checkPlan(readPlans(text, '2026-12-30'), text, '2026-12-30');
  const undo = await place(db, clock, drafts);
  expect(await life.list()).toMatchObject([{ type: 'bucket', title: 'Learn to bake bread' }]);
  expect(await events.list()).toEqual([]);
  await undo();
  expect(await life.list()).toEqual([]);
});

test('a planned run counts for the resolution “Run”, and work with the same name does not', async () => {
  const id = await life.add(run);
  await life.add(pottery);
  const text = 'run today from 9 to 9:30 am';
  await place(db, clock, checkPlan(readPlans(text, '2026-12-30'), text, '2026-12-30'));
  expect(await events.list()).toMatchObject([{ title: 'Run', lifeItemId: id }]);
  const [draft] = checkPlan(readPlans(text, '2026-12-30'), text, '2026-12-30');
  await place(db, clock, [{ ...draft!, input: { ...draft!.input, kind: 'work' } }, { ...draft!, input: { ...draft!.input, title: 'Running shoes' } }]);
  expect((await events.list()).filter(({ lifeItemId }) => lifeItemId)).toHaveLength(1);
});

test('Life survives export and import', async () => {
  const id = await life.add(run);
  await events.add([event({ lifeItemId: id })]);
  await life.record(id);
  const other = await freshDb();
  await importData(other, await exportData(db, clock));
  expect(await new Life(other, new Events(other), clock).list()).toEqual(await life.list());
});

test('a weekly resolution remembers its last eight weeks', async () => {
  const id = await life.add(run);
  await life.record(id);
  await life.record(id);
  clock.set('2027-01-06T10:00:00');
  await life.record(id);
  expect((await life.get(id))!.history).toEqual([0, 0, 0, 0, 0, 0, 2, 1]);
});

describe('correcting a number', () => {
  test('goes up and down, and back again', async () => {
    const id = await life.add(run);
    const number = async () => (await life.get(id))!.progress;
    const undo = await life.setCount(id, 3);
    expect(await number()).toBe(3);
    await life.record(id);
    const undoLess = await life.setCount(id, 1);
    expect(await number()).toBe(1);
    await undoLess();
    expect(await number()).toBe(4);
    await life.setCount(id, 3);
    await undo();
    expect(await number()).toBe(0);
    await expect(life.setCount(id, -1)).rejects.toThrow();
    await expect(life.setCount(await life.add(pottery), 1)).rejects.toThrow();
  });

  test('leaves other weeks alone, and an answer becomes a no that is not asked again', async () => {
    const id = await life.add(run);
    clock.set('2026-12-22T12:00:00');
    await life.record(id);
    clock.set('2026-12-30T12:00:00');
    await events.add([event({ lifeItemId: id })]);
    const [asked] = await life.waiting();
    await life.answer(asked!, true);
    const undo = await life.setCount(id, 0);
    expect(await life.get(id)).toMatchObject({ progress: 0, history: [0, 0, 0, 0, 0, 0, 1, 0] });
    expect(await life.waiting()).toEqual([]);
    await undo();
    expect((await life.get(id))!.progress).toBe(1);
  });

  test('knows the weeks before, from the first one that counts', async () => {
    const id = await life.add(run);
    const item = (await life.get(id))!;
    expect(pastWeeks({ ...item, history: [0, 0, 0, 0, 0, 0, 0, 1] }, '2026-12-30')).toEqual([]);
    expect(pastWeeks({ ...item, since: '2026-12-14', history: [0, 0, 0, 0, 0, 0, 1, 0] }, '2026-12-30')).toEqual([0, 1]);
    expect(pastWeeks({ ...item, history: [0, 0, 0, 0, 2, 0, 1, 0] }, '2026-12-30')).toEqual([2, 0, 1]);
  });
});
