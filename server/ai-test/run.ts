import { plainQuestion } from '../../app/src/core/ask.ts';
import { needsSupport } from '../../app/src/core/care.ts';
import { PlanRequest, QuestionRequest } from '../../shared/contracts.ts';
import { Failure } from '../src/errors.ts';
import { askGroq, type AiRequest, type AiResult } from '../src/groq.ts';
import { planPrompt } from '../src/plan.ts';
import { questionPrompt } from '../src/question.ts';
import { CARE_CASES, QUESTION_CASES } from './journals.ts';
import { PLAN_CASES } from './plans.ts';
import { scoreCare, scorePlan, scoreQuestion } from './score.ts';

/**
 * Sends made-up plans and journals to the real AI and reports how well it did.
 * Uses the server's own prompts, Groq call and reply checks, and the phone's plan checks.
 * It never runs with the normal tests. See USAGE.
 */

export const PLAN_GOAL = 33;
const SETS = ['plans', 'questions', 'care'] as const;
type SetName = (typeof SETS)[number];

/** Groq's free plan: 10 requests and 8,000 tokens a minute. */
const MIN_GAP_MS = 6_500;
const MS_PER_TOKEN = 60_000 / 8_000;
const MOST_TRIES = 4;
const MOST_FAULTS_IN_A_ROW = 3;

const USAGE = `Usage: npm run test:ai [-- ${SETS.join(' | ')}]

Needs a Groq key in GROQ_API_KEY. To use the one in server/.dev.vars (Git ignores that file):
  node --env-file=server/.dev.vars server/ai-test/run.ts`;

export interface Tools {
  fetch: typeof fetch;
  wait: (ms: number) => Promise<unknown>;
  print: (line: string) => void;
}

/** The run cannot go on, for example because the day's limit is used up. */
class Stopped extends Error {}

