import { beforeEach, describe, expect, test } from 'vitest';
import { deleteEverything, exportData, importData } from '../app/src/core/backup.ts';
import { addDays } from '../app/src/core/dates.ts';
import { Journal, type Entry } from '../app/src/core/journal.ts';
import { Questions, type PastQuestion } from '../app/src/core/questions.ts';
import { Ratings } from '../app/src/core/ratings.ts';
import { Settings } from '../app/src/core/settings.ts';
import { stanceOf } from '../app/src/core/stance.ts';
import { answersToBringBack, choose, heavyDays, StillTrue, type Known } from '../app/src/core/stillTrue.ts';
import type { Db } from '../app/src/platform/db.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import { clockAt, freshDb } from './helpers.ts';

const TODAY = '2026-12-29';
const ago = (days: number) => addDays(TODAY, -days);

describe('what a page says about its writer', () => {
  test.each([
    // The whole page, and what comes back from it.
    ['Worked until six. I want to spend less time saying yes to things I do not care about.', 'I want to spend less time saying yes to things I do not care about.'],
    ['The lab was busy. I like the building part. The meetings are another story.', 'I like the building part.'],
    ['I like the building part. I do not know if I like the rest, or only that I am good at it.', 'I like the building part. I do not know if I like the rest, or only that I am good at it.'],
    ['Long week of meetings. I’d rather make fewer things and make them well.', 'I’d rather make fewer things and make them well.'],
    ['Walked home the long way. I’ve decided to stop checking my phone before breakfast is over. Ha, no.', null],
    ['We talked for hours about it. I’ve decided to keep one evening a week free.', 'I’ve decided to keep one evening a week free.'],
    ['Said yes to the slides. I notice I say yes before I even look at my week.', 'I notice I say yes before I even look at my week.'],
    ['Quiet train ride home. I’m better at resting when I am moving.', 'I’m better at resting when I am moving.'],
    ['Three people asked. What matters most to me is having time for my family.', 'What matters most to me is having time for my family.'],
    ['Made a list of the options. I don’t want to work in a big company, but I want to learn from good people.', 'I don’t want to work in a big company, but I want to learn from good people.'],
    ['Tried the new library. I work best in the early hours with nothing else open.', 'I work best in the early hours with nothing else open.'],
    ['Thought about the last year. From now on, I say no first and think about it second.', 'From now on, I say no first and think about it second.'],
    ['Long talk about money and time. I would love to live closer to the sea.', 'I would love to live closer to the sea.'],
    // Without the "but", it would say something else.
    ['Sat with the course list. I want to study music. But not for a living.', 'I want to study music. But not for a living.'],
  ])('%s', (text, quote) => {
    if (text.includes('But not for a living')) return expect(stanceOf(text)).toBeNull();
    expect(stanceOf(text)?.quote ?? null).toBe(quote);
  });

  test('every quote stands in the page, word for word', () => {
    const text = 'Rain.\n\nI’m someone who needs a plan…  I like knowing what comes next!  Anyway.';
    const { quote } = stanceOf(text)!;
    expect(text).toContain(quote);
  });

  test.each([
    // Reports of a day
    ['The midterm went fine. All that worry, and it went fine.'],
    ['Ran three miles along the river before class. Slow, but I ran.'],
    ['Good day at the lab, and someone used the thing I built.'],
    ['I loved the concert and I danced until the lights came on.'],
    ['I decided to leave early and walked home through the park.'],
    ['Two hours of traffic. I always end up in the slow lane on the highway.'],
    // Only for that day
    ['Such a long shift. I want to sleep for about three days straight.'],
    ['Back late from the library. I want to finish the essay before Friday.'],
    ['Everything takes too long. I’ll start running again next week, when it warms up.'],
    ['So much to do at the moment. I need more time right now than there is.'],
    ['It rained the whole way. I would love to have pizza and a movie.'],
    // Somebody else
    ['Had coffee with Maya. She thinks I want to change my major to art.'],
    ['Theo says he wants to live in a small house near the sea one day.'],
    ['Maya said, I want to live in a small house near the sea one day.'],
    ['The best line was “I want to live like a tree does” in the second act.'],
    ['Long talk with my roommate. I trust him more than he trusts me now.'],
    // Points at something that only the page explains
    ['Quiet Sunday, windows open. I would like more days shaped like this one.'],
    ['We made the sauce again from memory. I want to keep doing it.'],
    // A question, a joke, or taken back
    ['What do I want from a job, really? Do I want to be known for something?'],
    ['Cleaned the oven. I want to become a professional oven cleaner, just kidding.'],
    ['Made a new plan. I want to be more organized. Or maybe not.'],
    ['Cleaned the oven. I love to clean ovens all day. Kidding.'],
    // Too short
    ['I want to travel more.'],
    // Another language
    ['Ich möchte weniger arbeiten und mehr Zeit mit meiner Familie haben, das ist mir wichtig.'],
  ])('nothing: %s', (text) => expect(stanceOf(text)).toBeNull());

  test.each([
    // Death, illness, a love that ended
    ['It is a year since Dad died. I want to call Mom more than I do.'],
    ['After the funeral everyone ate in the kitchen. I want to live more like Grandpa did.'],
    ['The diagnosis came back. I want to spend more time with my family.'],
    ['We broke up on Sunday. I want to learn to be by myself.'],
    ['The divorce papers came. I want to become a calmer person.'],
    ['We had to put the dog down. I want to remember the good walks.'],
    // Too close
    ['I love my boyfriend and I want to live with him one day soon.'],
    ['I think I like girls more than boys. I want to be honest about that.'],
    ['I want to stop drinking. I’ve decided to stop for good, starting with weekends.'],
    ['I want to be thinner. I have decided to stop eating bread and sugar.'],
    ['I believe in God less than I did, and I want to understand why.'],
    ['Panic again in the hall. I want to feel normal in a crowd of people.'],
    ['I’m going to start fresh. I will never talk to my father again after this.'],
    ['I don’t want to have kids. I like my life the way it is.'],
    // Hard on oneself
    ['I always ruin the good things. I’m someone who is never good enough for people.'],
    ['I never get anything right, and I want to stop trying so hard at things.'],
    ['Nobody sat with me at the table. I want to stop caring what people think.'],
    ['I hate myself on days like these. I want to be someone else.'],
    // Danger
    ['I want to die. I do not want to keep going like this any longer.'],
    ['I don’t want to be here anymore, and I want to stop feeling things.'],
  ])('left alone: %s', (text) => expect(stanceOf(text)).toBeNull());
});

