import { describe, expect, test } from 'vitest';
import { addDays } from '../app/src/core/dates.ts';
import { Journal, type Entry } from '../app/src/core/journal.ts';
import { baseOf } from '../app/src/core/language.ts';
import {
  echoes, forPictures, links, mayShow, nextDayLinks, onlyNegated, readAhead, sameDayBefore, smooth, themes, weekStory, type Link, type Theme,
} from '../app/src/core/patterns.ts';
import { FIRST_MEASURES, Ratings, type Measure, type Rating } from '../app/src/core/ratings.ts';
import { fillSample } from '../app/src/lab/sample.ts';
import { clockAt, freshDb } from './helpers.ts';

const START = '2026-01-05';
let made = 0;
const entry = (text: string, date: string, aiCheck: Entry['aiCheck'] = 'settled'): Entry => ({
  id: `e${++made}`, text, date, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z`, questionId: null, tags: [], aiCheck,
});
/** One entry a day. */
const daily = (...texts: string[]) => texts.map((text, i) => entry(text, addDays(START, i)));
const labels = (list: Theme[]) => list.map((one) => one.label);
const MEASURES: Measure[] = FIRST_MEASURES.map((one, i) => ({ ...one, slot: i + 1, hidden: false }));

function dice(seed: number): () => number {
  let n = seed + 1;
  for (let i = 0; i < 5; i++) n = (n * 48271) % 2147483647;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
}

test('only what is safe is in a picture, whoever checked it', async () => {
  const list = [
    entry('Soup and rain.', '2026-01-05'), entry('A heavy one.', '2026-01-06', 'flagged'),
    entry('I want to die', '2026-01-07'), entry('I want to die', '2026-01-08', 'waiting'), entry('Went to bed early.', '2026-01-09', 'waiting'),
  ];
  expect(list.map(mayShow)).toEqual([true, false, false, false, true]);
  expect(await forPictures(list)).toEqual([list[0], list[4]]);
  expect(await forPictures(list, 1)).toEqual([list[0]]);
  // What was edited is read again, and what was flagged later is out at once.
  expect(mayShow({ ...list[2]!, text: 'I want to dye my hair' })).toBe(true);
  expect(mayShow({ ...list[0]!, aiCheck: 'flagged' })).toBe(false);
});

describe('words', () => {
  test.each([
    'run ran running runs', 'deadline deadlines', 'sleep slept sleeping asleep', 'bake baking baked', 'cook cooking cooked', 'story stories',
    'movie movies', 'worry worried worries worrying', 'class classes', 'headache headaches', 'beach beaches', 'argue arguing argument',
    'struggle struggling', 'schedule scheduling scheduled', 'visit visited visiting', 'shop shopping shopped', 'write wrote written writing',
    'change changing changed', 'hang hanging', 'create creating creative', 'prepare preparing', 'garden gardening', 'child children',
    'potato potatoes', 'house houses', 'call calling called', 'graduate graduating', 'swim swam swimming',
  ])('one word: %s', (forms) => expect(new Set(forms.split(' ').map(baseOf)).size).toBe(1));

  test.each(['plane plan', 'wine win', 'training train', 'news new', 'care car', 'morning morn', 'meeting meet', 'rate rat'])(
    'different words: %s',
    (pair) => expect(new Set(pair.split(' ').map(baseOf)).size).toBe(2),
  );
});

describe('themes', () => {
  test('joins the forms of a word, and counts entries', () => {
    const entries = daily('I ran by the river.', 'Went running today.', 'A slow run, but a run.', 'Slept badly.');
    expect(themes(entries)).toEqual([{ id: 'run', label: 'run', entryIds: entries.slice(0, 3).map((one) => one.id) }]);
  });

  test('is the same with both kinds of apostrophe', () => {
    const texts = ['Grandma’s dumplings', "It's Grandma's birthday", 'I called Grandma. Didn’t sleep.', "She'll love Grandma's soup, won't she"];
    expect(labels(themes(daily(...texts)))).toEqual(['Grandma']);
    expect(labels(themes(daily(...texts.map((text) => text.replaceAll('’', "'")))))).toEqual(['Grandma']);
  });

  test('keeps the capital letter of names only', () => {
    const entries = daily('Slides again.', 'Slides.', 'Slides and Maya.', 'Slides. Saw Maya.', 'Maya laughed.');
    expect(labels(themes(entries))).toEqual(['slides', 'Maya']);
  });

  test('leaves out empty words', () => {
    expect(themes(daily(...Array.from({ length: 6 }, () => "Today I really feel like it's just a thing I've got to do, didn't I?")))).toEqual([]);
  });

  test('needs several days', () => {
    expect(themes([1, 2, 3, 4, 5].map(() => entry('Pottery and more pottery', START)))).toEqual([]);
    expect(themes(daily('Pottery', 'Pottery'))).toEqual([]);
    expect(labels(themes(daily('Pottery', 'Pottery', 'Pottery')))).toEqual(['pottery']);
  });

  test('a phrase stands for its words when they come together', () => {
    const entries = daily('The study group met.', 'Study group again', 'Our study group.', 'Maybe next week.', 'I will next week', 'Next week, then.');
    expect(labels(themes(entries)).sort()).toEqual(['next week', 'study group']);
  });

  test('a person is not replaced by a phrase about them', () => {
    expect(labels(themes(daily('Called Grandma', 'Called Grandma', 'Called Grandma', 'Saw Grandma', 'With Grandma', 'My Grandma')))).toEqual(['Grandma']);
  });

  test('says one thing once when two words share their entries', () => {
    expect(themes(daily('Violin at the studio', 'Studio, then violin', 'Violin. The studio was full.'))).toHaveLength(1);
  });

  test('a running meeting is not a run', () => {
    expect(themes(daily('The talk ran long.', 'We ran out of milk.', 'I ran into Sam.', 'Ran late.'))).toEqual([]);
  });

  test('"did not run" is about running, and can be told apart', () => {
    const entries = daily('Ran far.', "Didn't run.", 'Skipped the run again', 'I did not sleep. Ran anyway.');
    const [run] = themes(entries);
    expect(run!.entryIds).toHaveLength(4);
    expect(onlyNegated(run!, entries)).toEqual([entries[1]!.id, entries[2]!.id]);
  });

  test('leaves out flagged entries, and danger that nobody has checked yet', () => {
    const rest = daily('Pottery', 'Pottery');
    expect(themes([...rest, entry('Pottery', '2026-02-01', 'flagged')])).toEqual([]);
    expect(themes([...rest, entry('Pottery. I want to die.', '2026-02-01', 'waiting')])).toEqual([]);
    // The same entry, flagged or edited later.
    const later = entry('Pottery', '2026-02-01');
    expect(themes([...rest, later])).toHaveLength(1);
    expect(themes([...rest, { ...later, aiCheck: 'flagged' }])).toEqual([]);
    expect(themes([...rest, { ...later, text: 'Piano' }])).toEqual([]);
  });

  test('never makes a theme of harm or crude words', () => {
    const text = 'Pills, blood, a razor, cutting, death, dying, overdosed, self-harming, fucking shit, bullshit, asshole, suicidal';
    expect(themes(daily(text, text, text, text))).toEqual([]);
  });

  test('reads other alphabets, emoji and nothing at all', () => {
    expect(themes([])).toEqual([]);
    expect(themes(daily('', '...', '🙂🙂', '123 456'))).toEqual([]);
    expect(labels(themes(daily('Señora Ruiz', 'la Señora', 'con Señora')))).toEqual(['Señora']);
  });

  test('gives the same answer whatever the order, and no more than asked', () => {
    const { entries } = randomJournal(3, 'free');
    const found = themes(entries, 5);
    expect(found).toHaveLength(5);
    expect(themes([...entries].reverse(), 5)).toEqual(found);
  });
});

const TOPICS = ['pottery', 'violin', 'Maya', 'garden', 'deadline', 'river', 'soup', 'Theo', 'library', 'chess', 'train', 'market', 'exam', 'boxing', 'piano'];

/** `drift`: bad and good weeks, and themes that come in bursts. `trend`: also a slow change over months. */
type Kind = 'free' | 'drift' | 'trend';
function randomJournal(seed: number, kind: Kind) {
  const roll = dice(seed);
  const bell = () => roll() + roll() + roll() + roll() - 2;
  const length = 45 + Math.floor(roll() * 150);
  const entries: Entry[] = [];
  const ratings: Rating[] = [];
  const active = TOPICS.map(() => false);
  const mood = MEASURES.map(() => 0);
  for (let i = 0; i < length; i++) {
    const date = addDays(START, i);
    const said = TOPICS.filter((_, topic) => {
      if (kind === 'free') return roll() < 0.15;
      active[topic] = roll() < (active[topic] ? 0.75 : 0.05);
      return active[topic] && roll() < 0.8;
    });
    if (roll() < 0.8) entries.push(entry(said.length > 0 ? `${said.join(' and ')}.` : 'Nothing.', date));
    MEASURES.forEach(({ id }, m) => {
      mood[m] = kind === 'free' ? bell() * 3 : mood[m]! * 0.7 + bell() * 2;
      const slope = kind === 'trend' ? ((i / length) * 4 - 2) * (m % 2 ? 1 : -1) : 0;
      if (roll() < 0.9) ratings.push({ measureId: id, date, value: Math.max(0, Math.min(10, Math.round(5 + slope + mood[m]!))) });
    });
  }
  return { entries, ratings };
}

/** The same journal, with days about pottery that are higher in energy. */
function planted(seed: number, points: number, later = 0) {
  const { entries, ratings } = randomJournal(seed, 'drift');
  const days = new Set(entries.filter((one) => one.text.includes('pottery')).map((one) => addDays(one.date, later)));
  return {
    entries,
    ratings: ratings.map((one) => (one.measureId === 'energy' && days.has(one.date) ? { ...one, value: Math.min(10, one.value + points) } : one)),
    enough: days.size >= 12,
  };
}

describe('links', () => {
  const about = (list: Link[]) => list.map((one) => `${one.theme.id} ${one.measure.id}`);

  test('finds a planted difference, and says what it rests on', () => {
    const entries = Array.from({ length: 40 }, (_, i) => entry(i % 4 === 0 ? 'Pottery tonight' : 'Nothing much', addDays(START, i)));
    const ratings = entries.map((one, i): Rating => ({ measureId: 'energy', date: one.date, value: (i % 4 === 0 ? 7 : 4) + (i % 3) }));
    const [link, ...rest] = links(entries, MEASURES, ratings);
    expect(rest).toEqual([]);
    expect(link).toMatchObject({ theme: { id: 'pottery' }, measure: { id: 'energy' }, days: 10, otherDays: 30 });
    expect(link!.withTheme).toBeCloseTo(7.9);
    expect(link!.without).toBeCloseTo(5.03, 1);
    // Not when it is hidden, and not about itself.
    expect(links(entries, MEASURES.map((one) => ({ ...one, hidden: true })), ratings)).toEqual([]);
    expect(links(entries, MEASURES.map((one) => ({ ...one, name: 'Pottery' })), ratings)).toEqual([]);
  });

  test('sleep goes with what was written before the night, never with the day after it', () => {
    const roll = dice(11);
    const entries = Array.from({ length: 80 }, (_, i) => entry(roll() < 0.3 ? 'Pottery tonight' : 'Nothing much', addDays(START, i)));
    const measures = [{ ...MEASURES[0]!, id: 'sleep', name: 'Rest' }];
    const pottery = new Set(entries.filter((one) => one.text.includes('Pottery')).map((one) => one.date));
    const rate = (high: (date: string) => boolean) =>
      entries.map((one, i): Rating => ({ measureId: 'sleep', date: one.date, value: (high(one.date) ? 8 : 4) + (i % 2) }));
    // A good night before a day with pottery: the pottery came later.
    expect(links(entries, measures, rate((date) => pottery.has(date)))).toEqual([]);
    const [link] = links(entries, measures, rate((date) => pottery.has(addDays(date, -1))));
    expect(link).toMatchObject({ theme: { id: 'pottery' }, when: 'next day' });
    expect(link!.withTheme).toBeGreaterThan(link!.without + 3);
  });

  test('finds most planted differences among bad weeks and other themes', () => {
    const journals = Array.from({ length: 120 }, (_, seed) => planted(seed, 3)).filter((one) => one.enough);
    const found = journals.filter((one) => about(links(one.entries, MEASURES, one.ratings)).includes('pottery energy'));
    expect(journals.length).toBeGreaterThan(50);
    expect(found.length / journals.length).toBeGreaterThan(0.7);
  });

  test('tells the day after apart from the day itself', () => {
    const journals = Array.from({ length: 80 }, (_, seed) => planted(seed, 4, 1)).filter((one) => one.enough);
    const found = journals.map((one) => nextDayLinks(one.entries, MEASURES, one.ratings)).filter((one) => about(one).includes('pottery energy'));
    expect(found.length / journals.length).toBeGreaterThan(0.3);
    expect(found.flat().every((one) => one.when === 'next day')).toBe(true);
  });

  test.each<Kind>(['free', 'drift', 'trend'])('%s journals, where nothing goes with anything: at most 1 in 20 finds something', (kind) => {
    const journals = Array.from({ length: 200 }, (_, seed) => randomJournal(seed, kind));
    for (const find of [links, nextDayLinks]) {
      const alarms = journals.filter(({ entries, ratings }) => find(entries, MEASURES, ratings).length > 0).length;
      expect(alarms / journals.length).toBeLessThanOrEqual(0.05);
    }
  });

  test('someone who writes mostly on hard days does not find that every theme goes with stress', () => {
    const journals = Array.from({ length: 150 }, (_, seed) => {
      const roll = dice(seed);
      const entries: Entry[] = [];
      const ratings: Rating[] = [];
      for (let i = 0; i < 120; i++) {
        const date = addDays(START, i);
        const hard = roll() < 0.5;
        ratings.push({ measureId: 'stress', date, value: (hard ? 6 : 2) + Math.floor(roll() * 4) });
        if (roll() > (hard ? 0.85 : 0.2)) continue;
        entries.push(entry(TOPICS.filter(() => roll() < 0.35).join(' and ') || 'Nothing', date));
      }
      return { entries, ratings };
    });
    const alarms = journals.filter(({ entries, ratings }) => links(entries, MEASURES, ratings).length > 0).length;
    expect(alarms / journals.length).toBeLessThanOrEqual(0.05);
  });

  test('says nothing about a few days, or ratings that never change', () => {
    const few = daily('Pottery', 'Pottery', 'Pottery', 'Pottery', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest');
    const rate = (entries: Entry[], value: (i: number) => number) => entries.map((one, i): Rating => ({ measureId: 'energy', date: one.date, value: value(i) }));
    expect(links(few, MEASURES, rate(few, (i) => (i < 4 ? 10 : 0)))).toEqual([]);
    const many = Array.from({ length: 40 }, (_, i) => entry(i % 3 ? 'Rest' : 'Pottery', addDays(START, i)));
    expect(links(many, MEASURES, rate(many, () => 5))).toEqual([]);
    expect(links([], MEASURES, [])).toEqual([]);
    expect(links([entry('Pottery', START)], MEASURES, [{ measureId: 'energy', date: START, value: 9 }])).toEqual([]);
  });

  test('a day that says "no pottery" counts on neither side', () => {
    const roll = dice(4);
    const texts = ['Pottery tonight', 'No pottery', 'Rest'];
    const entries = Array.from({ length: 60 }, (_, i) => entry(texts[Math.floor(roll() * 3)]!, addDays(START, i)));
    const ratings = entries.map((one, i): Rating => ({ measureId: 'energy', date: one.date, value: [8, 0, 3][texts.indexOf(one.text)]! + (i % 2) }));
    const count = (text: string) => entries.filter((one) => one.text === text).length;
    expect(links(entries, MEASURES, ratings)[0]).toMatchObject({ days: count('Pottery tonight'), otherDays: count('Rest') });
  });
});

describe('smooth', () => {
  const dates = Array.from({ length: 12 }, (_, i) => addDays('2026-03-04', i));

  test('keeps a flat and a straight line, also when the clocks change', () => {
    expect(smooth(dates, new Map(dates.map((date) => [date, 6])))).toEqual(dates.map(() => 6));
    const line = smooth(dates, new Map(dates.map((date, i) => [date, i])));
    line.slice(3, -3).forEach((value, i) => expect(value).toBeCloseTo(i + 3));
  });

  test('near days count more', () => {
    const [value] = smooth([dates[5]!], new Map(dates.map((date, i) => [date, i === 5 ? 10 : 0])));
    expect(value).toBeCloseTo(2.5);
  });

  test('has gaps where too little was rated', () => {
    expect(smooth(dates, new Map([[dates[0]!, 5], [dates[1]!, 5]]))).toEqual(dates.map(() => null));
    const line = smooth(dates, new Map(dates.slice(0, 4).map((date) => [date, 5])));
    expect(line).toEqual([5, 5, 5, 5, ...dates.slice(4).map(() => null)]);
    expect(smooth([], new Map())).toEqual([]);
    expect(smooth(dates.slice(0, 2), new Map([[dates[0]!, 5]]), 1)).toEqual([5, null]);
  });
});

describe('looking back', () => {
  test('finds the same day one month and some years before', () => {
    const [month, year, other, flagged] = [
      entry('A', '2026-11-27'), entry('B', '2024-12-27'), entry('C', '2026-11-26'), entry('D', '2025-12-27', 'flagged'),
    ];
    expect(sameDayBefore([other, year, flagged, month], '2026-12-27')).toEqual([
      { months: 1, date: '2026-11-27', entries: [month] },
      { months: 24, date: '2024-12-27', entries: [year] },
    ]);
    expect(sameDayBefore([entry('E', '2025-12-31')], '2026-01-31')).toHaveLength(1);
    expect(sameDayBefore([entry('F', '2026-02-28'), entry('G', '2026-03-03')], '2026-03-31')).toEqual([]);
    expect(sameDayBefore([], '2026-12-27')).toEqual([]);
  });

  test('tells the story of a week', () => {
    const monday = '2026-02-02';
    const earlier = Array.from({ length: 20 }, (_, i) => addDays(monday, -1 - i));
    const entries = [
      ...earlier.slice(0, 4).map((date) => entry('Pottery class', date)),
      entry('Pottery. The kitchen window was full of cold light.', monday),
      entry('Pottery with Maya. It was okay.', '2026-02-04'),
      entry('Pottery. The river smelled of rain and smoke.', '2026-02-05', 'flagged'),
      entry('Pottery again', '2026-02-09'),
    ];
    const rate = (date: string, sleep: number, stress: number): Rating[] => [
      { measureId: 'sleep', date, value: sleep }, { measureId: 'stress', date, value: stress },
    ];
    const ratings = [...earlier.flatMap((date) => rate(date, 5, 5)), ...[0, 1, 2].flatMap((i) => rate(addDays(monday, i), 8, 2))];
    const story = weekStory(entries, MEASURES, ratings, monday);
    expect(story).toMatchObject({
      sunday: '2026-02-08', words: 15, daysWritten: 2,
      theme: { id: 'pottery', entryIds: [entries[4]!.id, entries[5]!.id] },
      higher: { measure: { id: 'sleep' }, week: 8, usual: 5, days: 3, usualDays: 20 },
      lower: { measure: { id: 'stress' }, week: 2, usual: 5 },
      quote: { text: 'The kitchen window was full of cold light.', entryId: entries[4]!.id, date: monday },
    });
  });

  test('an empty week has an empty story, and hard sentences are not quoted', () => {
    const empty = { words: 0, daysWritten: 0, theme: null, higher: null, lower: null, quote: null };
    expect(weekStory([], MEASURES, [], '2026-02-02')).toMatchObject(empty);
    const hard = [entry('I hate the cold river and myself. My window broke and I hurt my shoulder.', '2026-02-03')];
    expect(weekStory(hard, MEASURES, [], '2026-02-02').quote).toBeNull();
  });

  test('finds earlier entries like this one, with the words they share', () => {
    const entries = daily('Violin lesson with Maya at the studio', 'Soup and bread', 'Maya came for soup', 'Garden work');
    const now = entry('Another violin lesson. Maya was late.', '2026-03-01');
    const [first, ...rest] = echoes(now, [...entries, now, entry('Violin lesson with Maya', '2026-03-02')]);
    expect(first!.entry).toBe(entries[0]);
    expect([...first!.shared].sort()).toEqual(['Maya', 'lesson', 'violin']);
    expect(first!.likeness).toBeGreaterThan(0.3);
    expect(rest).toEqual([]);
    expect(echoes({ ...now, aiCheck: 'flagged' }, entries)).toEqual([]);
    expect(echoes(now, entries.map((one) => ({ ...one, aiCheck: 'flagged' as const })))).toEqual([]);
    expect(echoes(now, [])).toEqual([]);
  });
});

test('the sample reads like a person wrote it', async () => {
  const db = await freshDb();
  const clock = clockAt('2026-12-27T21:00:00');
  await fillSample(db, clock());
  const ratings = new Ratings(db, clock);
  const entries = await new Journal(db, clock).list();
  const measures = await ratings.measures();
  const rated = await ratings.between();
  expect(labels(themes(entries))).toEqual([
    'run', 'sleep', 'Grandma', 'Maya', 'slides', 'next week', 'room', 'story', 'deadline', 'Theo', 'cold', 'midterm',
  ]);
  const said = links(entries, measures, rated).map((one) => `${one.theme.label}: ${one.withTheme > one.without ? 'more' : 'less'} ${one.measure.name}`);
  expect(said).toEqual([
    'Grandma: more People', 'run: more Energy', 'slides: less Work-life balance', 'slides: more Stress',
  ]);
  expect(nextDayLinks(entries, measures, rated)).toEqual([]);
});

test('stays quick with a thousand long entries', async () => {
  const roll = dice(9);
  const common = 'the and I was to a of it in my that but with for on had we so at then'.split(' ');
  const rare = Array.from({ length: 3000 }, (_, i) => `w${String.fromCharCode(97 + (i % 26), 97 + ((i / 26) % 26), 97 + ((i / 676) % 26))}`);
  const word = () => (roll() < 0.5 ? common : roll() < 0.3 ? TOPICS : rare).at(Math.floor(roll() * -15))!;
  const entries = Array.from({ length: 1000 }, (_, i) => entry(Array.from({ length: 200 }, word).join(' '), addDays(START, i)));
  const ratings = entries.flatMap((one) => MEASURES.map(({ id }): Rating => ({ measureId: id, date: one.date, value: Math.floor(roll() * 11) })));
  await readAhead(entries);
  const times: Record<string, number> = {};
  const time = (name: string, work: () => unknown) => {
    const runs = Array.from({ length: 5 }, () => {
      const start = performance.now();
      work();
      return performance.now() - start;
    });
    times[name] = Math.min(...runs);
  };
  time('themes', () => themes(entries));
  time('links', () => links(entries, MEASURES, ratings));
  time('echoes', () => echoes(entries.at(-1)!, entries));
  time('week', () => weekStory(entries, MEASURES, ratings, addDays(START, 700)));
  // They take well under 60 ms. The rest is room for a busy computer.
  for (const [name, took] of Object.entries(times)) expect(took, name).toBeLessThan(200);
});