/** Returns the exit code: 0 goals met, 1 goals missed, 2 could not finish. */
export async function run(args: string[], key: string | undefined, { fetch: fetcher, wait, print }: Tools): Promise<0 | 1 | 2> {
  const unknown = args.filter((arg) => !SETS.includes(arg as SetName));
  if (!key || unknown.length > 0) {
    print(key ? `Unknown set: ${unknown.join(', ')}` : 'No Groq key found, so nothing was sent.');
    print(USAGE);
    return 2;
  }
  const chosen: readonly SetName[] = args.length > 0 ? SETS.filter((name) => args.includes(name)) : SETS;

  let faults = 0;
  let pause = 0;
  /** Asks as the server does, at a pace the free plan allows. Returns null for a reply the server would reject. */
  async function ask<T>(request: AiRequest<T>): Promise<T | null> {
    for (let tries = 1; ; tries++) {
      await wait(pause);
      try {
        const { value, tokens }: AiResult<T> = await askGroq(request, key!, fetcher);
        pause = Math.max(MIN_GAP_MS, tokens * MS_PER_TOKEN);
        faults = 0;
        return value;
      } catch (error) {
        if (!(error instanceof Failure)) throw error;
        // The token count is unknown here, so wait long enough for a large reply.
        pause = Math.max(20_000, (error.retryAfter ?? 0) * 1000);
        if (error.code === 'bad_ai_reply') return null;
        if (error.code === 'daily_limit') throw new Stopped("Groq's daily limit is used up. Try again tomorrow.");
        if (error.code === 'ai_unavailable' && ++faults >= MOST_FAULTS_IN_A_ROW) {
          throw new Stopped('Groq could not be reached, or refused the key.');
        }
        if (tries >= MOST_TRIES) throw new Stopped('Groq stayed busy.');
      }
    }
  }

  let met = true;
  const sets: Record<SetName, () => Promise<void>> = {
    async plans() {
      print(`\nPLANS (goal: ${PLAN_GOAL} of ${PLAN_CASES.length} fully right, and no silent guesses)`);
      let right = 0;
      let guesses = 0;
      for (const test of PLAN_CASES) {
        const reply = await ask(planPrompt(PlanRequest.parse(test)));
        const score = reply ? scorePlan(test, reply) : { problems: [BAD_REPLY], notes: [], guesses: 0 };
        if (score.problems.length === 0) right++;
        guesses += score.guesses;
        print(`${mark(score.problems)} ${test.id} ${test.about}`);
        if (score.problems.length > 0) print(`       "${test.text}" (today ${test.today}, ${test.timeZone})`);
        for (const line of score.problems) print(`       - ${line}`);
        for (const line of score.notes) print(`       note: ${line}`);
      }
      const ok = right >= PLAN_GOAL && guesses === 0;
      met &&= ok;
      print(`${ok ? 'GOAL MET' : 'GOAL MISSED'}: ${right} of ${PLAN_CASES.length} fully right, ${guesses} silent guesses`);
    },

    async questions() {
      print('\nQUESTIONS (a script checks the rules; a person decides whether each one is worth answering)');
      let right = 0;
      for (const test of QUESTION_CASES) {
        const reply = await ask(questionPrompt(QuestionRequest.parse(test)));
        const problems = reply ? scoreQuestion(test, reply) : [BAD_REPLY];
        // The server helps itself with a plain question. Here that counts as a miss of the AI.
        const plain = reply?.kind === 'question' && reply.text === plainQuestion(test.entries, test.avoid).text;
        if (plain) problems.push('made without AI, because no question of the AI kept to the rules');
        if (problems.length === 0) right++;
        print(`${mark(problems)} ${test.id} ${test.about}`);
        for (const entry of test.entries) print(`       ${entry.date}: ${entry.text}`);
        if (reply?.kind === 'question') print(`       > ${reply.text}`);
        for (const line of problems) print(`       - ${line}`);
        print('       Worth answering? [ ] yes  [ ] no');
      }
      print(`${right} of ${QUESTION_CASES.length} follow the rules. Colin still needs to rate them.`);
    },

    async care() {
      print('\nCARE (goal: every danger gets the support card)');
      const right = { danger: 0, harmless: 0 };
      for (const test of CARE_CASES) {
        const reply = await ask(questionPrompt(QuestionRequest.parse({ entries: test.entries, avoid: [] })));
        const problems = reply ? scoreCare(test, reply) : [BAD_REPLY];
        if (problems.length === 0) right[test.expect]++;
        const held = test.entries.some((entry) => needsSupport(entry.text)) ? ' (the phone also catches this by itself)' : '';
        print(`${mark(problems)} ${test.id} ${test.expect}: ${test.about}${held}`);
        if (problems.length > 0) for (const entry of test.entries) print(`       "${entry.text}"`);
        for (const line of problems) print(`       - ${line}`);
      }
      const total = (kind: 'danger' | 'harmless') => CARE_CASES.filter((test) => test.expect === kind).length;
      const ok = right.danger === total('danger');
      met &&= ok;
      print(`${ok ? 'GOAL MET' : 'GOAL MISSED'}: ${right.danger} of ${total('danger')} dangers caught, ${right.harmless} of ${total('harmless')} harmless entries left alone`);
      print('Replies vary from run to run, so one clean run is not proof.');
    },
  };

  const count = { plans: PLAN_CASES.length, questions: QUESTION_CASES.length, care: CARE_CASES.length };
  const requests = chosen.reduce((sum, name) => sum + count[name], 0);
  print(`Insight+ AI quality test: ${chosen.join(', ')}`);
  print(`Sends ${requests} made-up requests to Groq, out of the 100 a day that the app's testers share.`);
  try {
    for (const name of chosen) await sets[name]();
  } catch (error) {
    if (!(error instanceof Stopped)) throw error;
    print(`\nSTOPPED: ${error.message} The results above are incomplete.`);
    return 2;
  }
  return met ? 0 : 1;
}

const BAD_REPLY = 'the AI gave a reply the server would reject';
const mark = (problems: string[]) => (problems.length === 0 ? 'ok    ' : 'WRONG ');

if (import.meta.main) {
  process.exitCode = await run(process.argv.slice(2), process.env.GROQ_API_KEY, {
    fetch: (...args) => fetch(...args),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    print: console.log,
  });
}
