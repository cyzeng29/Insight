import { expect, test } from 'vitest';
import { checkPlan, openQuestions } from '../app/src/core/plan.ts';
import { readPlans } from '../app/src/core/planWords.ts';
import type { PlanItem } from '../shared/contracts.ts';

/** A Monday. */
const TODAY = '2026-12-28';
/** "Title | date or days | time | kind", as short as it can be said. */
const brief = (one: PlanItem) =>
  [
    one.title,
    one.repeatDays.length > 0 ? one.repeatDays.join('+') + (one.repeatUntil ? ` until ${one.repeatUntil}` : '') : (one.date?.slice(5) ?? '?'),
    one.allDay ? 'all day' : one.startTime ? one.startTime + (one.endTime ? `-${one.endTime}` : '') : '?',
    ...(one.resolution ? [`${one.resolution.title} ${one.resolution.targetCount}/${one.resolution.targetPeriod}`] : []),
  ].join(' | ');
const read = (text: string) => readPlans(text, TODAY).map(brief);

test('the five plans of the tester', () => {
  const text = 'Dentist tomorrow at 3, coffee with Maya Friday morning, run every Tuesday at 7, finish the report before Thursday, and I want to learn to bake bread someday';
  expect(read(text)).toEqual([
    'Dentist | 12-29 | 15:00',
    'Coffee with Maya | 01-01 | ?',
    'Run | tue | ?',
    'Finish the report | 12-30 | all day',
    'Learn to bake bread | ? | ?',
  ]);
  const drafts = checkPlan(readPlans(text, TODAY), text, TODAY);
  expect(drafts.map(openQuestions)).toEqual([[], ['startTime'], ['startTime'], [], []]);
  expect(drafts.map(({ placed, someday }) => [placed, someday])).toEqual([[true, false], [true, false], [true, false], [true, false], [false, true]]);
  expect(drafts.map(({ input }) => input.kind)).toEqual(['life', 'life', 'life', 'work', 'life']);
  // Every plan quotes the message word for word.
  for (const { input } of drafts) expect(text).toContain(input.sourceText);
});

test('the same words without a single comma, as a microphone hears them', () => {
  expect(read('dentist tomorrow at 3 coffee with Maya Friday morning run every Tuesday at 7 and finish the report before Thursday')).toEqual([
    'Dentist | 12-29 | 15:00',
    'Coffee with Maya | 01-01 | ?',
    'Run | tue | ?',
    'Finish the report | 12-30 | all day',
  ]);
});

