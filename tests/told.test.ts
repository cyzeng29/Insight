import { describe, expect, test } from 'vitest';
import { isOnlyThought, toldIn } from '../app/src/core/told.ts';

const told = (title: string, text: string) => toldIn(text, title, 'saturday');

describe('what an entry says has happened', () => {
  test.each([
    ['Run', 'Ran past my old school. It is so small.', 'Ran past my old school.'],
    ['Run', 'Slept nine hours. Ran before the standup, felt great.', 'Ran before the standup, felt great.'],
    ['Run', 'Ran! Two miles, badly.', 'Ran!'],
    ['Run', 'Slow, but I ran.', 'Slow, but I ran.'],
    ['Run', 'I ran three miles along the river.', 'I ran three miles along the river.'],
    ['Run', 'I finally ran this morning', 'I finally ran this morning'],
    ['Run', 'I RAN TODAY', 'I RAN TODAY'],
    ['Run', 'Woke up early and ran 5k.', 'Woke up early and ran 5k.'],
    ['Run', 'After work I ran in the rain.', 'After work I ran in the rain.'],
    ['Run', 'This morning I ran with Maya.', 'This morning I ran with Maya.'],
    ['Run', 'Didn’t want to, but I ran.', 'Didn’t want to, but I ran.'],
    ['Run', 'Went for a quick run before class.', 'Went for a quick run before class.'],
    ['Run', 'Went running with my sister.', 'Went running with my sister.'],
    ['Morning run', 'We ran for half an hour.', 'We ran for half an hour.'],
    ['Go running', 'I ran, and it was cold.', 'I ran, and it was cold.'],
    ['Go for a swim', 'Swam in the lake with Theo.', 'Swam in the lake with Theo.'],
    ['Swim', 'Swam twenty laps.', 'Swam twenty laps.'],
    ['Swim', 'I swam today. I want to swim more next week.', 'I swam today.'],
    ['Call Grandma', 'Called Grandma. She told me about the winter.', 'Called Grandma.'],
    ['Call Grandma', 'Called my grandma back tonight.', 'Called my grandma back tonight.'],
    ['Call Grandma', 'Long day. I called Grandma and we laughed.', 'I called Grandma and we laughed.'],
    ['Throw a pottery bowl', 'I threw my first pottery bowl today!', 'I threw my first pottery bowl today!'],
    ['Write to Theo', 'Wrote to Theo.', 'Wrote to Theo.'],
    ['Read a book', 'I read a book and felt calm.', 'I read a book and felt calm.'],
    ['Dinner with Maya', 'Had dinner with Maya. We laughed.', 'Had dinner with Maya.'],
    ['Pottery class', 'Went to pottery class.', 'Went to pottery class.'],
    ['Go to the gym', 'Went to the gym before work.', 'Went to the gym before work.'],
    ['Yoga', 'Did yoga this morning.', 'Did yoga this morning.'],
    ['Study group', 'Went to the study group and led it.', 'Went to the study group and led it.'],
    // Another day in the page does not matter once it says "today".
    ['Run', 'Yesterday was awful. Today I ran.', 'Today I ran.'],
    ['Run', 'I ran on Saturday, in the rain.', 'I ran on Saturday, in the rain.'],
  ])('%s: %s', (title, text, quote) => expect(told(title, text)).toBe(quote));

  test('a long sentence is cut at a word', () => {
    const quote = told('Run', `I ran along the river ${'and looked at the water '.repeat(8)}.`)!;
    expect(quote.length).toBeLessThanOrEqual(111);
    expect(quote).toMatch(/^I ran along the river .*[a-z]…$/);
  });
});

