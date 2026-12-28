import { beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { Events } from '../app/src/core/events.ts';
import { Life } from '../app/src/core/life.ts';
import { countAnswers, countLine, Lived, livedSpan, mayClose, movedStart, passed, ringLine, type Answer } from '../app/src/core/lived.ts';
import { dayPlan, type EventInput, type Occurrence } from '../app/src/core/schedule.ts';
import type { Db } from '../app/src/platform/db.ts';
import { migrate, VERSIONS } from '../app/src/platform/schema.ts';
import { clockAt, freshDb, memoryDb } from './helpers.ts';

const TODAY = '2026-12-27';
const clock = clockAt(`${TODAY}T21:00:00`);
const input = (title: string, startTime: string, endTime: string | null, lifeItemId: string | null = null): EventInput => ({
  title, kind: lifeItemId ? 'life' : 'work', date: TODAY, startTime, endTime, allDay: false, repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId,
});
let db: Db;
let events: Events;
let lived: Lived;
beforeEach(async () => {
  db = await freshDb();
  events = new Events(db);
  lived = new Lived(db, clock);
});
const plan = async () => dayPlan(await events.between(TODAY, TODAY), TODAY);

describe('answers', () => {
  test('are kept by event and date, change, and are taken back', async () => {
    await events.add([input('Lecture', '09:00', '10:30')]);
    const one = (await plan()).blocks[0]!;
    await lived.set(one, { state: 'moved', start: 615 });
    expect(await lived.on(TODAY)).toEqual(new Map([[one.eventId, { state: 'moved', start: 615 }]]));
    await lived.set(one, { state: 'kept', start: null });
    expect((await lived.on(TODAY)).get(one.eventId)).toEqual({ state: 'kept', start: null });
    expect(await lived.on('2026-12-26')).toEqual(new Map());
    await lived.set(one, null);
    expect((await lived.on(TODAY)).size).toBe(0);
  });

  test('about something from Life count there, once, and "Did it happen?" is not asked again', async () => {
    const life = new Life(db, events, clock);
    const bowl = await life.add({ type: 'bucket', title: 'Bowl', estimateMinutes: 60, target: null });
    const run = await life.add({ type: 'resolution', title: 'Run', estimateMinutes: 45, target: { count: 2, period: 'week' } });
    await events.add([input('Bowl', '10:00', '11:00', bowl), input('Run', '12:00', '13:00', run)]);
    const [a, b] = (await plan()).blocks;
    expect(await life.waiting()).toHaveLength(2);
    await lived.set(a!, { state: 'kept', start: null });
    await lived.set(b!, { state: 'kept', start: null });
    await lived.set(b!, { state: 'moved', start: 900 });
    expect(await life.waiting()).toEqual([]);
    expect((await life.get(run))!.progress).toBe(1);
    expect((await life.get(bowl))!.doneOn).toBe(TODAY);
    await lived.set(a!, { state: 'slipped', start: null });
    await lived.set(b!, null);
    expect((await life.get(bowl))!.doneOn).toBeNull();
    expect((await life.get(run))!.progress).toBe(0);
    expect(await life.waiting()).toHaveLength(1);
  });

  test('an item that was done before stays done', async () => {
    const life = new Life(db, events, clock);
    const bowl = await life.add({ type: 'bucket', title: 'Bowl', estimateMinutes: 60, target: null });
    await life.setDone(bowl, true);
    await events.add([input('Bowl', '10:00', '11:00', bowl)]);
    await lived.set((await plan()).blocks[0]!, { state: 'slipped', start: null });
    expect((await life.get(bowl))!.doneOn).toBe(TODAY);
  });

  test('an answer to "Did it happen?" is an answer here', async () => {
    const life = new Life(db, events, clock);
    const run = await life.add({ type: 'resolution', title: 'Run', estimateMinutes: 45, target: { count: 2, period: 'week' } });
    const [id] = await events.add([input('Run', '12:00', '13:00', run)]);
    await life.answer((await life.waiting())[0]!, false);
    expect((await lived.on(TODAY)).get(id!)).toEqual({ state: 'slipped', start: null });
  });

  test('go with their event, into a backup, and away with everything', async () => {
    const [id] = await events.add([input('Lecture', '09:00', '10:30'), input('Lab', '11:00', '12:00')]);
    const [lecture, lab] = (await plan()).blocks;
    await lived.set(lecture!, { state: 'moved', start: 600 });
    await lived.set(lab!, { state: 'slipped', start: null });
    const file = await exportData(db, clock);
    const other = await freshDb();
    await importData(other, file);
    expect(await new Lived(other, clock).on(TODAY)).toEqual(await lived.on(TODAY));

    const old = JSON.parse(file);
    delete old.tables.lived;
    const third = await freshDb();
    await importData(third, JSON.stringify(old));
    expect((await new Lived(third, clock).on(TODAY)).size).toBe(0);
    old.tables.lived = [{ event_id: id, date: TODAY, state: 'moved', start_time: null, updated_at: '2026-12-27T00:00:00.000Z' }];
    await expect(importData(await freshDb(), JSON.stringify(old))).rejects.toThrow('not an Insight');

    await events.remove([id!]);
    expect((await lived.on(TODAY)).size).toBe(1);
    await deleteEverything(db);
    expect(await db.all('SELECT * FROM lived')).toEqual([]);
  });

  test('a phone in use gets them without losing anything', async () => {
    const phone = memoryDb();
    await migrate(phone, VERSIONS.slice(0, 5));
    await new Events(phone).add([input('Lecture', '09:00', '10:30')]);
    await migrate(phone);
    expect(await new Events(phone).list()).toHaveLength(1);
    expect((await new Lived(phone, clock).on(TODAY)).size).toBe(0);
  });
});

describe('the ring', () => {
  const one = (title: string, start: number, end: number, more: Partial<Occurrence> = {}): Occurrence => ({
    eventId: title, title, kind: 'work', date: TODAY, allDay: false, start, end, openEnded: false, repeats: false, ...more,
  });
  const day = { allDay: [], blocks: [one('Standup', 600, 620), one('Haircut', 700, 720, { kind: 'phone' }), one('Slides', 900, 1140), one('Late call', 1300, 1360)] };

  test('asks only about what is over, in the evening or on another day', () => {
    expect(passed(day, TODAY, TODAY, 1260).map(({ title }) => title)).toEqual(['Standup', 'Slides']);
    expect(passed(day, TODAY, '2026-12-28', 0)).toHaveLength(3);
    expect(passed(day, TODAY, '2026-12-26', 1260)).toEqual([]);
    expect(mayClose(day, TODAY, new Date(`${TODAY}T19:59:00`))).toBe(false);
    expect(mayClose(day, TODAY, new Date(`${TODAY}T20:00:00`))).toBe(true);
    expect(mayClose(day, TODAY, new Date('2026-12-28T08:00:00'))).toBe(true);
    expect(mayClose({ allDay: [], blocks: [] }, TODAY, new Date('2026-12-28T08:00:00'))).toBe(false);
  });

  test('puts what happened where it happened', () => {
    const slides = day.blocks[2]!;
    expect(livedSpan(slides, undefined)).toBeNull();
    expect(livedSpan(slides, { state: 'slipped', start: null })).toBeNull();
    expect(livedSpan(slides, { state: 'kept', start: null })).toEqual({ start: 900, end: 1140 });
    expect(livedSpan(slides, { state: 'moved', start: 1000 })).toEqual({ start: 1000, end: 1240 });
    expect(livedSpan(slides, { state: 'moved', start: 1320 })).toEqual({ start: 1320, end: 1440 });
    expect([movedStart(-20), movedStart(607), movedStart(5000)]).toEqual([0, 600, 1425]);
  });

  test('says what became of it, as facts', () => {
    const asked = [day.blocks[0]!, day.blocks[2]!, day.blocks[3]!];
    const with_ = (...states: (Answer['state'] | null)[]) => new Map(states.flatMap((state, i) => (state ? [[asked[i]!.eventId, { state, start: state === 'moved' ? 0 : null }] as const] : [])));
    const said = (...states: (Answer['state'] | null)[]) => Object.values(ringLine(asked, with_(...states))).join(' ');
    expect(said()).toBe('That was the plan. And the day?');
    expect(said('kept')).toBe('Closing the ring, two to go.');
    expect(said('kept', 'kept', 'kept')).toBe('The day went as planned.');
    expect(said('kept', 'moved', 'kept')).toBe('Slides found another time.');
    expect(said('kept', 'slipped', 'moved')).toBe('Slides slipped. Two things happened.');
    expect(said('slipped', 'slipped', 'slipped')).toBe('It turned into another day.');
    expect(countLine(countAnswers(asked, with_('kept', 'slipped')))).toBe('1 kept, 1 slipped, 1 open');
    expect(countLine(countAnswers(asked, with_()))).toBe('Nothing said yet');
  });
});
