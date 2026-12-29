import { formatDate } from '../core/dates.ts';
import type { Page } from '../core/ask.ts';

/**
 * Questions about the made-up weeks, written by hand by the rules in docs/questions.md.
 * [its subject, the question, and words of every page it comes from]. {0} is the day of the first of these pages.
 */
export const PREPARED: [subject: string, text: string, ...pages: RegExp[]][] = [
  ['rest', 'You want one evening next semester that belongs to nobody. What would you do with the first one?', /one evening that belongs to nobody/],
  ['running', '“Knowing it is not the hard part,” you wrote about running to sleep better. What is the hard part?', /Knowing it is not the hard part/],
  ['work', 'You kept telling yourself it slows down after the deadline. The final project is turned in. What has slowed down?', /it slows down after the deadline/, /Turned in the final project/],
  ['theo', 'You snapped at Theo on {0}, and he was kind about it. What would you tell him about that day now?', /Snapped at Theo/],
  ['grandma', 'On {0} you wanted to write Grandma’s stories down. Now you have four. What do you want to ask her next?', /I want to write her stories down/, /We wrote down four of her stories/],
  ['running', 'On {0} and {1} running could wait until next week. On {2} you ran. What was different that morning?', /Running can wait until next week/, /Maybe next week/, /Ran! Two miles/],
  ['yes', 'You said yes to the slides twice without checking your week, and no to an extra shift. What was different?', /Said yes to the slides for Thursday/, /yes to the slides before checking my own calendar/, /an extra shift/],
  ['good day', 'Your phone was in another room all day, and you did not look for it. What filled that day instead?', /My phone was in another room/],
  ['pottery', 'Grandma remembered a pottery class you had forgotten mentioning. What drew you to it in the first place?', /pottery class I mentioned/],
  ['worry', 'Your old school looked small, and you could not name what worried you there. What else from then looks smaller now?', /Ran past my old school/],
  ['maya', 'Maya was there for the four miles, the dumplings and the pears. What does she know about you that few others do?', /Ran with Maya, four miles/, /dumplings with Theo and Maya/, /Bought too many pears/],
  ['track', 'On {0} you were not sure you want to stay on this track. Where do you stand on that now?', /whether I want to stay on this track/],
  ['grandma', 'You wrote down four of Grandma’s stories. Which one would you tell a friend first?', /We wrote down four of her stories/],
  ['quiet', 'In the rain you thought about nothing for twenty minutes. Where else does your head get that quiet?', /I thought about nothing for twenty minutes/],
  ['yes', 'You asked yourself why you agreed to lead the next study group. What is your answer now?', /Why did I agree to lead/],
  ['good day', 'On {0} you wrote that you would like more days like that quiet Sunday. Which day since has come closest?', /more days shaped like this one/],
  ['plans', 'You and Maya wrote your spring plan on the fridge to make it real. Which plan is not written down yet?', /wrote it on the fridge/],
  ['streets', 'Grandma’s stories have streets that no longer exist. What place from your own past would you like to write down?', /streets that no longer exist/],
  ['night', 'You were awake at one on {0} and again on {1}. What comes up then that the day leaves out?', /The room is very quiet at one/, /Awake at one again/],
  ['midterm', '“I should remember that sentence,” you wrote when the midterm went fine. When could you have used it since?', /I should remember that sentence/],
];

export interface Fitting {
  subject: string;
  text: string;
  /** Its pages, by their place in the list. */
  from: number[];
}

/** The prepared questions whose pages are all there, word for word. */
export function fitting(pages: Page[]): Fitting[] {
  return PREPARED.flatMap(([subject, text, ...words]) => {
    const from = words.map((one) => pages.findIndex((page) => one.test(page.text)));
    if (from.includes(-1)) return [];
    return [{ subject, text: text.replace(/\{(\d)\}/g, (_, n) => formatDate(pages[from[Number(n)]!]!.date, { month: 'long', day: 'numeric' })), from }];
  });
}

/** The subject of a prepared question, whatever its days are. */
export const subjectOf = (text: string): string | undefined => PREPARED.find(([, one]) => text.startsWith(one.split('{')[0]!.slice(0, 20)) && text.endsWith(one.slice(-20)))?.[0];
