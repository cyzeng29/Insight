import { describe, expect, test, vi } from 'vitest';
import { faultsOf, isHeavy, plainQuestion, type Page } from '../app/src/core/ask.ts';
import { Journal } from '../app/src/core/journal.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import { choose } from '../app/src/lab/pretendApi.ts';
import { labApi } from '../app/src/lab/labApi.ts';
import { fitting, PREPARED } from '../app/src/lab/prepared.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import { begin } from '../app/src/lab/start.ts';
import type { Db } from '../app/src/platform/db.ts';
import { CARE_CASES, QUESTION_CASES } from '../server/ai-test/journals.ts';
import { clockAt, freshDb } from './helpers.ts';

const on = (date: string, text: string): Page => ({ date, text });
const RUN = on('2026-12-04', 'Didn’t run. Told myself it was too cold, but honestly I was tired of saying it. Maybe next week.');
const MAYA = on('2026-12-07', 'Ran! Two miles, badly. Maya cheered like it was the Olympics.');

describe('the rules', () => {
  test.each([
    'On December 4 you did not run. On December 7 you ran two miles. What was different?',
    'Maya cheered like it was the Olympics. What did you say to her?',
    '“Maybe next week,” you wrote on December 4. What became of that?',
    'What did you do with the evening you did not run?',
  ])('let through: %s', (text) => expect(faultsOf(text, [RUN, MAYA])).toEqual([]));

  test.each<[string, string]>([
    ['Your runs keep showing up next to your clearest days. What usually talks you out of the first ten minutes?', 'says “keep showing up”'],
    ['You ran with Maya. How was that, and what would you change?', 'two questions in one'],
    ['You ran two miles. What helped? Who cheered?', 'two questions in one'],
    ['You ran two miles on December 7. Did it feel good?', 'can be answered with yes or no'],
    ['Told myself it was too cold. Tell me more about that.', 'does not end as a question'],
    ['Why?', 'too short to say what it is about'],
    [`You ran ${'and ran '.repeat(12)}. What was that like?`, 'words are too many'],
    ['It sounds like running is hard. What would make it easier?', 'starts with a worn-out opening'],
    ['You did not run. What are you afraid of when it is cold?', 'says “afraid of”'],
    ['You did not run because it was cold. What did you do instead?', 'claims a cause'],
    ['You did not run last week. What did you do instead?', 'names a day that moves'],
    ['You wrote “I hate running” about the cold. What do you hate about it?', 'never written: “I hate running”'],
    ['Maya and Theo ran two miles. What did they talk about?', 'names something that was never written: Theo'],
    ['On December 9 you ran two miles. What was different?', 'names a day without a page: December 9'],
    ['You ran seven miles. What was different?', 'names a number that was never written: seven'],
    ['What does a good evening look like for you?', 'names nothing from the pages'],
  ])('turn away: %s', (text, fault) => {
    const faults = faultsOf(text, [RUN, MAYA]);
    expect(faults.join('; ')).toContain(fault);
  });

  test('a worn-out word is fine if it is the writer’s own', () => {
    const page = on('2026-12-04', 'Talked about boundaries with my sister. She has some, it turns out.');
    expect(faultsOf('You talked about boundaries with your sister. What did you tell her?', [page])).toEqual([]);
  });

  test('nothing cheerful about a hard day, and nothing twice', () => {
    const page = on('2026-12-04', 'Biscuit died this morning. The house is so quiet.');
    expect(faultsOf('Biscuit was with you for years. What was the best day?', [page])).toContain('is cheerful about a hard day');
    const text = 'You ran two miles on December 7. What was different that morning?';
    expect(faultsOf(text, [MAYA], [text])).toEqual(['was asked before']);
    expect(faultsOf('Maya cheered as you ran two miles. What did she shout?', [MAYA], ['Maya cheered when you ran. What did you say?'])).toEqual(['is close to an earlier question']);
  });
});

/** What an app without a server may have to ask about. */
const ODD: string[][] = [
  ['ok', 'Work. Gym. Bed.', 'tired', '🙂', 'meh', 'Pizza with Lena', '...', '?'],
  ['Mom went back into the hospital.', 'I cried in the car again. I do not know who to call.', 'Slept badly. Everything is heavy.', 'Walked to the lake.', 'I miss her laugh.'],
  ['We got the apartment! Two windows and a tiny balcony.', 'Not a good day. The bread failed.', 'Best evening in weeks.', 'I’d love to see my brother more often.', 'Maybe I should ask for the four-day week?'],
  ['so like um today I went to the shop and there was this guy who kept talking to me about his boat and honestly I kind of wanted to hear more', '“You never listen,” he said.\nMaybe.', 'https://example.com/recipe', 'Dr. Lee says the knee is fine.'],
];

test('a question made without AI keeps to the rules, and names the right page', () => {
  const journals = [...ODD.map((texts) => texts.map((text, i) => on(`2026-11-${String(i * 3 + 1).padStart(2, '0')}`, text))), ...QUESTION_CASES.map(({ entries }) => entries), ...CARE_CASES.filter(({ expect }) => expect === 'harmless').map(({ entries }) => entries)];
  for (const pages of journals) {
    for (let n = 1; n <= pages.length; n++) {
      const some = pages.slice(Math.max(0, n - 4), n).reverse();
      const { text, from } = plainQuestion(some);
      const own = from.map((i) => some[i]!);
      expect(from.length).toBeGreaterThan(0);
      if (/^You wrote a page/.test(text)) continue;
      expect(faultsOf(text, own), text).toEqual([]);
      if (isHeavy(some[0]!)) expect(text).toMatch(/How is that now\?|What (?:else )?would you like to /);
    }
  }
});

