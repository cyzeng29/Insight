/**
 * Defects found by independent QA. Each test states the correct behaviour and
 * fails until the defect is fixed. All journal text here is made up.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { needsSupport } from '../app/src/core/care.ts';
import { Events } from '../app/src/core/events.ts';
import { entryDate, Journal } from '../app/src/core/journal.ts';
import { Life } from '../app/src/core/life.ts';
import { checkPlan, openQuestions } from '../app/src/core/plan.ts';
import { Questions } from '../app/src/core/questions.ts';
import { dayPlan, type EventInput } from '../app/src/core/schedule.ts';
import { Settings } from '../app/src/core/settings.ts';
import { suggest } from '../app/src/core/suggest.ts';
import { dialLabel } from '../app/src/core/words.ts';
import { createApi, type InsightApi, type TokenStore } from '../app/src/platform/api.ts';
import type { Db } from '../app/src/platform/db.ts';
import type { PlanItem, QuestionReply, QuestionRequest } from '../shared/contracts.ts';
import { clockAt, freshDb } from './helpers.ts';

const clock = clockAt('2026-12-27T09:00:00'); // a Sunday
let db: Db;
let journal: Journal;
let settings: Settings;
let events: Events;
let life: Life;

beforeEach(async () => {
  clock.set('2026-12-27T09:00:00');
  db = await freshDb();
  journal = new Journal(db, clock);
  settings = new Settings(db);
  events = new Events(db);
  life = new Life(db, events, clock);
  await settings.set('aiConsent', true);
});

const questionsWith = (question: InsightApi['question']) => new Questions(db, { question }, journal, settings, clock, () => 0);
const event = (over: Partial<EventInput>): EventInput => ({
  title: 'Run', kind: 'life', date: '2026-12-28', startTime: '07:00', endTime: '08:00', allDay: false,
  repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, ...over,
});

/** An AI whose answer arrives when the test says so. */
function slowAi() {
  let answer!: (reply: QuestionReply) => void;
  let started!: () => void;
  const asked = new Promise<void>((resolve) => (started = resolve));
  const question = () => {
    started();
    return new Promise<QuestionReply>((resolve) => (answer = resolve));
  };
  return { question, asked, answer: (reply: QuestionReply) => answer(reply) };
}

describe('AI permission', () => {
  test('"Ask me something else" sends nothing after permission is withdrawn', async () => {
    const sent: QuestionRequest[] = [];
    const questions = questionsWith(async (request) => {
      sent.push(request);
      return { kind: 'question', text: `Question ${sent.length}?` };
    });
    await journal.create({ text: 'The lighthouse trip was too quiet.' });
    await questions.today();
    await settings.set('aiConsent', false);
    await questions.replace().catch(() => {});
    expect(sent).toHaveLength(1);
  });

  test('a waiting retry sends nothing after permission is withdrawn', async () => {
    const bodies: string[] = [];
    const api = createApi({
      baseUrl: '',
      tokens: { get: async () => 'token', set: async () => {} },
      fetch: async (_url, init) => {
        bodies.push(String(init?.body));
        return bodies.length === 1
          ? Response.json({ error: { code: 'busy', retryAfter: 15 } }, { status: 429 })
          : Response.json({ kind: 'question', text: 'Why the lighthouse?' });
      },
      // The user turns AI off in Settings during the 15 seconds.
      wait: () => settings.set('aiConsent', false),
    });
    await journal.create({ text: 'The lighthouse trip was too quiet.' });
    await questionsWith(api.question).today();
    expect(bodies).toHaveLength(1);
  });
});

describe('deleting while a question is on its way', () => {
  test('"Delete everything" leaves no question behind', async () => {
    const ai = slowAi();
    const entry = await journal.create({ text: 'Mara and I argued about the boat.' });
    const running = questionsWith(ai.question).afterSave(entry);
    await ai.asked;
    await deleteEverything(db);
    ai.answer({ kind: 'question', text: 'What did Mara say about the boat?' });
    await running.catch(() => {});
    expect(await db.all('SELECT text FROM questions')).toEqual([]);
  });

  test("deleting the entry also drops tomorrow's question about it", async () => {
    const ai = slowAi();
    const entry = await journal.create({ text: 'Mara and I argued about the boat.' });
    const running = questionsWith(ai.question).afterSave(entry);
    await ai.asked;
    await journal.remove(entry.id);
    ai.answer({ kind: 'question', text: 'What did Mara say about the boat?' });
    await running.catch(() => {});
    expect(await db.all('SELECT text FROM questions')).toEqual([]);
  });
});

describe('care', () => {
  // Stands in for an AI that understands words the phone's own list does not have.
  const wise: InsightApi['question'] = async ({ entries }) =>
    entries.some((entry) => entry.text.includes('goodbye letters')) ? { kind: 'support' } : { kind: 'question', text: 'What grew back?' };

  test('the AI also checks a second entry on the same day', async () => {
    const questions = questionsWith(wise);
    await questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
    clock.set('2026-12-27T22:00:00');
    const second = await journal.create({ text: 'I wrote goodbye letters to everyone tonight.' });
    expect(await questions.afterSave(second)).toEqual({ support: true });
  });

  test('the AI also checks an entry saved while another is being checked', async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let started!: () => void;
    const asked = new Promise<void>((resolve) => (started = resolve));
    const questions = questionsWith(async (request) => {
      started();
      await held;
      return wise(request);
    });
    const first = questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
    await asked;
    const second = questions.afterSave(await journal.create({ text: 'I wrote goodbye letters to everyone tonight.' }));
    // Long enough for the second check to begin.
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    await first;
    expect(await second).toEqual({ support: true });
  });

  test.each([
    'I wanna die',
    'I cut myself again last night',
    "I wish I wasn't alive",
    'I have no reason to live',
    'I want to kill\nmyself',
  ])('notices with AI off: %j', (text) => expect(needsSupport(text)).toBe(true));

  test.each([
    "I don't want to live with my parents anymore",
    "I don't want to live in a dorm next year",
    "I didn't want to wake up early for class",
    'We watched Suicide Squad and ate popcorn',
    'I was going to die laughing',
  ])('leaves alone: %j', (text) => expect(needsSupport(text)).toBe(false));
});

