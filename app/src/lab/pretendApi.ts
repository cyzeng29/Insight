import type { QuestionRequest } from '../../../shared/contracts.ts';
import { readPlans } from '../core/planWords.ts';
import type { InsightApi } from '../platform/api.ts';

/** Each belongs to words of the made-up weeks, and is only asked about an entry that has them. */
const QUESTIONS: [words: RegExp, text: string][] = [
  [/belongs to nobody/, 'You want one evening that belongs to nobody. What would you have to move to keep it?'],
  [/extra shift/, 'You said no to one extra shift and felt tall. Where else is a yes waiting to be looked at twice?'],
  [/\b(?:Ran|run|running)\b/, 'Your runs keep showing up next to your clearest days. What usually talks you out of the first ten minutes?'],
  [/All that worry/, 'You wrote that the midterm went fine after all that worry. What are you worrying about now that might go the same way?'],
  [/Kyoto/, 'Grandma keeps coming back to Kyoto. Which of your own days would you tell again and again?'],
  [/study group/, 'You agreed to lead the study group and asked yourself why. What would you answer today?'],
  [/Slept|sleep/, 'You notice what sleep changes. What would the day before a good night look like?'],
];
/** For all other writing: a sentence from the page, and one of these behind it. */
const AFTER = ['What would you add to that today?', 'What has changed since then?', 'What made you write that down?'];

/** Stands in for the server and its AI. Nothing leaves the device. */
export function pretendApi(): InsightApi {
  const think = () => new Promise((resolve) => setTimeout(resolve, 500));
  return {
    async question(request) {
      await think();
      return { kind: 'question', text: questionFor(request) };
    },
    async plan({ text, today }) {
      await think();
      return { items: readPlans(text, today) };
    },
    async forget() {},
    async finishForgetting() {},
  };
}

/** One that fits the entries it is said to come from, and was not asked before. */
function questionFor({ entries, avoid }: QuestionRequest): string {
  const fresh = (text: string) => !avoid.includes(text);
  const known = QUESTIONS.find(([words, text]) => fresh(text) && entries.some((entry) => words.test(entry.text)));
  if (known) return known[1];
  const quotes = entries.map(({ text }) => sentenceOf(text));
  const all = AFTER.flatMap((after) => quotes.map((quote) => `You wrote: “${quote}” ${after}`));
  return all.find(fresh) ?? all[0]!;
}

function sentenceOf(text: string): string {
  const all = text.split(/(?<=[.!?…])\s+|\n+/).map((one) => one.trim()).filter(Boolean);
  const long = all.find((one) => one.length >= 25 && one.length <= 110) ?? all[0] ?? text;
  return long.length <= 140 ? long : `${long.slice(0, 120).replace(/\s+\S*$/, '')}…`;
}