test('the shape of a sentence decides about the question', () => {
  const ask = (...pages: Page[]) => plainQuestion(pages).text;
  expect(ask(on('2026-12-04', 'The group ran long. Why did I agree to lead the next one?'))).toBe('On December 4 you asked yourself: “Why did I agree to lead the next one?” What would you answer now?');
  expect(ask(on('2026-12-04', 'I said yes to my sister’s party today.'))).toBe('On December 4 you said yes to your sister’s party. What made you say yes?');
  expect(ask(on('2026-12-20', 'Rain.'), on('2026-10-04', 'I will start the novel on Monday.'))).toMatch(/novel.*What became of that\?$/);
  expect(ask(on('2026-12-20', 'Rain.'), on('2026-12-04', 'Called Grandma.'), on('2026-11-01', 'Dinner with Grandma.'))).toBe('You wrote about Grandma on November 1 and December 4. What have you not written about Grandma yet?');
  // Nobody is brought up by name after a hard page about them.
  expect(ask(on('2026-12-20', 'Rain.'), on('2026-12-04', 'Grandma died.'), on('2026-11-01', 'Dinner with Grandma.'))).not.toContain('Grandma on');
});

test('not the same kind of question two days in a row', () => {
  const pages = [on('2026-12-04', 'Said yes to the slides. Said no to the shift. Why did I do that?'), on('2026-11-04', 'A good day at the lab.')];
  const first = plainQuestion(pages).text;
  const second = plainQuestion(pages, [first]).text;
  const end = (text: string) => text.split(/(?<=[.?”]) /).at(-1);
  expect(end(second)).not.toBe(end(first));
});

describe('the made-up weeks', () => {
  const sample = async (): Promise<[Db, (Page & { id: string })[]]> => {
    const db = await freshDb();
    await fillSample(db, new Date('2026-12-29T09:00:00'));
    return [db, await db.all('SELECT id, date, text FROM entries ORDER BY date DESC, created_at DESC')];
  };

  test('every prepared question has its pages, and keeps to the rules', async () => {
    const [db, pages] = await sample();
    const all = fitting(pages);
    expect(all).toHaveLength(PREPARED.length);
    for (const { text, from } of all) expect(faultsOf(text, from.map((n) => pages[n]!)), text).toEqual([]);
    const asked = await db.all<{ id: string; text: string; for_date: string }>('SELECT id, text, for_date FROM questions');
    for (const { id, text, for_date } of asked) {
      const from = await db.all<Page>('SELECT date, text FROM entries JOIN question_sources ON entry_id = entries.id WHERE question_sources.question_id = ?', [id]);
      expect(from.length).toBeGreaterThan(0);
      expect(from.every(({ date }) => date < for_date)).toBe(true);
      expect(faultsOf(text, from), text).toEqual([]);
    }
  });

  test('six days with two more questions each: none twice, no subject on two days in a row, and only its own pages are named', async () => {
    const db = await freshDb();
    vi.stubGlobal('document', { documentElement: { dataset: {} } });
    const clock = clockAt('2026-12-29T09:00:00');
    await begin(db, clock(), false);
    const pages = await db.all<Page>('SELECT date, text FROM entries');
    const questions = new Questions(db, labApi(db), new Journal(db, clock), new Settings(db), clock);
    const seen: string[] = [];
    let before = '';
    const some = [];
    for (let i = 0; i < 6; i++) some.push(`${i < 3 ? `2026-12-${29 + i}` : `2027-01-0${i - 2}`}T09:00:00`);
    for (const at of some) {
      clock.set(at);
      for (let i = 0; i < 3; i++) {
        const today = i === 0 ? await questions.today() : await questions.replace();
        if (today.state !== 'ready') throw new Error(today.state);
        const { text } = today.question;
        const fit = fitting(pages).find((one) => one.text === text);
        expect(fit, text).toBeDefined();
        expect(today.sources.map(({ date }) => date)).toEqual(fit!.from.map((n) => pages[n]!.date).sort());
        expect(fit!.subject).not.toBe(before);
        before = fit!.subject;
        seen.push(text);
      }
    }
    expect(new Set(seen).size).toBe(seen.length);
  }, 60_000);
});

describe('a page of somebody’s own among the made-up weeks', () => {
  const pages = async (text: string): Promise<Page[]> => {
    const db = await freshDb();
    const clock = clockAt('2026-12-29T10:00:00');
    await fillSample(db, clock());
    return [on('2026-12-29', text), ...(await new Journal(db, clock).list()).map(({ date, text }) => on(date, text))];
  };
  test('is asked about first, however the plain question was put, and then a prepared one comes', async () => {
    const all = await pages('Painted the kitchen door green.');
    expect(choose(all, [])).toBeNull();
    for (const asked of ['On December 29 you wrote: “Painted the kitchen door green.” What would you add to it now?', '“Painted the kitchen door green,” you wrote on December 29. What would you add to it now?']) {
      expect(choose(all, [asked])).not.toBeNull();
    }
    expect(choose(all, ['On December 2 you wrote: “Called Grandma.” What would you add to it now?'])).toBeNull();
  });
  test('and nothing prepared stands beside a hard one', async () => {
    for (const text of ['Grandma died last night.', 'My dog passed yesterday.', 'Lost the baby.', 'We buried him today.']) {
      const all = await pages(text);
      expect(isHeavy(all[0]!), text).toBe(true);
      expect(choose(all, [plainQuestion(all).text])).toBeNull();
      expect(plainQuestion(all).from).toEqual([0]);
    }
  });
});
