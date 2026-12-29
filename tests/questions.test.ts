import { beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything } from '../app/src/core/backup.ts';
import { ApiError, createApi, type InsightApi } from '../app/src/platform/api.ts';
import { Journal } from '../app/src/core/journal.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import type { Db } from '../app/src/platform/db.ts';
import { QuestionRequest, type QuestionReply } from '../shared/contracts.ts';
import { clockAt, freshDb } from './helpers.ts';

const clock = clockAt('2026-12-27T09:00:00');
let db: Db;
let journal: Journal;
let settings: Settings;
let calls: QuestionRequest[];
let answer: () => Promise<QuestionReply>;
let questions: Questions;
let api: Pick<InsightApi, 'question'>;
let changes: number;

beforeEach(async () => {
  clock.set('2026-12-27T09:00:00');
  db = await freshDb();
  journal = new Journal(db, clock);
  settings = new Settings(db);
  await settings.set('aiConsent', true);
  calls = [];
  changes = 0;
  let n = 0;
  answer = async () => ({ kind: 'question', text: `Question ${++n}?` });
  api = {
    question: (request: QuestionRequest) => {
      calls.push(request);
      return answer();
    },
  };
  restart();
});

/** The app starts again on the same database. */
const restart = () => void (questions = new Questions(db, api, journal, settings, clock, () => 0.5, () => void changes++));

/** From now on, the AI answers when the test says so. */
function holdAnswers() {
  const waiting: ((reply: QuestionReply) => void)[] = [];
  answer = () => new Promise((resolve) => waiting.push(resolve));
  return {
    async next(reply: QuestionReply) {
      while (waiting.length === 0) await new Promise((resolve) => setTimeout(resolve));
      waiting.shift()!(reply);
    },
    count: () => waiting.length,
  };
}
const later = () => new Promise((resolve) => setTimeout(resolve, 20));
const tomorrows = async () => (await db.all<{ text: string }>("SELECT text FROM questions WHERE for_date = '2026-12-28'")).map((q) => q.text);
const offline = async () => {
  throw new ApiError('offline');
};

