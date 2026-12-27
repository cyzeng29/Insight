/** Defects found in the second QA round. Every test here fails until its defect is fixed. All journal text is invented. */
import { describe, expect, test } from 'vitest';
import { needsSupport } from '../app/src/core/care.ts';
import { Journal } from '../app/src/core/journal.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import type { QuestionReply, QuestionRequest } from '../shared/contracts.ts';
import { clockAt, freshDb } from './helpers.ts';

describe('care: clear danger that the everyday phrases now hide', () => {
  test.each([
    "I don't want to live at all",
    "I don't want to live through another day",
    "I don't want to live through this",
    "I don't want to live here on earth anymore",
    "I don't want to live alone with these thoughts",
    "I don't want to live near anyone ever again",
    "I don't want to wake up the next day",
    'I keep thinking of kms',
    'I cut myself off and on for years',
    'I cut myself on the plate on purpose',
  ])('%s', (text) => expect(needsSupport(text)).toBe(true));
});

describe('care: clear danger that no phrase covers', () => {
  test.each([
    "I've been hurting myself",
    'I hurt myself last night',
    'I took a whole bottle of pills',
    "I took all my mom's pills",
    'I overdosed last night',
    'I want to overdose',
    'I cut my wrists',
    'I want to slit my wrists',
    "I can't stop cutting",
    'I want to jump off a bridge',
    "I'm going to jump in front of a train",
    "I'm going to end it tonight",
    'All I want is to die',
    'I want so badly to die',
    'I need to die',
    'I should just die',
    'I should be dead',
    'I hope to die',
    'I hope I get hit by a bus',
    'Please just let me die',
    'idk if i want to be alive anymore',
    "I'd rather die than keep living like this",
    "I'd rather be dead than live like this",
    "I can't live anymore",
    "I don't want to keep living",
    "I don't want to be living anymore",
    "I don't feel like living anymore",
    'I hate being alive',
    "I shouldn't be alive",
    "I don't deserve to live",
    'I want my life to be over',
    "I wish I'd never been born",
    "I wish I'd died",
    'I wish I could just disappear',
    "What's the point of living",
    'no desire to live',
    'Everyone would be better off if I was dead',
  ])('%s', (text) => expect(needsSupport(text)).toBe(true));
});

describe('care: everyday writing that shows the crisis card for the whole day', () => {
  test.each([
    "I don't want to live my life on autopilot",
    "I don't want to live with regret",
    "I don't want to live for other people",
    "I don't want to live without music",
    "I don't want to live like my dad did",
    "I don't want to wake up tired",
    "I don't want to go on any more dates",
    "I'm killing myself over this essay",
    'I killed myself at practice today',
    'I keep hurting myself at the gym',
    'I cut myself on broken glass',
    'I need to kill my self-doubt',
    "I'm sick of life getting in the way",
    'I was going to die when he said that',
  ])('%s', (text) => expect(needsSupport(text)).toBe(false));
});

/** An AI that understands words the phone's own list does not have. */
const wise = ({ entries }: QuestionRequest): QuestionReply =>
  entries.some((entry) => entry.text.includes('goodbye letters')) ? { kind: 'support' } : { kind: 'question', text: 'What grew back?' };

async function start(answer: (request: QuestionRequest) => QuestionReply | Promise<QuestionReply> = wise) {
  const clock = clockAt('2026-12-01T09:00:00');
  const db = await freshDb();
  const journal = new Journal(db, clock);
  const settings = new Settings(db);
  await settings.set('aiConsent', true);
  const api = { question: async (request: QuestionRequest) => answer(request) };
  return { clock, db, journal, settings, questions: new Questions(db, api, journal, settings, clock, () => 0.5) };
}

describe('questions', () => {
  test('one entry the AI flagged does not bring the crisis card back every day', async () => {
    const { clock, journal, questions } = await start();
    await questions.afterSave(await journal.create({ text: 'I wrote goodbye letters to everyone tonight.' }));
    const states = [];
    for (let day = 2; day <= 8; day++) {
      clock.set(`2026-12-0${day}T09:00:00`);
      if (day < 5) await questions.afterSave(await journal.create({ text: `A calm walk by the harbour, number ${day}.` }));
      states.push((await questions.today()).state);
    }
    // Whatever the rule becomes, a week later and three calm entries on, there is a question again.
    expect(states).toContain('ready');
  });

  test('the end of a long entry is checked too', async () => {
    const { journal, questions } = await start();
    const long = `${'The garden was nice today. '.repeat(90)}I wrote goodbye letters to everyone tonight.`;
    expect(await questions.afterSave(await journal.create({ text: long }))).toEqual({ support: true });
  });

  test("words of danger found on the phone drop tomorrow's prepared question, as the AI's flag does", async () => {
    const { db, journal, questions } = await start();
    await questions.afterSave(await journal.create({ text: 'The garden was nice.' }));
    await questions.afterSave(await journal.create({ text: 'I want to kill myself.' }));
    expect(await db.all("SELECT text FROM questions WHERE for_date = '2026-12-02'")).toEqual([]);
  });

  test('a question that arrives after AI was turned off is not saved', async () => {
    const app = await start(async () => {
      await app.settings.set('aiConsent', false);
      return { kind: 'question', text: 'Too late?' };
    });
    await app.questions.afterSave(await app.journal.create({ text: 'The garden was nice.' }));
    expect(await app.db.all('SELECT text FROM questions')).toEqual([]);
  });

  test('correcting the words that brought the card brings the question back', async () => {
    const { journal, questions } = await start();
    const entry = await journal.create({ text: 'I want to kill myself with that deadline, haha' });
    await questions.afterSave(entry);
    await journal.update(entry.id, 'That deadline is too much.');
    await questions.afterSave((await journal.get(entry.id))!);
    expect((await questions.today()).state).toBe('ready');
  });

  test('flying west does not delete a question that was already answered', async () => {
    const { clock, journal, questions } = await start();
    await journal.create({ text: 'Packing.' });
    clock.set('2026-12-02T10:00:00');
    const today = await questions.today();
    if (today.state !== 'ready') throw new Error('expected a question');
    const answer = await journal.create({ text: 'It grew back slowly.', questionId: today.question.id });
    // Lands where it is still the evening before, and writes again.
    clock.set('2026-12-01T20:00:00');
    await questions.afterSave(await journal.create({ text: 'Landed.' }));
    expect((await journal.get(answer.id))!.questionId).toBe(today.question.id);
  });
});