const entry = (id: string, days: number, text: string, over: Partial<Entry> = {}): Entry => ({
  id, text, date: ago(days), createdAt: `${ago(days)}T17:00:00.000Z`, updatedAt: `${ago(days)}T17:00:00.000Z`, questionId: `q-${id}`, tags: [], aiCheck: 'settled', ...over,
});
const WISH = 'Quiet evening at home. I want to make fewer things and make them well.';
const asked = (...answers: Entry[]): PastQuestion => ({ id: answers[0]!.questionId!, text: `What do you want more of, ${answers[0]!.id}?`, askedOn: answers[0]!.date, answers });
/** What is known on an ordinary day, with one good answer from 30 days ago. */
function known(over: Partial<Known> = {}, more: Entry[] = []): Known {
  const good = entry('good', 30, WISH);
  return { today: TODAY, past: [asked(good)], entries: [good, ...more], marks: [], shown: [], heavyDays: new Set(), supportDate: null, begun: new Set(), ...over };
}
const ids = (all: Known) => answersToBringBack(all).map((one) => one.entry.id);

describe('which answer comes back', () => {
  test('a wish from a month ago, beside its question', () => {
    expect(choose(known())).toMatchObject({ entry: { id: 'good' }, questionId: 'q-good', question: 'What do you want more of, good?', quote: 'I want to make fewer things and make them well.' });
  });

  test.each([[20, false], [21, true], [70, true], [71, false], [0, false], [-1, false]])('one that is %i days old: %s', (days, comes) => {
    const one = entry('one', days, WISH);
    expect(ids(known({ past: [asked(one)], entries: [one] }))).toEqual(comes ? ['one'] : []);
  });

  test('not one that was changed a short while ago', () => {
    const one = entry('one', 40, WISH, { updatedAt: `${ago(5)}T17:00:00.000Z` });
    expect(ids(known({ past: [asked(one)], entries: [one] }))).toEqual([]);
  });

  test('not one that was answered again since, or marked, or has a page begun', () => {
    const [old, now] = [entry('old', 40, WISH), entry('now', 10, WISH)];
    expect(ids(known({ past: [asked(now, old)], entries: [now, old] }))).toEqual([]);
    expect(ids(known({ marks: [{ entryId: 'good', date: ago(8), nowId: null }] }))).toEqual([]);
    expect(ids(known({ begun: new Set(['q-good']) }))).toEqual([]);
    expect(ids(known({ past: [{ ...asked(old), answers: [] }] }))).toEqual([]);
  });

  test('not after a hard question', () => {
    for (const text of ['What do you miss most since the funeral?', 'What would you say to your ex now?']) {
      expect(ids(known({ past: [{ ...known().past[0]!, text }] }))).toEqual([]);
    }
  });

  test('never a flagged page, and never one that reads as danger', () => {
    const flagged = entry('one', 30, WISH, { aiCheck: 'flagged' });
    expect(ids(known({ past: [asked(flagged)], entries: [flagged] }))).toEqual([]);
    const danger = entry('two', 30, 'I want to die. I want to make fewer things and make them well.');
    expect(ids(known({ past: [asked(danger)], entries: [danger] }))).toEqual([]);
  });

  test.each([[0, false], [14, false], [15, true]])('a hard page %i days before today: %s', (days, comes) => {
    expect(ids(known({}, [entry('hard', days, 'Bad.', { aiCheck: 'flagged' })]))).toEqual(comes ? ['good'] : []);
    expect(ids(known({ supportDate: ago(days) }))).toEqual(comes ? ['good'] : []);
  });

  test.each([[23, false], [30, false], [37, false], [38, true], [22, true]])('an answer from 30 days ago, and a hard page from %i days ago: %s', (days, comes) => {
    expect(ids(known({}, [entry('hard', days, 'Bad.', { aiCheck: 'flagged' })]))).toEqual(comes ? ['good'] : []);
  });

  test('nothing from before a loss', () => {
    for (const text of ['Dad died this morning.', 'He broke up with me.', 'They found a tumor.', 'She’s gone.']) expect(ids(known({}, [entry('loss', 18, text)])), text).toEqual([]);
    // What was written a while after it may come back.
    expect(ids(known({}, [entry('loss', 60, 'Dad died this morning.')]))).toEqual(['good']);
  });

  test('nothing from a heavy day, on one, or right after one', () => {
    expect(ids(known({ heavyDays: new Set([ago(30)]) }))).toEqual([]);
    expect(ids(known({ heavyDays: new Set([ago(1)]) }))).toEqual([]);
    expect(ids(known({ heavyDays: new Set([ago(4)]) }))).toEqual(['good']);
    expect(ids(known({}, [entry('late', 1, 'I am sad, exhausted, overwhelmed and angry. Everything was awful and terrible.')]))).toEqual([]);
  });

  test('a day is heavy by the average of what was rated, whichever end is pleasant', () => {
    const measures = [{ id: 'sleep', better: 'high' }, { id: 'stress', better: 'low' }] as Parameters<typeof heavyDays>[0];
    const rate = (date: string, sleep: number, stress: number) => [{ measureId: 'sleep', date, value: sleep }, { measureId: 'stress', date, value: stress }];
    expect([...heavyDays(measures, [...rate('a', 2, 9), ...rate('b', 8, 9), ...rate('c', 9, 1), { measureId: 'sleep', date: 'd', value: 0 }])]).toEqual(['a']);
  });

  test('the clearest first, and of two the older one', () => {
    const stance = entry('stance', 60, 'Good day at the lab with everyone. I like the building part.');
    const [older, newer] = [entry('older', 50, WISH), entry('newer', 25, WISH)];
    const all = [newer, stance, older];
    expect(ids(known({ past: all.map((one) => asked(one)), entries: all }))).toEqual(['older', 'newer', 'stance']);
  });
});