describe('daily question', () => {
  test('invites a first entry when there are none', async () => {
    expect(await questions.today()).toEqual({ state: 'no-entries' });
    expect(calls).toHaveLength(0);
  });

  test('sends nothing without permission', async () => {
    await settings.set('aiConsent', false);
    await journal.create({ text: 'private' });
    expect(await questions.today()).toEqual({ state: 'off' });
    expect(calls).toHaveLength(0);
  });

  test('stays the same all day and changes the next day', async () => {
    await journal.create({ text: 'one' });
    const first = await questions.today();
    const again = await questions.today();
    expect(first).toMatchObject({ state: 'ready', question: { text: 'Question 1?' } });
    expect(again).toEqual(first);
    expect(calls).toHaveLength(1);
    clock.set('2026-12-28T00:01:00');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 2?' } });
  });

  test('two openings at once make one request', async () => {
    await journal.create({ text: 'one' });
    await Promise.all([questions.today(), questions.today()]);
    expect(calls).toHaveLength(1);
  });

  test('uses the newest entry and at most three others, and links them', async () => {
    for (let i = 1; i <= 6; i++) {
      clock.set(`2026-12-2${i}T09:00:00`);
      await journal.create({ text: `entry ${i}` });
    }
    const today = await questions.today();
    expect(calls[0]!.entries).toHaveLength(4);
    expect(calls[0]!.entries.map((e) => e.text)).toContain('entry 6');
    if (today.state !== 'ready') throw new Error('expected a question');
    expect(today.sources).toHaveLength(4);
  });

  test('sends the start and the end of a long entry, without half an emoji', async () => {
    for (const emojis of [1200, 1201]) {
      await questions.afterSave(await journal.create({ text: `${'x'.repeat(emojis % 2)}start${'😔'.repeat(emojis)}end` }));
      const { text } = calls.at(-1)!.entries[0]!;
      expect(QuestionRequest.safeParse(calls.at(-1)).success).toBe(true);
      expect(text).toMatch(/^x?start[^]*…[^]*end$/);
      expect(text.length).toBeGreaterThan(1980);
      expect(text.isWellFormed()).toBe(true);
    }
  });

  test('can be replaced twice a day, avoiding earlier questions', async () => {
    await journal.create({ text: 'one' });
    await questions.today();
    expect(await questions.replace()).toMatchObject({ question: { text: 'Question 2?' }, replacementsLeft: 1 });
    expect(calls[1]!.avoid).toContain('Question 1?');
    expect(await questions.replace()).toMatchObject({ question: { text: 'Question 3?' }, replacementsLeft: 0 });
    expect(await questions.replace()).toMatchObject({ question: { text: 'Question 3?' } });
    expect(calls).toHaveLength(3);
  });

  test('names earlier questions about the same pages, also when they are older than five others', async () => {
    await journal.create({ text: 'one' });
    for (let day = 27; day <= 31; day++) {
      clock.set(`2026-12-${day}T09:00:00`);
      await questions.today();
    }
    await db.run("DELETE FROM question_sources WHERE question_id NOT IN (SELECT id FROM questions WHERE text = 'Question 1?')");
    await questions.replace();
    await questions.replace();
    expect(calls.at(-1)!.avoid).toEqual(['Question 6?', 'Question 5?', 'Question 1?', 'Question 4?', 'Question 3?']);
  });

  test('a failed replacement keeps the current question', async () => {
    await journal.create({ text: 'one' });
    await questions.today();
    answer = async () => {
      throw new ApiError('ai_unavailable');
    };
    await expect(questions.replace()).rejects.toThrow('ai_unavailable');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 1?' } });
  });

  test('reports the problem and works on a later try', async () => {
    await journal.create({ text: 'one' });
    const good = answer;
    answer = async () => {
      throw new ApiError('offline');
    };
    expect(await questions.today()).toEqual({ state: 'problem', code: 'offline' });
    answer = good;
    expect(await questions.today()).toMatchObject({ state: 'ready' });
  });

  test("prepares tomorrow's question after saving, without changing today's", async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    await questions.afterSave(entry);
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 1?' } });
    clock.set('2026-12-28T07:00:00');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 2?' } });
    expect(calls).toHaveLength(2);
  });

  test('each save makes tomorrow’s question again, without using up replacements', async () => {
    for (const text of ['one', 'two', 'three', 'four']) await questions.afterSave(await journal.create({ text }));
    expect(await tomorrows()).toEqual(['Question 4?']);
    clock.set('2026-12-28T07:00:00');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 4?' }, replacementsLeft: 2 });
  });

  test('a failed request keeps tomorrow’s question, unless an entry behind it was edited', async () => {
    const first = await journal.create({ text: 'one' });
    await questions.afterSave(first);
    answer = offline;
    await questions.afterSave(await journal.create({ text: 'two' }));
    expect(await tomorrows()).toEqual(['Question 1?']);
    await journal.update(first.id, 'one, in other words');
    changes = 0;
    await questions.afterSave((await journal.get(first.id))!);
    expect(await tomorrows()).toEqual([]);
    expect(changes).toBeGreaterThan(0);
  });

  test('saves during a request share exactly one more, with the newest words', async () => {
    const ai = holdAnswers();
    const entry = await journal.create({ text: 'one' });
    const saves = [questions.afterSave(entry)];
    await later();
    saves.push(questions.afterSave(await journal.create({ text: 'two' })));
    await journal.update(entry.id, 'one, edited');
    saves.push(questions.afterSave((await journal.get(entry.id))!));
    await later();
    expect(calls).toHaveLength(1);
    await ai.next({ kind: 'question', text: 'About the old words?' });
    await later();
    expect(await tomorrows()).toEqual([]);
    await ai.next({ kind: 'question', text: 'About the new words?' });
    await Promise.all(saves);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.entries.map((e) => e.text).sort()).toEqual(['one, edited', 'two']);
    expect(await tomorrows()).toEqual(['About the new words?']);
  });

  test('a question already seen after midnight is not changed by a late reply', async () => {
    await questions.afterSave(await journal.create({ text: 'one' }));
    const ai = holdAnswers();
    const saving = questions.afterSave(await journal.create({ text: 'two' }));
    await later();
    clock.set('2026-12-28T00:00:10');
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 1?' } });
    await ai.next({ kind: 'question', text: 'Too late?' });
    await saving;
    expect(await questions.today()).toMatchObject({ question: { text: 'Question 1?' }, replacementsLeft: 2 });
  });

  test('tells when saved questions change', async () => {
    await journal.create({ text: 'one' });
    await questions.today();
    expect(changes).toBe(1);
    await questions.today();
    expect(changes).toBe(1);
    await questions.replace();
    expect(changes).toBe(2);
  });

  test('a failure while preparing is silent', async () => {
    const entry = await journal.create({ text: 'one' });
    answer = async () => {
      throw new ApiError('daily_limit');
    };
    expect(await questions.afterSave(entry)).toEqual({ support: false });
  });

  test('deleting a source hides its date but keeps the question', async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    await journal.remove(entry.id);
    expect(await questions.today()).toMatchObject({ state: 'ready', sources: [] });
  });

  test("deleting a source drops tomorrow's question, which may quote it", async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    await questions.afterSave(entry);
    await journal.remove(entry.id);
    clock.set('2026-12-28T07:00:00');
    expect(await questions.today()).toEqual({ state: 'no-entries' });
  });
});