describe('what stays an ordinary question', () => {
  test.each([
    // Not done
    ['Run', 'Didn’t run. Told myself it was too cold.'],
    ['Run', "I didnt run"],
    ['Run', 'I never ran today.'],
    ['Run', 'I skipped the run and told myself next week.'],
    ['Run', 'No run today. Walked home.'],
    ['Run', 'Almost ran today.'],
    ['Run', 'I nearly ran.'],
    ['Run', 'Ran a marathon. Just kidding.'],
    ['Run', 'Ran today. Not.'],
    ['Run', 'Ran, but only in my dreams.'],
    ['Run', 'Weird night. I dreamt about school. I ran along the river.'],
    ['Run', 'I ran. Well, no, I did not run, I walked.'],
    ['Call Grandma', 'Called Grandma, no answer.'],
    ['Call Grandma', 'Called Grandma. Voicemail.'],
    ['Call Grandma', 'Called Grandma. She didn’t pick up.'],
    ['Call Grandma', 'Forgot to call Grandma.'],
    ['Go to the gym', 'Went to the gym but it was closed.'],
    ['Go to the gym', 'Went to the gym. It was closed.'],
    ['Go to the gym', 'Went to the gym to cancel my membership.'],
    // Plans, wishes and conditions
    ['Run', 'If I ran tomorrow I would sleep tomorrow.'],
    ['Run', 'Running can wait until next week.'],
    ['Run', 'I want to run.'],
    ['Run', 'I’ll start running again next week.'],
    ['Run', 'I wish I ran more.'],
    ['Run', 'I should have run.'],
    ['Run', 'What if I ran?'],
    ['Run', 'Have I ever said why I ran? Maybe.'],
    ['Run', 'I would have called, or ran.'],
    ['Run', 'Going for a run later.'],
    ['Run', 'Planned to go for a run.'],
    ['Call Grandma', 'Call Grandma!'],
    ['Call Grandma', 'I need to call Grandma tonight.'],
    ['Read a book', 'Read a book.'],
    ['Read a book', 'I read a book.'],
    ['Dinner with Maya', 'Had dinner with Maya planned.'],
    // Another day
    ['Run', 'I ran yesterday.'],
    ['Run', 'Yesterday was good. Ran past my old school.'],
    ['Run', 'I ran on Friday.'],
    ['Run', 'When I was a kid I ran along the river.'],
    ['Run', 'I ran every day in 2019.'],
    ['Run', 'I ran before.'],
    ['Run', 'I ran last week.'],
    ['Run', 'The last time I ran, it snowed.'],
    ['Run', 'I ran along the river years ago.'],
    ['Run', 'I ran here in July.'],
    // Somebody else
    ['Run', 'Maya ran today.'],
    ['Run', 'She ran three miles.'],
    ['Run', 'The dog ran along the beach.'],
    ['Run', 'My nose ran in the cold.'],
    ['Run', 'Maya called and ran three miles.'],
    ['Run', 'I met Maya and she ran.'],
    ['Run', 'Maya said I ran well.'],
    ['Run', 'She thinks I ran.'],
    ['Run', '“I ran today,” he wrote.'],
    ['Call Grandma', 'Grandma called.'],
    ['Call Grandma', 'Theo called Grandma.'],
    // Another meaning
    ['Run', 'I ran out of milk.'],
    ['Run', 'I ran late.'],
    ['Run', 'Ran into Theo.'],
    ['Run', 'I ran for the bus.'],
    ['Run', 'I ran for twenty dollars.'],
    ['Run', 'I ran the meeting.'],
    ['Run', 'Ran errands.'],
    ['Run', 'I ran past the deadline.'],
    ['Run', 'I ran with it.'],
    ['Run', 'I ran through the slides.'],
    ['Run', 'I ran in the election.'],
    ['Run', 'I ran away.'],
    ['Run', 'I ran around all day.'],
    ['Run', 'I ran after the bus.'],
    ['Run', 'I ran along with the joke.'],
    ['Run', 'I ran a bath.'],
    ['Run', 'The study group ran long.'],
    ['Swim', 'Swam in emails all day.'],
    ['Call Grandma', 'Called Theo.'],
    ['Call Grandma', 'Called Theo about Grandma.'],
    ['Call Grandma', 'Called Grandma’s doctor.'],
    ['Call Grandma', 'Called Grandma a liar.'],
    ['Call Theo', 'Called it a night.'],
    ['Throw a pottery bowl', 'Threw away a pottery bowl.'],
    ['Throw a pottery bowl', 'Threw a party.'],
    ['Throw a pottery bowl', 'I threw a pottery bowl plan into the bin.'],
    ['Read a book', 'I read half a book and felt guilty.'],
    ['Run a half marathon', 'I ran three miles.'],
    ['Run with Maya', 'I ran along the river.'],
    ['Dinner with Maya', 'Had dinner with Theo.'],
    // Only a mention
    ['Run', 'Morning run along the river.'],
    ['Run', 'I forget every time how different the day feels after a run.'],
    ['Pottery class', 'Pottery class today.'],
    ['Pottery class', 'She asked about the pottery class I mentioned in March.'],
    ['Something', 'I did something.'],
    ['', 'I ran.'],
    ['Run', ''],
  ])('%s: %s', (title, text) => expect(told(title, text)).toBeNull());
});

describe('only a thought', () => {
  const thought = (text: string, word: string) => isOnlyThought(text, text.indexOf(word));
  test.each([
    ['Running can wait until next week.', 'Running'],
    ['If I ran tomorrow I would sleep tomorrow.', 'ran'],
    ['I’ll start running again next week, when it warms up.', 'running'],
    ['I skipped the run and told myself next week.', 'run'],
    ['Didn’t run.', 'run'],
    ['Before I fill it, I want to put in the runs, and one evening.', 'runs'],
    ['Slept well. Maybe a run tomorrow.', 'run'],
  ])('%s', (text, word) => expect(thought(text, word)).toBe(true));
  test.each([
    ['Ran past my old school.', 'Ran'],
    ['Did not want to, but ran anyway.', 'ran'],
    ['Morning run along the river. I want more of this.', 'run'],
    ['The day feels different after a run.', 'run'],
    ['Ran three miles. Told Maya I would do the half marathon.', 'Ran'],
  ])('not: %s', (text, word) => expect(thought(text, word)).toBe(false));
});