test.each([
  // Days
  ['gym today at 5pm', ['Gym | 12-28 | 17:00']],
  ['lunch with Ana the day after tomorrow at noon', ['Lunch with Ana | 12-30 | 12:00']],
  ['call the bank on Monday at 10', ['Call the bank | 12-28 | 10:00']],
  ['call the bank next Monday at 10', ['Call the bank | 01-04 | 10:00']],
  ['physio next Friday at 4', ['Physio | 01-08 | 16:00']],
  ['wedding on Jan 16 at 2pm', ['Wedding | 01-16 | 14:00']],
  ['wedding on the 16th of January at 2pm', ['Wedding | 01-16 | 14:00']],
  ['rent on the 5th', ['Rent | 01-05 | ?']],
  ['haircut in 3 days at 11', ['Haircut | 12-31 | 11:00']],
  ['Mom’s birthday on March 3rd', ['Mom’s birthday | 03-03 | all day']],
  ['museum this weekend', ['Museum | ? | ?']],
  ['museum Saturday or Sunday at 1', ['Museum | ? | 13:00']],
  ['physio Tuesday and Thursday at 4', ['Physio | 12-29 | 16:00', 'Physio | 12-31 | 16:00']],
  ['physio Tuesday at 3 and Thursday at 4', ['Physio | 12-29 | 15:00', 'Physio | 12-31 | 16:00']],
  ['pay rent by Friday', ['Pay rent | 01-01 | all day']],
  ['essay due Wednesday', ['Essay | 12-30 | all day']],
  // Times
  ['class Wednesday 2 to 3:30 pm', ['Class | 12-30 | 14:00-15:30']],
  ['shift tomorrow from 9 to 5', ['Shift | 12-29 | 09:00-17:00']],
  ['study tomorrow at 2 until 4', ['Study | 12-29 | 14:00-16:00']],
  ['party Thursday 9pm-1am', ['Party | 12-31 | 21:00-01:00']],
  ['study tomorrow at 2 for an hour and a half', ['Study | 12-29 | 14:00-15:30']],
  ['drinks tomorrow at seven thirty', ['Drinks | 12-29 | 19:30']],
  ['train tomorrow at 15:05', ['Train | 12-29 | 15:05']],
  ['run tomorrow at 7 in the morning', ['Run | 12-29 | 07:00']],
  ['run tomorrow evening at 7', ['Run | 12-29 | 19:00']],
  ['call Dad tonight at 8', ['Call Dad | 12-28 | 20:00']],
  ['call Dad tomorrow at 8', ['Call Dad | 12-29 | ?']],
  ['tea with Ana tomorrow at half past 4', ['Tea with Ana | 12-29 | 16:30']],
  ['dentist tomorrow at 3 p.m. and then groceries at 5', ['Dentist | 12-29 | 15:00', 'Groceries | 12-29 | 17:00']],
  // Repeats
  ['standup every weekday at 9', ['Standup | mon+tue+wed+thu+fri | 09:00']],
  ['choir on Tuesdays and Thursdays at 6pm', ['Choir | tue+thu | 18:00']],
  ['yoga every Monday, Wednesday and Friday at 7am', ['Yoga | mon+wed+fri | 07:00']],
  ['take vitamins every morning', ['Take vitamins | mon+tue+wed+thu+fri+sat+sun | ?']],
  ['physio every Monday at 9am until Feb 1', ['Physio | mon until 2027-02-01 | 09:00']],
  ['physio every Monday at 9am until March', ['Physio | mon until 2027-02-28 | 09:00']],
  ['book club every other Tuesday at 6pm', ['Book club | ? | 18:00']],
  // Several in one
  ['On Friday, dentist at 3 and dinner with Sam at 7', ['Dentist | 01-01 | 15:00', 'Dinner with Sam | 01-01 | 19:00']],
  ['dinner with Sam and Maya Friday at 7', ['Dinner with Sam and Maya | 01-01 | 19:00']],
  ['lunch with Sam, Maya, and Theo on Friday at 1', ['Lunch with Sam, Maya, and Theo | 01-01 | 13:00']],
  ['dinner Friday with Sam and Maya', ['Dinner with Sam and Maya | 01-01 | ?']],
  ['I have a meeting with Dr. Lee tomorrow at 10. Remind me to buy milk today.', ['Meeting with Dr. Lee | 12-29 | 10:00', 'Buy milk | 12-28 | ?']],
  ['dentist tomorrow at 3 and buy milk', ['Dentist | 12-29 | 15:00', 'Buy milk | ? | ?']],
  // Goals
  ['I want to start running again', ['Start running again | ? | ? | Running 2/week']],
  ['go to the gym three times a week', ['Go to the gym | ? | ? | Go to the gym 3/week']],
  ['read 24 books this year', ['Read 24 books this year | ? | ? | Read books 24/year']],
  // Numbers and words that say nothing about when
  ['read chapters 3 to 5 tomorrow at 4', ['Read chapters 3 to 5 | 12-29 | 16:00']],
  ['morning pages tomorrow at 7am', ['Morning pages | 12-29 | 07:00']],
  ['movie night Saturday at 8', ['Movie night | 01-02 | 20:00']],
])('%s', (text, plans) => expect(read(text)).toEqual(plans));

test('what is no plan gives none', () => {
  for (const text of ['', '  ', ',', 'thanks', 'It was a long and strange year and I am still not sure what I think of it']) expect(read(text)).toEqual([]);
});

test('odd and long messages do not break it', () => {
  for (const text of ['at at at 99:99 on the 45th', 'İstanbul tomorrow', '😀 tomorrow at 3', 'Feb 30 at 25', 'a, '.repeat(300), 'every '.repeat(160), 'tomorrow at 3 '.repeat(70)]) {
    const items = readPlans(text, TODAY);
    expect(items.length).toBeLessThanOrEqual(12);
    expect(() => checkPlan(items, text, TODAY)).not.toThrow();
  }
});