describe('AI permission', () => {
  test('"Ask me something else" sends nothing after permission is withdrawn', async () => {
    await journal.create({ text: 'The lighthouse trip was too quiet.' });
    await questions.today();
    await settings.set('aiConsent', false);
    expect(await questions.replace()).toMatchObject({ state: 'ready', question: { text: 'Question 1?' }, replacementsLeft: 0 });
    expect(calls).toHaveLength(1);
  });

  test('a waiting retry sends nothing after permission is withdrawn', async () => {
    const bodies: string[] = [];
    const api = createApi({
      baseUrl: '',
      tokens: { get: async () => 'token', set: async () => {} },
      allowed: async () => (await settings.get('aiConsent')) === true,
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
    expect(await new Questions(db, api, journal, settings, clock).today()).toEqual({ state: 'off' });
    expect(bodies).toHaveLength(1);
  });

  test('a save waiting for its turn sends nothing after permission is withdrawn', async () => {
    const ai = holdAnswers();
    const first = questions.afterSave(await journal.create({ text: 'one' }));
    await later();
    const second = questions.afterSave(await journal.create({ text: 'two' }));
    await settings.set('aiConsent', false);
    await ai.next({ kind: 'question', text: 'Why?' });
    await Promise.all([first, second]);
    expect(calls).toHaveLength(1);
  });
});

test('a question that arrives after AI was turned off is not saved, and the entry still needs its check', async () => {
  const ai = holdAnswers();
  const saving = questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
  await later();
  await settings.set('aiConsent', false);
  await ai.next({ kind: 'question', text: 'Too late?' });
  await saving;
  expect(await db.all('SELECT text FROM questions')).toEqual([]);
  expect((await journal.list())[0]!.aiCheck).toBe('waiting');
});

test('flying west does not delete a question that was already answered', async () => {
  await journal.create({ text: 'Packing.' });
  clock.set('2026-12-28T10:00:00');
  const today = await questions.today();
  if (today.state !== 'ready') throw new Error('expected a question');
  const answer = await journal.create({ text: 'It grew back slowly.', questionId: today.question.id });
  const kept = async () => expect((await journal.get(answer.id))!.questionId).toBe(today.question.id);
  // Lands where it is still the evening before.
  clock.set('2026-12-27T20:00:00');
  const landed = await journal.create({ text: 'Landed.' });
  await questions.afterSave(landed);
  await kept();
  await journal.update(answer.id, 'It grew back.');
  await journal.remove((await journal.list()).find((entry) => entry.text === 'Packing.')!.id);
  await kept();
  await questions.afterSave(await journal.create({ text: 'I want to kill myself.' }));
  await kept();
  clock.set('2026-12-28T10:00:00');
  expect(await questions.today()).toMatchObject({ state: 'ready', question: { id: today.question.id } });
});

describe('deleting while a question is on its way', () => {
  test.each<[string, QuestionReply]>([
    ['a question', { kind: 'question', text: 'What did Mara say about the boat?' }],
    ['the support flag', { kind: 'support' }],
  ])('"Delete everything" leaves nothing of %s', async (_name, reply) => {
    const ai = holdAnswers();
    const running = questions.afterSave(await journal.create({ text: 'Mara and I argued about the boat.' }));
    await later();
    await deleteEverything(db);
    await ai.next(reply);
    expect(await running).toEqual({ support: false });
    expect(await db.all('SELECT text FROM questions')).toEqual([]);
    expect(await settings.get('supportDate')).toBeNull();
  });

  test('deleting its entry drops the question, today’s too', async () => {
    const ai = holdAnswers();
    const entry = await journal.create({ text: 'Mara and I argued about the boat.' });
    const [today, tomorrow] = [questions.today(), questions.afterSave(entry)];
    await later();
    await journal.remove(entry.id);
    await ai.next({ kind: 'question', text: 'What did Mara say?' });
    expect(await today).toEqual({ state: 'no-entries' });
    await tomorrow;
    // The request for tomorrow, which was still waiting, no longer sends it.
    expect(calls).toHaveLength(1);
    expect(await db.all('SELECT text FROM questions')).toEqual([]);
  });

  test('another new entry in the same request still gets its check', async () => {
    const old = await journal.create({ text: 'old' });
    const ai = holdAnswers();
    clock.set('2026-12-27T10:00:00');
    const saving = questions.afterSave(await journal.create({ text: 'new' }));
    await later();
    await journal.remove(old.id);
    await ai.next({ kind: 'support' });
    await ai.next({ kind: 'support' });
    expect(await saving).toEqual({ support: true });
    expect(calls[1]!.entries.map((e) => e.text)).toEqual(['new']);
  });
});

describe('coming back to the app', () => {
  test('prepares what is still missing, once', async () => {
    const entry = await journal.create({ text: 'one' });
    const good = answer;
    answer = offline;
    await questions.afterSave(entry);
    answer = good;
    await Promise.all([questions.catchUp(), questions.catchUp()]);
    expect(await tomorrows()).toEqual(['Question 1?']);
    expect(calls).toHaveLength(2);
    await questions.catchUp();
    expect(calls).toHaveLength(2);
  });

  test('waits for a request that iOS has stopped', async () => {
    let fail!: (error: Error) => void;
    const good = answer;
    answer = () => new Promise((_, reject) => (fail = reject));
    const saving = questions.afterSave(await journal.create({ text: 'one' }));
    await later();
    answer = good;
    const back = questions.catchUp();
    fail(new ApiError('offline'));
    await Promise.all([saving, back]);
    expect(await tomorrows()).toEqual(['Question 1?']);
  });

  test('checks an entry whose request failed, even if tomorrow has a question', async () => {
    await questions.afterSave(await journal.create({ text: 'one' }));
    answer = offline;
    await questions.afterSave(await journal.create({ text: 'two' }));
    answer = async () => ({ kind: 'support' });
    expect(await questions.catchUp()).toEqual({ support: true });
    // Today already shows the support card.
    await questions.catchUp();
    expect(calls).toHaveLength(3);
    // The question from before does not come the next day.
    expect(await tomorrows()).toEqual([]);
  });

  test('makes up for a failed check after a restart, once', async () => {
    await questions.afterSave(await journal.create({ text: 'one' }));
    const good = answer;
    answer = offline;
    clock.set('2026-12-27T10:00:00');
    await questions.afterSave(await journal.create({ text: 'two' }));
    expect(await tomorrows()).toEqual(['Question 1?']);
    answer = good;
    calls = [];
    restart();
    await questions.catchUp();
    expect(calls.map((call) => call.entries[0]!.text)).toEqual(['two']);
    restart();
    await questions.catchUp();
    expect(calls).toHaveLength(1);
  });

  test('turning AI on later does not send every entry from before', async () => {
    await settings.set('aiConsent', false);
    for (let i = 0; i < 9; i++) await questions.afterSave(await journal.create({ text: `entry ${i}` }));
    await settings.set('aiConsent', true);
    clock.set('2026-12-28T09:00:00');
    await questions.today();
    await questions.catchUp();
    expect(calls).toHaveLength(1);
  });

  test('finds danger in an entry the app was closed on', async () => {
    await journal.create({ text: 'I want to kill myself.' });
    expect(await questions.catchUp()).toEqual({ support: true });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(calls).toHaveLength(0);
  });

  test('the first question and the one for tomorrow are asked for one after the other, so they differ', async () => {
    const held = holdAnswers();
    const entry = await journal.create({ text: 'one' });
    const saving = questions.afterSave(entry);
    const today = questions.today();
    await later();
    expect(calls).toHaveLength(1);
    await held.next({ kind: 'question', text: 'First?' });
    await held.next({ kind: 'question', text: 'Second?' });
    await Promise.all([saving, today]);
    expect(calls[1]!.avoid).toEqual(['First?']);
    expect(calls).toHaveLength(2);
  });

  test('a support reply to the first request is the answer to both', async () => {
    answer = async () => ({ kind: 'support' });
    const entry = await journal.create({ text: 'one' });
    const [today, saved] = await Promise.all([questions.today(), questions.afterSave(entry)]);
    expect([today, saved]).toEqual([{ state: 'support' }, { support: true }]);
    expect(calls).toHaveLength(1);
  });

  test('coming back after the daily limit sends nothing until it is over', async () => {
    const good = answer;
    answer = async () => {
      throw new ApiError('daily_limit', 3600);
    };
    await questions.afterSave(await journal.create({ text: 'one' }));
    await questions.catchUp();
    expect(calls).toHaveLength(1);
    answer = good;
    clock.set('2026-12-27T10:00:01');
    await questions.catchUp();
    expect(await tomorrows()).toEqual(['Question 1?']);
  });

  test('does nothing without an entry today, or without permission', async () => {
    await questions.catchUp();
    clock.set('2026-12-26T09:00:00');
    await questions.afterSave(await journal.create({ text: 'yesterday' }));
    calls = [];
    clock.set('2026-12-27T09:00:00');
    await questions.catchUp();
    await journal.create({ text: 'today' });
    await settings.set('aiConsent', false);
    await questions.catchUp();
    expect(calls).toHaveLength(0);
  });
});

describe('care', () => {
  test('a support reply is remembered for the day and shows no question', async () => {
    await journal.create({ text: 'one' });
    answer = async () => ({ kind: 'support' });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(calls).toHaveLength(1);
  });

  test('clear words of danger bring support without any AI', async () => {
    await settings.set('aiConsent', false);
    const entry = await journal.create({ text: 'Some days I want to kill myself.' });
    expect(await questions.afterSave(entry)).toEqual({ support: true });
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(calls).toHaveLength(0);
  });

  test('a saved entry the AI flags brings support today', async () => {
    const entry = await journal.create({ text: 'one' });
    await questions.today();
    answer = async () => ({ kind: 'support' });
    expect(await questions.afterSave(entry)).toEqual({ support: true });
    expect(await questions.today()).toEqual({ state: 'support' });
  });

  const states = async (days: string[]) => {
    const seen = [];
    for (const day of days) {
      clock.set(`${day}T09:00:00`);
      seen.push((await questions.today()).state);
    }
    return seen;
  };
  const flagged = async () => (await journal.list()).filter((entry) => entry.aiCheck === 'flagged').map((entry) => entry.text);
  const goodbye = () => {
    answer = async () =>
      calls.at(-1)!.entries.some((entry) => entry.text.includes('goodbye letters'))
        ? { kind: 'support' }
        : { kind: 'question', text: 'What grew back?' };
  };

  test('an entry the AI flagged does not bring the card back the next day', async () => {
    goodbye();
    await journal.create({ text: 'The garden was nice.' });
    clock.set('2026-12-27T10:00:00');
    await questions.today();
    expect(await questions.afterSave(await journal.create({ text: 'I wrote goodbye letters.' }))).toEqual({ support: true });
    expect(await flagged()).toEqual(['I wrote goodbye letters.']);
    restart();
    expect(await states(['2026-12-27', '2026-12-28', '2026-12-29'])).toEqual(['support', 'ready', 'ready']);
  });

  test('without any other entry, there is nothing to ask about the next day', async () => {
    goodbye();
    await questions.afterSave(await journal.create({ text: 'I wrote goodbye letters.' }));
    expect(await states(['2026-12-27', '2026-12-28'])).toEqual(['support', 'no-entries']);
    await questions.afterSave(await journal.create({ text: 'I want to kill myself.' }));
    expect(await states(['2026-12-28', '2026-12-29'])).toEqual(['support', 'no-entries']);
  });

  test('of several entries, those not checked before count as flagged', async () => {
    await questions.afterSave(await journal.create({ text: 'checked' }));
    answer = offline;
    await questions.afterSave(await journal.create({ text: 'new 1' }));
    await questions.afterSave(await journal.create({ text: 'new 2' }));
    answer = async () => ({ kind: 'support' });
    await questions.catchUp();
    expect((await flagged()).sort()).toEqual(['new 1', 'new 2']);
  });

  test('if all were checked before, the newest counts as flagged', async () => {
    await questions.afterSave(await journal.create({ text: 'old' }));
    clock.set('2026-12-27T10:00:00');
    await questions.afterSave(await journal.create({ text: 'newest' }));
    answer = async () => ({ kind: 'support' });
    clock.set('2026-12-29T10:00:00');
    expect(await questions.today()).toEqual({ state: 'support' });
    expect(await flagged()).toEqual(['newest']);
  });

  test('an edited entry is checked again', async () => {
    goodbye();
    const entry = await journal.create({ text: 'I wrote goodbye letters.' });
    await questions.afterSave(entry);
    await journal.update(entry.id, 'I wrote letters to my pen friends.');
    expect((await journal.get(entry.id))!.aiCheck).toBe('waiting');
    expect(await questions.afterSave((await journal.get(entry.id))!)).toEqual({ support: false });
    expect(calls.at(-1)!.entries.map((e) => e.text)).toEqual(['I wrote letters to my pen friends.']);
    expect((await journal.get(entry.id))!.aiCheck).toBe('settled');
  });

  test("words of danger found on the phone drop tomorrow's question, also one on its way", async () => {
    await questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
    const ai = holdAnswers();
    const saving = questions.afterSave(await journal.create({ text: 'The harbour too.' }));
    await later();
    changes = 0;
    await questions.afterSave(await journal.create({ text: 'I want to kill myself.' }));
    expect(await tomorrows()).toEqual([]);
    expect(changes).toBeGreaterThan(0);
    await ai.next({ kind: 'question', text: 'What about the harbour?' });
    await saving;
    expect(await tomorrows()).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  test('everyday phrases do not', async () => {
    const entry = await journal.create({ text: 'This exam is killing me and I am dying of laughter' });
    expect(await questions.afterSave(entry)).toEqual({ support: false });
  });
});

describe('every saved entry is checked by the AI', () => {
  // Understands words the phone's own list does not have.
  const wise = async (): Promise<QuestionReply> =>
    calls.at(-1)!.entries.some((entry) => entry.text.includes('goodbye letters'))
      ? { kind: 'support' }
      : { kind: 'question', text: 'What grew back?' };

  test('also the second one on the same day', async () => {
    answer = wise;
    await questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
    clock.set('2026-12-27T22:00:00');
    const second = await journal.create({ text: 'I wrote goodbye letters to everyone tonight.' });
    expect(await questions.afterSave(second)).toEqual({ support: true });
  });

  test('also the end of a long one', async () => {
    answer = wise;
    const long = `${'The garden was nice today. '.repeat(90)}I wrote goodbye letters to everyone tonight.`;
    expect(await questions.afterSave(await journal.create({ text: long }))).toEqual({ support: true });
  });

  test('also one saved while another is being checked', async () => {
    const ai = holdAnswers();
    const first = questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
    await later();
    const second = questions.afterSave(await journal.create({ text: 'I wrote goodbye letters to everyone tonight.' }));
    answer = wise;
    await ai.next({ kind: 'question', text: 'What grew back?' });
    expect(await first).toEqual({ support: false });
    expect(await second).toEqual({ support: true });
  });

  test('also an old one that was edited, however many are newer', async () => {
    answer = wise;
    const old = await journal.create({ text: 'The garden was nice.' });
    for (let i = 0; i < 9; i++) {
      clock.set(`2026-12-27T1${i}:00:00`);
      await journal.create({ text: `entry ${i}` });
    }
    await journal.update(old.id, 'I wrote goodbye letters to everyone tonight.');
    expect(await questions.afterSave((await journal.get(old.id))!)).toEqual({ support: true });
  });
});