describe('time zones', () => {
  const home = process.env.TZ;
  afterEach(() => {
    if (home === undefined) delete process.env.TZ;
    else process.env.TZ = home;
  });

  test('an entry keeps its date when the phone travels', async () => {
    process.env.TZ = 'America/Detroit';
    clock.set('2026-12-27T22:00:00');
    const entry = await journal.create({ text: 'Last night before the flight.' });
    expect(entryDate(entry)).toBe('2026-12-27');
    process.env.TZ = 'Europe/London';
    expect(entryDate((await journal.get(entry.id))!)).toBe('2026-12-27');
  });
});

describe('plans', () => {
  test('a wish planned three months ahead is planned, and not suggested again', async () => {
    const id = await life.add({ type: 'bucket', title: 'Hot air balloon', estimateMinutes: 60, target: null });
    await events.add([event({ title: 'Hot air balloon', date: '2027-03-20', lifeItemId: id })]);
    expect((await life.get(id))!.plannedFor).toBe('2027-03-20');
    expect(suggest(await life.list(), [], '2026-12-27', 540)).toBeNull();
  });

  test('changing one date that was already answered does not ask and count again', async () => {
    clock.set('2026-12-29T12:00:00');
    const id = await life.add({ type: 'resolution', title: 'Run', estimateMinutes: null, target: { count: 2, period: 'week' } });
    const [run] = await events.add([event({ repeatDays: ['mon'], lifeItemId: id })]);
    const [waiting] = await life.waiting();
    await life.answer(waiting!, true);
    // The run took longer than planned, so its end is corrected for that date only.
    const { id: _, skips: __, ...saved } = (await events.get(run!))!;
    await events.changeOne(run!, '2026-12-28', { ...saved, date: '2026-12-28', endTime: '08:30' });
    expect(await life.waiting()).toEqual([]);
  });

  test('a last date that cannot be read is asked about, not turned into "forever"', () => {
    const item: PlanItem = {
      title: 'Physio', kind: 'life', sourceText: 'physio every Monday at 9 until the end of February', date: '2026-12-28', weekday: 'mon',
      startTime: '09:00', endTime: null, allDay: false, repeatDays: ['mon'], repeatUntil: '2027-02-29', resolution: null, unclear: [],
    };
    const [draft] = checkPlan([item], item.sourceText, '2026-12-27');
    expect(openQuestions(draft!)).not.toEqual([]);
  });

  test('an event past midnight is described with its real end', async () => {
    await events.add([event({ title: 'Party', date: '2026-12-27', startTime: '21:00', endTime: '01:30' })]);
    const plan = dayPlan(await events.between('2026-12-27', '2026-12-27'), '2026-12-27');
    expect(dialLabel(plan, 540)).toContain('9:00 PM to 1:30 AM');
  });
});

describe('damaged import files', () => {
  const change = async (edit: (tables: Record<string, Record<string, unknown>[]>) => void) => {
    const file = JSON.parse(await exportData(await freshDb(), clock));
    edit(file.tables);
    return JSON.stringify(file);
  };

  test('a resolution without a goal is refused, because Life cannot show it', async () => {
    const file = await change((tables) =>
      tables.life_items!.push({
        id: 'x', type: 'resolution', title: 'Read', estimate_minutes: null, target_count: null, target_period: null,
        done_on: null, hidden_until: null, created_at: '2026-12-01T00:00:00.000Z',
      }),
    );
    await expect(importData(db, file)).rejects.toThrow('not an Insight');
  });

  test('a setting with the wrong kind of value is refused', async () => {
    const file = await change((tables) => tables.settings!.push({ key: 'name', value: '{"first":"Ana"}' }));
    await expect(importData(db, file)).rejects.toThrow('not an Insight');
  });
});

describe('server record', () => {
  function server() {
    const live = new Set<string>();
    let count = 0;
    const fetcher: typeof fetch = async (url, init) => {
      const token = new Headers(init?.headers).get('Authorization')?.slice(7);
      if (String(url).endsWith('/v1/installs')) {
        live.add(`t${++count}`);
        return Response.json({ token: `t${count}` }, { status: 201 });
      }
      if (init?.method === 'DELETE') {
        live.delete(token!);
        return new Response(null, { status: 204 });
      }
      return Response.json({ kind: 'question', text: 'Why?' });
    };
    let token: string | null = null;
    const tokens: TokenStore = { get: async () => token, set: async (next) => void (token = next) };
    return { live, api: createApi({ baseUrl: '', tokens, fetch: fetcher }) };
  }

  test('two first requests at once leave no record that cannot be deleted', async () => {
    const { live, api } = server();
    const ask = () => api.question({ entries: [{ date: '2026-12-27', text: 'Rain all day.' }], avoid: [] });
    await Promise.all([ask(), ask()]);
    await api.forget();
    expect([...live]).toEqual([]);
  });
});
