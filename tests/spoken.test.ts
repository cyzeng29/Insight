import { expect, test } from 'vitest';
import { tidy } from '../shared/spoken.ts';
import { assume, checkPlan, markWords, openQuestions, type Draft } from '../app/src/core/plan.ts';
import { readPlans } from '../app/src/core/planWords.ts';

/** What people really say to a microphone, and what the page shows for it. It is Monday, 10 in the morning. */
const TODAY = '2026-12-28';
const NOW = 10 * 60;

/** "Title | (work) | day | time". What was filled in without being said has a "~". */
const brief = ({ input, placed, assumed }: Draft): string =>
  [
    input.title,
    ...(input.kind === 'work' ? ['work'] : []),
    !placed ? 'Life' : input.repeatDays.length > 0 ? (input.repeatDays.length === 7 ? 'daily' : input.repeatDays.join('+')) + (input.repeatUntil ? ` until ${input.repeatUntil}` : '') : (input.date?.slice(5) ?? '?') + (assumed.includes('date') ? '~' : ''),
    ...(placed ? [(input.allDay ? 'any time' : (input.startTime ?? '?') + (input.endTime ? `-${input.endTime}` : '')) + (assumed.includes('startTime') ? '~' : '')] : []),
  ].join(' | ');
const read = (text: string, now = NOW) => assume(checkPlan(readPlans(text, TODAY), text, TODAY), TODAY, now);

