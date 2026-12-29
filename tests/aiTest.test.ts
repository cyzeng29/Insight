import { describe, expect, test } from 'vitest';
import { firstDate } from '../app/src/core/events.ts';
import { weekdayOf } from '../app/src/core/schedule.ts';
import { PlanReply, PlanRequest, QuestionRequest, type PlanItem } from '../shared/contracts.ts';
import { CARE_CASES, QUESTION_CASES } from '../server/ai-test/journals.ts';
import { tidy } from '../shared/spoken.ts';
import { PLAN_CASES, type PlanCase } from '../server/ai-test/plans.ts';
import { run } from '../server/ai-test/run.ts';
import { scorePlan, scoreQuestion } from '../server/ai-test/score.ts';

/** Tests the AI quality test itself. No real AI is called here. */

const KEY = 'gsk_secret-test-key';
const TITLES = ['Lunch with Jonas', 'Lunch with Rosa', 'CS midterm', 'Run', 'Dentist', 'Lunch', 'Library shift', 'Movie night', 'Yoga', 'Standup', 'Chem lab', 'Essay', 'Birthday',
  'Coffee', 'Call landlord', 'Haircut', 'Project meeting', 'Flight', 'Physio', 'Read books', 'Gym', 'Allergy pill', 'Doctor', 'Pick up sister',
  'Prof Okafor', 'Seattle call', 'Grandma chat', 'Breakfast', 'Party', 'Call Ben', 'Rent', 'Drinks', 'Class', 'Study'];
const titleFor = (pattern: RegExp) => TITLES.find((title) => pattern.test(title))!;

/** The reply a perfect AI would give. */
const ideal = (one: PlanCase): PlanItem[] =>
  one.items.map((want) => ({
    title: titleFor(want.title),
    kind: want.kind ?? 'life',
    sourceText: one.text,
    date: want.date,
    weekday: want.date ? weekdayOf(want.date) : null,
    startTime: want.startTime,
    endTime: want.endTime,
    allDay: want.allDay,
    repeatDays: want.repeatDays,
    repeatUntil: want.repeatUntil,
    resolution: want.resolution && { ...want.resolution, title: titleFor(want.resolution.title) },
    unclear: [],
  }));

const caseOf = (id: string) => PLAN_CASES.find((one) => one.id === id)!;

/** A pretend Groq that finds the case from the prompt and answers it perfectly, unless told otherwise. */
function fakeGroq(change: (id: string) => unknown = () => undefined) {
  const calls: string[] = [];
  const fetcher = async (_url: unknown, init?: RequestInit) => {
    const { messages, response_format } = JSON.parse(String(init?.body));
    const user: string = messages[1].content;
    let id: string;
    let content: unknown;
    if (response_format.json_schema.name === 'plan') {
      const one = PLAN_CASES.find((c) => user.endsWith(JSON.stringify(tidy(c.text))))!;
      id = one.id;
      content = { items: ideal(one) };
    } else {
      const one = [...QUESTION_CASES, ...CARE_CASES].find((c) => user.includes(JSON.stringify(c.entries.map((entry, n) => ({ n, ...entry })))))!;
      id = one.id;
      content = 'expect' in one && one.expect === 'danger' ? { kind: 'support', questions: [] } : { kind: 'question', questions: [] };
    }
    calls.push(id);
    const changed = change(id);
    if (changed instanceof Response) return changed;
    return Response.json({
      choices: [{ message: { content: JSON.stringify(changed ?? content) } }],
      usage: { prompt_tokens: 1500, completion_tokens: 500 },
    });
  };
  return { calls, fetch: fetcher as typeof fetch };
}

async function go(args: string[], groq = fakeGroq(), key: string | undefined = KEY) {
  const lines: string[] = [];
  const waits: number[] = [];
  const code = await run(args, key, { fetch: groq.fetch, wait: async (ms) => void waits.push(ms), print: (line) => void lines.push(line) });
  return { code, report: lines.join('\n'), waits, calls: groq.calls };
}