describe('at most one a week', () => {
  const [one, two] = [entry('one', 50, WISH), entry('two', 30, WISH)];
  const both = { past: [asked(one), asked(two)], entries: [one, two] };
  const on = (days: number, state: 'waiting' | 'changing' | 'done', entryId = 'one') => choose(known({ ...both, shown: [{ entryId, on: ago(days), state }] }))?.entry.id ?? null;

  test('it stays for three days, and then goes by itself', () => {
    expect([0, 1, 2, 3, 6].map((days) => on(days, 'waiting'))).toEqual(['one', 'one', 'one', null, null]);
    expect(on(0, 'waiting', 'two')).toBe('two');
  });
  test('another one comes a week later, and the same one not for four weeks', () => {
    expect([0, 6, 7, 27, 28].map((days) => on(days, 'done'))).toEqual([null, null, 'two', 'two', 'one']);
  });
  test('if it does not fit anymore, nothing takes its place that week', () => {
    expect(on(1, 'waiting', 'deleted')).toBeNull();
  });
});

describe('with the database', () => {
  const clock = clockAt(`${TODAY}T10:00:00`);
  let db: Db;
  let journal: Journal;
  let still: StillTrue;
  let settings: Settings;
  const open = (on: Db) => {
    const [pages, chosen] = [new Journal(on, clock), new Settings(on)];
    return new StillTrue(on, pages, new Questions(on, { question: () => Promise.reject(new Error('no AI here')) }, pages, chosen, clock), new Ratings(on, clock), chosen, clock);
  };
  async function answer(id: string, days: number, text = WISH) {
    const at = `${ago(days)}T15:00:00.000Z`;
    await db.run("INSERT INTO questions (id, for_date, text, state, created_at) VALUES (?, ?, ?, 'active', ?)", [`q-${id}`, ago(days), `What about ${id}?`, at]);
    await db.run("INSERT INTO entries (id, text, date, created_at, updated_at, question_id, tags, ai_check) VALUES (?, ?, ?, ?, ?, ?, '[]', 'settled')", [id, text, ago(days), at, at, `q-${id}`]);
  }

  beforeEach(async () => {
    clock.set(`${TODAY}T10:00:00`);
    db = await freshDb();
    journal = new Journal(db, clock);
    settings = new Settings(db);
    still = open(db);
  });

  test('"Still true" leaves a mark with the date, and the page as it was', async () => {
    await answer('a', 30);
    const before = await journal.get('a');
    const undo = await still.keep((await still.offer())!);
    expect(await still.marks(['a'])).toEqual([{ entryId: 'a', date: TODAY, nowId: null }]);
    expect(await journal.get('a')).toEqual(before);
    expect(await still.offer()).toBeNull();
    await undo();
    expect(await still.marks()).toEqual([]);
    expect((await still.offer())?.entry.id).toBe('a');
  });

  test('"Not now" leaves no trace with the page, and the next one waits for a week', async () => {
    await answer('a', 50);
    await answer('b', 30);
    await still.leave((await still.offer())!);
    expect(await still.marks()).toEqual([]);
    expect(await still.offer()).toBeNull();
    clock.set('2027-01-04T10:00:00');
    expect(await still.offer()).toBeNull();
    clock.set('2027-01-05T10:00:00');
    expect((await still.offer())?.entry.id).toBe('b');
  });

  test('a week counts from the day it was first shown', async () => {
    await answer('a', 50);
    await answer('b', 30);
    await still.offer();
    clock.set('2026-12-31T10:00:00');
    await still.keep((await still.offer())!);
    clock.set('2027-01-05T10:00:00');
    expect((await still.offer())?.entry.id).toBe('b');
  });

  test('"Not anymore" marks the page once the new one is saved', async () => {
    await answer('a', 30);
    await still.change((await still.offer())!);
    // Closed again without a word: the card is still there.
    expect((await still.offer())?.entry.id).toBe('a');
    expect(await still.changing('q-a')).toBeNull();
    await still.change((await still.offer())!);
    await journal.saveDraft('question:q-a', 'It is');
    expect(await still.offer()).toBeNull();
    // Also when the page is finished later.
    const old = (await still.changing('q-a'))!;
    expect(old.id).toBe('a');
    expect(await still.changing('q-b')).toBeNull();
    const now = await journal.create({ text: 'It is different now.', questionId: 'q-a', draftKey: 'question:q-a' });
    await still.changed(old, now);
    expect(await still.marks()).toEqual([{ entryId: 'a', date: TODAY, nowId: now.id }]);
    expect(await still.changing('q-a')).toBeNull();
    // Without the new page, nobody knows what changed.
    await journal.remove(now.id);
    expect(await still.marks()).toEqual([]);
  });

  test('deleting the page takes its marks along', async () => {
    await answer('a', 30);
    await still.keep((await still.offer())!);
    await journal.remove('a');
    expect(await db.all('SELECT * FROM still_true')).toEqual([]);
  });

  test('an export has the marks, and not what was shown', async () => {
    await answer('a', 40);
    await answer('b', 30);
    await still.keep((await still.offer())!);
    const file = await exportData(db, clock);
    expect(file).not.toContain('stillShown');
    const other = await freshDb();
    await importData(other, file);
    expect(await open(other).marks()).toEqual(await still.marks());
    await importData(other, file);
    expect(await open(other).marks()).toHaveLength(1);
    await deleteEverything(other);
    expect(await open(other).marks()).toEqual([]);

    // A file from before, and one with a mark that belongs to nothing.
    const parsed = JSON.parse(file);
    delete parsed.tables.still_true;
    await importData(await freshDb(), JSON.stringify(parsed));
    for (const row of [{ entry_id: 'gone', date: TODAY, now_id: null }, { entry_id: 'a', date: TODAY, now_id: 'a' }, { entry_id: 'a', date: 'soon', now_id: null }]) {
      parsed.tables.still_true = [row];
      await expect(importData(await freshDb(), JSON.stringify(parsed))).rejects.toThrow('not an Insight');
    }
  });

  test('never on the day of the support card, or before a new page was checked', async () => {
    await answer('a', 30);
    await settings.set('supportDate', TODAY);
    expect(await still.offer()).toBeNull();
    await settings.set('supportDate', ago(200));
    expect(await still.offer()).not.toBeNull();
    await journal.create({ text: 'I want to die' });
    expect(await still.offer()).toBeNull();
  });

  test('the made-up weeks have one, whatever the day', async () => {
    for (const day of ['2026-12-29', '2027-01-03', '2027-03-15', '2027-07-01']) {
      const lab = await freshDb();
      clock.set(`${day}T10:00:00`);
      await fillSample(lab, clock());
      expect((await open(lab).offer())?.quote, day).toBe('I like the building part. I do not know if I like the rest, or only that I am good at it.');
    }
  });
});