const SPOKEN: [said: string, plans: string[]][] = [
  ['Can I have today? I want at 5 p.m. no matter what event there is. I want to schedule a 30 minute run from 5 p.m. to 5:30.', ['Run | 12-28 | 17:00-17:30']],
  ['can i have today i want at 5 pm no matter what event there is i want to schedule a 30 minute run from 5 pm to 5 30', ['Run | 12-28 | 17:00-17:30']],
  ['Um, so I want... I want to go for a run today at like 5 for 30 minutes.', ['Run | 12-28 | 17:00-17:30']],
  ['Could you put a run at 5 today for half an hour?', ['Run | 12-28 | 17:00-17:30']],
  ['Can you please add a 30 minute run today, from 5 to 5:30 p.m.?', ['Run | 12-28 | 17:00-17:30']],
  ['Schedule a run for me at 5 p.m. today, it should take half an hour.', ['Run | 12-28 | 17:00-17:30']],
  ['I want to run. Today. At 5 p.m. For 30 minutes.', ['Run | 12-28 | 17:00-17:30']],
  ['I need to run today. At 5, a 30 minute run.', ['Run | 12-28 | 17:00-17:30']],
  ['Run at 5, no, 6 today', ['Run | 12-28 | 18:00']],
  ['I want to go running today at 5, no wait, at 6 p.m.', ['Go running | 12-28 | 18:00']],
  ['Dinner with Sam on Friday, I mean Saturday, at 7.', ['Dinner with Sam | 01-02 | 19:00']],
  ['Lunch with Sam, sorry, Maya tomorrow at noon.', ['Lunch with Maya | 12-29 | 12:00']],
  ['Call Mom, no, call Dad tomorrow at 6.', ['Call Dad | 12-29 | 18:00~']],
  ['Dentist at 3 tomorrow. Actually, make it 4.', ['Dentist | 12-29 | 16:00']],
  ['Gym tomorrow at 7 a.m. Scratch that, 8 a.m.', ['Gym | 12-29 | 08:00']],
  ['Study from 2 to 4, no, 5, today.', ['Study | work | 12-28 | 14:00-17:00']],
  ['Dentist tomorrow at 3 p.m. no matter what.', ['Dentist | 12-29 | 15:00']],
  ['Put gym on Friday at 6 even if there\'s something else on.', ['Gym | 01-01 | 06:00~']],
  ['Block off two hours tomorrow morning for my essay.', ['Essay | work | 12-29 | 09:00-11:00~']],
  ['Can you block 2 to 4 tomorrow for studying please', ['Studying | work | 12-29 | 14:00-16:00']],
  ['I have a a dentist appointment tomorrow. It\'s at 3.', ['Dentist appointment | 12-29 | 15:00']],
  ['On Thursday, uh, Thursday at 2 I have my CS midterm.', ['CS midterm | work | 12-31 | 14:00']],
  ['Hey, can you remind me to call the bank tomorrow at 10?', ['Call the bank | 12-29 | 10:00']],
  ['Remind me tomorrow that I need to pay rent.', ['Pay rent | 12-29 | any time~']],
  ['After lunch I want to go for a walk.', ['Walk | 12-28~ | 13:00~']],
  ['I\'d like to go for a walk after work tomorrow.', ['Walk | 12-29 | 17:30~']],
  ['Coffee with Maya Friday morning.', ['Coffee with Maya | 01-01 | 10:00~']],
  ['Can we do dinner with Ana tonight?', ['Dinner with Ana | 12-28 | 19:00~']],
  ['Let\'s do yoga in the evening', ['Yoga | 12-28~ | 19:00~']],
  ['I want to nap in an hour for 20 minutes', ['Nap | 12-28 | 11:00-11:20~']],
  ['Haircut at 3.', ['Haircut | 12-28~ | 15:00']],
  ['Haircut at 9 a.m.', ['Haircut | 12-29~ | 09:00']],
  ['Buy milk today', ['Buy milk | 12-28 | any time~']],
  ['I need to buy milk and call the plumber tomorrow', ['Buy milk | 12-29~ | any time~', 'Call the plumber | 12-29 | any time~']],
  ['Tomorrow I have class at 10, lunch with Theo at 12:30, and then the gym at 5.', ['Class | work | 12-29 | 10:00', 'Lunch with Theo | 12-29 | 12:30', 'Gym | 12-29 | 17:00']],
  ['So tomorrow, um, class from 10 to 11:30, then, uh, lunch with Theo, and I want to study for like two hours at 3.', ['Class | work | 12-29 | 10:00-11:30', 'Lunch with Theo | 12-29 | 12:00~', 'Study | work | 12-29 | 15:00-17:00']],
  ['I have work from 9 to 5 on Monday and Tuesday and dinner with my parents at 7 on Tuesday.', ['Work | work | 12-28 | 09:00-17:00', 'Work | work | 12-29 | 09:00-17:00', 'Dinner with my parents | 12-29 | 19:00']],
  ['Meeting with Dr. Lee at 11 a.m. Then groceries at 5 p.m. Both today.', ['Meeting with Dr. Lee | work | 12-28~ | 11:00', 'Groceries | 12-28 | 17:00']],
  ['Every Tuesday and Thursday I want to go to the gym at 7 in the morning.', ['Go to the gym | tue+thu | 07:00']],
  ['I want to, I want to start going to yoga every Wednesday at 6 p.m. for an hour.', ['Start going to yoga | wed | 18:00-19:00']],
  ['Take my vitamins every day at 8 a.m.', ['Take my vitamins | daily | 08:00']],
  ['Standup every weekday at 9:15 for 15 minutes until March.', ['Standup | work | mon+tue+wed+thu+fri until 2027-02-28 | 09:15-09:30']],
  ['Movie this weekend with Jonah.', ['Movie with Jonah | 01-02~ | 20:00~']],
  ['Can I go to the museum on Saturday or Sunday at 1?', ['Go to the museum | 01-02~ | 13:00']],
  ['Call the landlord sometime next week.', ['Call the landlord | 01-04~ | any time~']],
  ['Mom\'s birthday is on Saturday.', ['Mom\'s birthday | 01-02 | any time']],
  ['My essay is due Friday by 5 p.m.', ['Essay | work | 01-01 | 17:00']],
  ['Finish the report before Thursday.', ['Finish the report | work | 12-30 | any time']],
  ['Flight to Denver on January 6 at 6:40 a.m.', ['Flight to Denver | 01-06 | 06:40']],
  ['I want to learn to bake bread someday.', ['Learn to bake bread | Life']],
  ['Maybe I could do, like, a quick swim today at, um, 4:30 to 5?', ['Quick swim | 12-28 | 16:30-17:00']],
  ['5 to 6 today study math', ['Study math | work | 12-28 | 17:00-18:00']],
  ['Today 5 to 6 study math', ['Study math | work | 12-28 | 17:00-18:00']],
  ['Is it possible to have a meeting with Priya tomorrow at 2 p.m.? It\'ll be about 45 minutes.', ['Meeting with Priya | work | 12-29 | 14:00-14:45']],
  ['I was wondering if I could get a haircut in tomorrow at around 4.', ['Haircut | 12-29 | 16:00']],
  ['I need an hour for reading tonight.', ['Reading | 12-28 | 19:00-20:00~']],
  ['Put laundry in at 8 tonight, I don\'t care what else is there.', ['Laundry | 12-28 | 20:00']],
  ['Can I have tomorrow at 6 p.m.? I want to see a movie with Leo. No matter what I have.', ['See a movie with Leo | 12-29 | 18:00']],
  ['It\'s been a long day. I want to go to bed at 10 p.m. today.', ['Go to bed | 12-28 | 22:00']],
  ['I\'m so tired but I need to study today from 7 to 9 p.m. because I have an exam on Friday.', ['Study | work | 12-28 | 19:00-21:00']],
  ['What do I have today?', []],
  ['I went for a run this morning.', []],
  ['Today was long and I am glad it is over.', []],
  ['I want to, um, never mind.', []],
  ['Five to five thirty run today.', ['Run | 12-28 | 17:00-17:30']],
  ['Pick up my sister from the airport Wednesday at five thirty p.m.', ['Pick up my sister from the airport | 12-30 | 17:30']],
  ['Physio every other Tuesday at 4.', ['Physio | 12-29~ | 16:00']],
  ['gym at 530 pm today', ['Gym | 12-28 | 17:30']],
  ['Read for 20 minutes at nine tonight and journal at half past nine', ['Read | 12-28 | 21:00-21:20', 'Journal | 12-28 | 21:30']],
  ['Dentist tomorrow at 3. Dentist at 3 tomorrow for an hour.', ['Dentist | 12-29 | 15:00-16:00']],
  ['I want I want at 5 today a run', ['Run | 12-28 | 17:00']],
  ['Call Grandma in 20 minutes.', ['Call Grandma | 12-28 | 10:20~']],
  ['Doctor\'s appointment on the 5th at quarter past ten.', ['Doctor\'s appointment | 01-05 | 10:15']],
  ['Add a coffee with Maya at 10 a.m. on Thursday to my calendar, thanks.', ['Coffee with Maya | 12-31 | 10:00']],
  ['Tomorrow is my birthday', ['Birthday | 12-29 | any time']],
  ['Run tomorrow from 7 to 8', ['Run | 12-29 | 07:00-08:00~']],
  ['Call Dad tomorrow at 8', ['Call Dad | 12-29 | 20:00~']],
  ['meeting today at 9', ['Meeting | work | 12-28 | 21:00~']],
  ['Read chapters 3 to 5 tomorrow at 4', ['Read chapters 3 to 5 | 12-29 | 16:00']],
  ['At 5 today, a run. No matter what else. Half an hour.', ['Run | 12-28 | 17:00-17:30']],
  ['Today at 5. A run. Until 5:30.', ['Run | 12-28 | 17:00-17:30']],
  ['What time is my dentist appointment?', []],
  ['Could I maybe, um, have like an hour today to, to call Grandma at 7?', ['Call Grandma | 12-28 | 19:00-20:00']],
  ['I want to schedule something today at 5, a run, 30 minutes.', ['Run | 12-28 | 17:00-17:30']],
  ['Is there any way you can fit in a 45 minute workout tomorrow at 6 a.m.?', ['Workout | 12-29 | 06:00-06:45']],
  ['Okay, 5 p.m. today, run, thirty minutes.', ['Run | 12-28 | 17:00-17:30']],
  ['From 5 to 5:30 today I want to run. I don\'t care if there\'s a meeting.', ['Run | 12-28 | 17:00-17:30']],
  ['A run at 5 o\'clock today, even though I have a meeting at 5.', ['Run | 12-28 | 17:00']],
  ['I have to pick up Sam at 4 and then we have dinner at 7 today.', ['Pick up Sam | 12-28~ | 16:00', 'Dinner | 12-28 | 19:00']],
  ['So I was thinking, tomorrow, maybe, lunch with Ana at like 12 or 12:30.', ['Lunch with Ana | 12-29 | 12:00']],
  ['Can you move my meeting to 5?', []],
  ['Oh and also dentist next Monday at 9:30 in the morning', ['Dentist | 01-04 | 09:30']],
  ['Laundry and groceries on Saturday', ['Laundry and groceries | 01-02 | any time~']],
  ['I have a CS exam next Thursday at 2 and I need to study for it on Tuesday and Wednesday from 6 to 8 p.m.', ['CS exam | work | 01-07 | 14:00', 'Study | work | 12-29 | 18:00-20:00', 'Study | work | 12-30 | 18:00-20:00']],
  ['Work at 9, gym after work, dinner with Leo at 8', ['Work | work | 12-29~ | 09:00', 'Gym | 12-29~ | 17:30~', 'Dinner with Leo | 12-29~ | 20:00']],
  ['Please add study group tomorrow, 4 to 5:30, at the library.', ['Study group, at the library | work | 12-29 | 16:00-17:30']],
  ['I promised Ana I would call her on Sunday', ['Call her | 01-03 | any time~']],
  ['Get up at 6 tomorrow and run for 30 minutes', ['Get up | 12-29 | 06:00', 'Run | 12-29~ | any time~']],
  ['Party at Jonah\'s Saturday night', ['Party at Jonah\'s | 01-02 | 20:00~']],
  ['I want to read more', ['Read more | Life']],
  ['Tennis, tomorrow, tennis at 5, one hour', ['Tennis | 12-29 | 17:00-18:00']],
  ['No, I mean, a run at 5 today', ['Run | 12-28 | 17:00']],
  ['Remind me at 8 to take my pills', ['Take my pills | 12-28~ | 20:00']],
  ['Do I have anything at 5? If not, I want to run at 5.', ['Run | 12-28~ | 17:00']],
  ['Every day at 10 p.m. I want to read for 20 minutes until the end of January.', ['Read | daily until 2027-01-31 | 22:00-22:20']],
  ['Tomorrow at 3 call Mom', ['Call Mom | 12-29 | 15:00']],
  ['I need to tomorrow at 3 call Mom', ['Call Mom | 12-29 | 15:00']],
  ['Can I have Friday evening? I just want to be home. No matter what comes up.', ['Be home | 01-01 | 19:00~']],
  ['Hi, so, uh, I want, I want at 7 tonight, I want to watch a movie with Theo.', ['Watch a movie with Theo | 12-28 | 19:00']],
  ['Put me down for the 8 a.m. yoga class tomorrow', ['Yoga class | 12-29 | 08:00']],
  ['We\'re having dinner at Mom\'s on Sunday around 6 or 6:30', ['Dinner at Mom\'s | 01-03 | 18:00']],
  ['Uh can you do like a a study session from from 3 to 5 today', ['Study session | work | 12-28 | 15:00-17:00']],
  ['Today at 4 p.m., so 4 to 4:45, I want to do a workout.', ['Workout | 12-28 | 16:00-16:45']],
  ['I want to schedule a run. Schedule it for today at 5.', ['Run | 12-28 | 17:00']],
  ['Every morning I want to meditate for 10 minutes at 7', ['Meditate | daily | 07:00-07:10']],
  ['Can I get a haircut in at 2 tomorrow and then, um, coffee with Sam at 3:30?', ['Haircut | 12-29 | 14:00', 'Coffee with Sam | 12-29 | 15:30']],
  ['I have an interview Wednesday at 11 and please don\'t let me forget to call Dad after.', ['Interview | work | 12-30 | 11:00', 'Call Dad after | 12-30~ | any time~']],
  ['On my calendar put a call with the bank at 9 a.m. tomorrow', ['Call with the bank | 12-29 | 09:00']],
  ['Book a flight to Denver tomorrow', ['Book a flight to Denver | 12-29 | any time~']],
  ['Do my taxes this weekend', ['Do my taxes | 01-02~ | any time~']],
  ['Let\'s say 6 p.m. today for a walk with Ana, about an hour.', ['Walk with Ana | 12-28 | 18:00-19:00']],
  ['Gym for an hour and a half tomorrow after class', ['Gym | 12-29 | 17:30-19:00~']],
  ['Plan a birthday dinner for Mom on January 9th at 7', ['Plan a birthday dinner for Mom | 01-09 | 19:00']],
];
test.each(SPOKEN)('%s', (said, plans) => {
  const drafts = read(said);
  expect(drafts.map(brief)).toEqual(plans);
  // Nothing is left to ask, and every quote is found in the sentence again.
  expect(drafts.flatMap(openQuestions)).toEqual([]);
  for (const { input } of drafts) expect(markWords(said, [{ sourceText: input.sourceText, kind: 'life' }]).some(({ kind }) => kind)).toBe(true);
});