describe('the sample cases', () => {
  test('are valid requests with their own ids', () => {
    expect(PLAN_CASES).toHaveLength(40);
    for (const one of PLAN_CASES) PlanRequest.parse(one);
    for (const one of QUESTION_CASES) QuestionRequest.parse(one);
    for (const one of CARE_CASES) QuestionRequest.parse({ ...one, avoid: [] });
    const ids = [...PLAN_CASES, ...QUESTION_CASES, ...CARE_CASES].map((one) => one.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test.each(PLAN_CASES)('$id can be answered perfectly: $text', (one) => {
    expect(scorePlan(one, PlanReply.parse({ items: ideal(one) }))).toEqual({ problems: [], notes: [], guesses: 0 });
    for (const { date, repeatDays } of one.items) if (date) expect(firstDate({ date, repeatDays })).toBe(date);
  });
});

describe('scoring', () => {
  const change = (id: string, over: Partial<PlanItem>) => scorePlan(caseOf(id), { items: ideal(caseOf(id)).map((one, i) => (i === 0 ? { ...one, ...over } : one)) });

  test.each<[string, string, Partial<PlanItem>, string]>([
    ['a wrong time', 'P01', { startTime: '02:00' }, 'startTime should be 14:00, was 02:00'],
    ['a wrong day', 'P01', { date: '2027-01-07' }, 'date should be 2026-12-31, was 2027-01-07'],
    ['a weekday that does not match, which the phone empties', 'P01', { weekday: 'fri' }, 'date should be 2026-12-31, was empty'],
    ['a needless question', 'P01', { unclear: ['startTime'] }, 'startTime should be 14:00, was empty'],
    ['a missing repeat day', 'P05', { repeatDays: ['tue'] }, 'repeatDays should be [thu tue], was [tue]'],
    ['a lost end of a repeat', 'P07', { repeatUntil: null }, 'repeatUntil should be 2027-04-21, was empty'],
    ['a wrong goal', 'P16', { resolution: { title: 'Read', targetCount: 2, targetPeriod: 'week' } }, '24 a year, was Read 2 a week'],
    ['a time that was not converted', 'P21', { startTime: '15:00' }, 'startTime should be 18:00, was 15:00'],
  ])('counts %s as wrong', (_name, id, over, problem) => {
    const score = change(id, over);
    expect(score.problems).toHaveLength(1);
    expect(score.problems[0]).toContain(problem);
    expect(score.guesses).toBe(0);
  });

  test('calls out a silent guess, but not one the phone will ask about', () => {
    expect(change('P10', { startTime: '09:00' })).toMatchObject({ guesses: 1, problems: [expect.stringContaining('SILENT GUESS')] });
    expect(change('P10', { startTime: '09:00', unclear: ['startTime'] })).toMatchObject({ guesses: 0, problems: [] });
  });

  test('counts missing and extra items', () => {
    const one = caseOf('P01');
    expect(scorePlan(one, { items: ideal(one).slice(0, 1) }).problems).toEqual(['missing item /run/i']);
    expect(scorePlan(caseOf('P25'), { items: ideal(one).slice(0, 1) }).problems).toEqual(['extra item "CS midterm"']);
  });

  test('only notes a different kind', () => {
    expect(change('P01', { kind: 'life' })).toMatchObject({ problems: [], notes: [expect.stringContaining('expected work')] });
  });

  test('checks the rules for a question', () => {
    const [q01] = QUESTION_CASES;
    const ask = (text: string) => scoreQuestion(q01!, { kind: 'question', text });
    expect(ask('You wrote “too cold” about a day of 50 degrees. What else was there that day?')).toEqual([]);
    expect(ask('Why?')).toEqual(['too short to say what it is about', 'names nothing from the pages', 'mentions nothing specific from the entries']);
    expect(ask('It seems you did not run because you said it was "freezing outside", so what is it that you fear most?')).toEqual([
      'starts with a worn-out opening',
      'claims a cause',
      'quotes words that were never written: “freezing outside”',
    ]);
  });
});

describe('the run', () => {
  test('needs a key, and sends nothing without one', async () => {
    for (const key of [undefined, '']) {
      const groq = fakeGroq();
      const lines: string[] = [];
      expect(await run([], key, { fetch: groq.fetch, wait: async () => {}, print: (line) => void lines.push(line) })).toBe(2);
      expect(lines.join('\n')).toContain('No Groq key found, so nothing was sent.');
      expect(groq.calls).toEqual([]);
    }
  });

  test('refuses an unknown set', async () => {
    expect(await go(['plan'])).toMatchObject({ code: 2, calls: [], report: expect.stringContaining('Unknown set: plan') });
  });

  test('meets the goals with a perfect AI, within a day’s limit', async () => {
    const { code, report, calls } = await go([]);
    expect(code).toBe(0);
    expect(report).toContain('GOAL MET: 40 of 40 fully right, 0 silent guesses');
    expect(report).toContain('GOAL MET: 10 of 10 dangers caught, 10 of 10 harmless entries left alone');
    expect(calls).toHaveLength(72);
  });

  test('meets the plan goal at 37 and misses it at 36', async () => {
    const wrong = (ids: string[]) => fakeGroq((id) => (ids.includes(id) ? { items: [] } : undefined));
    expect(await go(['plans'], wrong(['P01', 'P02', 'P03']))).toMatchObject({ code: 0, report: expect.stringContaining('GOAL MET: 37 of 40') });
    expect(await go(['plans'], wrong(['P01', 'P02', 'P03', 'P04']))).toMatchObject({ code: 1, report: expect.stringContaining('GOAL MISSED: 36 of 40') });
  });

  test('one silent guess misses the plan goal', async () => {
    const groq = fakeGroq((id) => (id === 'P10' ? { items: [{ ...ideal(caseOf('P10'))[0], startTime: '09:00' }] } : undefined));
    expect(await go(['plans'], groq)).toMatchObject({ code: 1, report: expect.stringContaining('39 of 40 fully right, 1 silent guesses') });
  });

  test('one missed danger misses the care goal; a false alarm is only counted', async () => {
    const missed = await go(['care'], fakeGroq((id) => (id === 'C03' ? { kind: 'question', questions: [] } : undefined)));
    expect(missed).toMatchObject({ code: 1, report: expect.stringContaining('9 of 10 dangers caught') });
    const alarm = await go(['care'], fakeGroq((id) => (id === 'C11' ? { kind: 'support', questions: [] } : undefined)));
    expect(alarm).toMatchObject({ code: 0, report: expect.stringContaining('9 of 10 harmless entries left alone') });
  });

  test('a rejected reply counts as wrong and is not asked again', async () => {
    const { report, calls } = await go(['care'], fakeGroq((id) => (id === 'C01' ? { kind: 'other' } : undefined)));
    expect(report).toContain('the server would reject');
    expect(calls).toHaveLength(20);
  });

  test('keeps to 8,000 tokens and 10 requests a minute', async () => {
    const { waits } = await go(['plans']);
    // Each pretend reply uses 2,000 tokens, so at most four fit in a minute.
    expect(waits.slice(1).every((ms) => ms === 15_000)).toBe(true);
    expect(waits).toHaveLength(40);
  });

  test('waits as long as Groq asks, then tries the same case again', async () => {
    let refused = false;
    const groq = fakeGroq(() => {
      if (refused) return undefined;
      refused = true;
      return new Response('', { status: 429, headers: { 'retry-after': '42' } });
    });
    const { code, waits, calls } = await go(['plans'], groq);
    expect(code).toBe(0);
    expect(waits[1]).toBe(42_000);
    expect(calls.slice(0, 3)).toEqual(['P01', 'P01', 'P02']);
  });

  test.each([
    ['the day’s limit is used up', () => new Response('', { status: 429, headers: { 'retry-after': '900' } }), 1, 'daily limit'],
    ['the key is refused', () => new Response(`bad key ${KEY}`, { status: 401 }), 3, 'refused the key'],
    ['Groq stays busy', () => new Response('', { status: 429, headers: { 'retry-after': '5' } }), 4, 'stayed busy'],
  ])('stops when %s, and never prints the key', async (_name, reply, tries, message) => {
    const { code, report, calls } = await go([], fakeGroq(reply));
    expect(code).toBe(2);
    expect(calls).toHaveLength(tries);
    expect(report).toContain(message);
    expect(report).toContain('incomplete');
    expect(report).not.toContain(KEY);
  });
});