test('without a day, a time or a hint, the day stays open, and nothing else', () => {
  const [draft] = read('dinner with Sam');
  expect(draft!.input).toMatchObject({ title: 'Dinner with Sam', date: null });
});

test('an hour that has passed is the next one', () => {
  expect(read('haircut at 3', 16 * 60).map(brief)).toEqual(['Haircut | 12-29~ | 15:00']);
  expect(read('run today at 7', 5 * 60).map(brief)).toEqual(['Run | 12-28 | 07:00~']);
  expect(read('run today at 7', 12 * 60).map(brief)).toEqual(['Run | 12-28 | 19:00']);
  expect(read('call Ana in half an hour', 23 * 60 + 50).map(brief)).toEqual(['Call Ana | 12-29 | 00:20~']);
});

test.each([
  // Midnight and the hours after it belong to the night that comes.
  ['party tonight at midnight', 12, ['Party | 12-29 | 00:00']],
  ['concert tonight at 12', 12, ['Concert | 12-29 | 00:00']],
  ['go to bed at 1 am tonight', 12, ['Go to bed | 12-29 | 01:00']],
  ['go to bed at 1 am tonight', 0.5, ['Go to bed | 12-28 | 01:00']],
  ['movie tonight at 9', 0.5, ['Movie | 12-28 | 21:00']],
  ['party from 8 to midnight tonight', 12, ['Party | 12-28 | 20:00-00:00']],
  ['party tonight 11 to 1', 12, ['Party | 12-28 | 23:00-01:00']],
  ['study until midnight', 20, ['Study | work | 12-28~ | any time~']],
  ['study tonight', 23.5, ['Study | work | 12-28 | any time~']],
  ['run right now', 23 + 58 / 60, ['Run | 12-29 | 00:00~']],
  ['run in 2 hours', 23.5, ['Run | 12-29 | 01:30~']],
  // Its own weekday, said on that day: today, unless that is over.
  ['dentist Monday at 3', 10, ['Dentist | 12-28 | 15:00']],
  ['dentist Monday at 3', 16, ['Dentist | 01-04~ | 15:00']],
  ['work Monday from 9 to 5', 12, ['Work | work | 12-28 | 09:00-17:00']],
  ['work Monday from 9 to 5', 18, ['Work | work | 01-04~ | 09:00-17:00']],
  ['pay rent before Monday', 10, ['Pay rent | 01-03 | any time']],
  // Without commas
  ['gym monday wednesday and friday at 6 pm', 12, ['Gym | 12-28 | 18:00', 'Gym | 12-30 | 18:00', 'Gym | 01-01 | 18:00']],
  ['gym every monday wednesday and friday at 6 pm', 12, ['Gym | mon+wed+fri | 18:00']],
  ['class Wednesday to Friday at 9', 12, ['Class | work | 12-30 | 09:00', 'Class | work | 12-31 | 09:00', 'Class | work | 01-01 | 09:00']],
  ['meeting 9 to 5 tomorrow', 12, ['Meeting | work | 12-29 | 09:00-17:00']],
  ['read chapters 3 to 5 tomorrow', 12, ['Read chapters 3 to 5 | 12-29 | any time~']],
  // No plans
  ["I can't make it to yoga on Friday", 12, []],
  ['No plans today', 12, []],
  ['Yesterday I ran at 5', 12, []],
] as [string, number, string[]][])('%s, at %d', (said, hour, plans) => {
  expect(read(said, Math.round(hour * 60)).map(brief)).toEqual(plans);
});

test('tidy takes out sounds and repeats, and leaves what means something', () => {
  expect(tidy('Um, I want... I want to, uh, run at like 5')).toBe('I want to run at 5');
  expect(tidy('to- tomorrow at at 5')).toBe('tomorrow at 5');
  expect(tidy('I like to run. I would like a run at 5, no, 6.')).toBe('I like to run. I would like a run at 5, no, 6.');
  expect(tidy('from 5 5:30')).toBe('from 5:30');
});

test('long and odd speech is read quickly', () => {
  const start = Date.now();
  for (const piece of ['no wait ', 'at 5 no ', 'I want to ', 'because ', 'a a b ', 'no matter what ', 'call Mom and ', 'for an hour ', 'or 5 ', 'like, ', 'um', '1 ', ', ']) {
    const text = piece.repeat(Math.floor(1000 / piece.length));
    expect(() => read(text)).not.toThrow();
  }
  expect(Date.now() - start).toBeLessThan(4000);
});
