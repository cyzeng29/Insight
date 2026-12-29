import type { Db, Statement } from '../platform/db.ts';
import { addDays, localDate } from '../core/dates.ts';
import { weekdayOf } from '../core/schedule.ts';
import { FIRST_MEASURES } from '../core/ratings.ts';
import { setSetting } from '../core/settings.ts';
import { tagsFor } from '../core/journal.ts';

/**
 * Ten made-up weeks of a student who works part-time. Nothing here is about a real person.
 * [days ago, hour, text, what kind of day it was]
 */
type Kind = 'run' | 'crunch' | 'people' | 'quiet' | 'tired' | 'mixed';
const ENTRIES: [number, number, string, Kind][] = [
  [69, 22, 'First week of the new schedule. Four classes, the standup, and twelve hours at the lab. On paper it fits. On paper everything fits.', 'mixed'],
  [67, 23, 'Stayed at the library until it closed. The problem set is not hard, there is just so much of it. I ate dinner out of a vending machine.', 'crunch'],
  [66, 21, 'Called Grandma. She told me about the winter they lost power in Kyoto and cooked everything on the balcony. I want to write her stories down.', 'people'],
  [64, 7, 'Ran along the river before class. Cold hands, clear head. I forget every time how different the day feels after a run.', 'run'],
  [62, 23, 'Said yes to the slides for Thursday. Nobody asked me twice. I notice I say yes before I even look at my week.', 'crunch'],
  [60, 22, 'Slides again. My shoulders hurt. I keep telling myself it slows down after the deadline, and then there is another deadline.', 'crunch'],
  [59, 20, 'Slept nine hours and woke up a person. Made soup. Read half a book on the couch and felt a bit guilty about it, then less guilty.', 'quiet'],
  [57, 22, 'Dinner with Maya and Theo. We laughed until the waiter came over. I have missed them, and it was only a train ride.', 'people'],
  [55, 8, 'Ran three miles. Slow, but I ran. Told Maya I would do the half marathon with her, which is either a plan or a threat.', 'run'],
  [53, 23, 'The study group ran long and I agreed to lead the next one. Why did I agree to lead the next one?', 'crunch'],
  [51, 1, 'Awake again. My head goes through the list, and then it goes through it backwards. The room is very quiet at one.', 'tired'],
  [50, 22, 'Too tired to think well today. Reread the same page four times. Coffee is not sleep, it turns out.', 'tired'],
  [48, 21, 'Called Grandma back. She asked if I am eating. She asked about the pottery class I mentioned in March. I had forgotten I ever said it out loud.', 'people'],
  [46, 7, 'Ran in the rain with nobody else out. I thought about nothing for twenty minutes, which might be the best twenty minutes of the week.', 'run'],
  [45, 22, 'A good day at the lab. The thing I built works, and someone else used it without asking me how. That felt better than the grade did.', 'mixed'],
  [43, 23, 'Two deadlines on the same day. I skipped the run and told myself next week. The slides were fine. I was not very fine.', 'crunch'],
  [41, 23, 'Snapped at Theo over nothing. He was kind about it. I was hungry and behind and it came out at him.', 'crunch'],
  [39, 20, 'Walked to the market with Maya. Bought too many pears. We did not talk about school once.', 'people'],
  [37, 21, 'Quiet Sunday. Washed everything, opened the windows, read by the light. I would like more days shaped like this one.', 'quiet'],
  [36, 7, 'Ran before the standup. I was the only one in the meeting who was awake. Slept well too.', 'run'],
  [34, 22, 'Thinking about whether I want to stay on this track. I like the building part. I do not know if I like the rest, or only that I am good at it.', 'mixed'],
  [33, 23, 'Cold out. I’ll start running again next week, when it warms up.', 'tired'],
  [31, 22, 'Midterm on Thursday. I made a plan with colors in it. The plan does not include sleep, which I noticed after I colored it.', 'crunch'],
  [30, 1, 'Cannot sleep. Midterm in my head like a song. I know the material. My body has not heard the news.', 'tired'],
  [29, 21, 'Midterm done. It went fine. All that worry, and it went fine. I should remember that sentence.', 'mixed'],
  [27, 20, 'Called Grandma. She told the whole Kyoto story again and I let her. Running can wait until next week.', 'people'],
  [25, 22, 'Didn’t run. Told myself it was too cold, but honestly I was tired of saying it. Maybe next week.', 'tired'],
  [24, 23, 'The study group ran long again. I said yes to the slides before checking my own calendar. Again.', 'crunch'],
  [22, 8, 'Ran! Two miles, badly. Maya cheered like it was the Olympics. My whole day had more room in it afterwards.', 'run'],
  [20, 21, 'Cooked Grandma’s dumplings with Theo and Maya. They came out ugly and perfect. Eleven people ended up in our kitchen.', 'people'],
  [18, 22, 'Said no to something today. A small thing, an extra shift. I felt bad for an hour and then I felt tall.', 'quiet'],
  [17, 7, 'Morning run along the river. There was ice at the edges. Slept seven and a half hours, the most in weeks.', 'run'],
  [15, 23, 'Final project slides. Everyone wants something by Friday. I can feel my jaw.', 'crunch'],
  [13, 23, 'Another late one for the deadline. I looked up and it was dark, and then I looked up and it was late.', 'crunch'],
  [12, 1, 'Awake at one again. If I ran tomorrow I would sleep tomorrow. I know this. Knowing it is not the hard part.', 'tired'],
  [10, 8, 'Ran with Maya, four miles. We made a plan for spring and wrote it on the fridge so it is real.', 'run'],
  [8, 21, 'Turned in the final project. Walked home the long way. The whole street smelled like wood smoke.', 'quiet'],
  [6, 22, 'Train home. Watched the fields go by and did not open the laptop. I am better at resting when I am moving.', 'quiet'],
  [5, 21, 'Grandma met me at the door. We wrote down four of her stories. She corrects my spelling of streets that no longer exist.', 'people'],
  [3, 9, 'Ran past my old school. It is so small. I was so worried there, about things I cannot even name now.', 'run'],
  [2, 21, 'Everyone around one table. My phone was in another room all day and I did not go looking for it.', 'people'],
  [1, 22, 'Looking at next semester. Before I fill it, I want to put in the runs, the calls with Grandma, and one evening that belongs to nobody.', 'mixed'],
];

/** Whether a page is one of these, word for word. */
export const isSample = (text: string): boolean => ENTRIES.some((one) => one[2] === text);

/** Questions that were asked in those weeks: [days ago, text, days ago of the pages it came from, and of the page that answers it]. */
const ASKED: [number, string, number[], number?][] = [
  [62, '“On paper everything fits,” you wrote about the new schedule. How does it look now that you are in it?', [69], 62],
  [45, 'You counted twelve hours at the lab in your first week. What does a good day there look like?', [69], 45],
  [37, 'You slept nine hours and “woke up a person”. What else does a good day off need?', [59], 37],
  [34, 'Someone using what you built felt better than the grade. What would you still study without a grade?', [45], 34],
  [29, 'You knew the material, but your body had “not heard the news”. How did the midterm go?', [30], 29],
  [18, 'You said yes to the slides again before checking your calendar. What would you have said after checking?', [24], 18],
  [9, 'Eleven people ended up in your kitchen for the dumplings. What made that evening grow?', [20]],
  [5, 'Grandma told you the whole Kyoto story again. What else would you like to hear from her?', [27], 5],
  [4, 'On the train home you wrote that you rest better when you are moving. Where else have you felt that?', [6]],
];

/** Sleep, stress, energy, balance, people and focus, before a little noise. */
const DAYS: Record<Kind | 'plain', number[]> = {
  run: [8, 3, 9, 6, 5, 8],
  crunch: [4, 9, 4, 1, 4, 6],
  people: [7, 3, 6, 7, 9, 5],
  quiet: [7, 2, 5, 8, 4, 7],
  tired: [2, 7, 2, 4, 3, 2],
  mixed: [6, 5, 5, 5, 5, 5],
  plain: [6, 5, 5, 5, 5, 5],
};

/** How many days ago the last run was. It is planned for that weekday too. */
const ASKED_BACK = 3;

/** The same numbers every time, so that screenshots and tests agree. */
function dice(seed: number): () => number {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296;
    return n / 4294967296;
  };
}

const time = (hour: number, minute = 0) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** Fills an empty app. An app that has anything in it stays as it is. */
export async function fillSample(db: Db, now: Date): Promise<void> {
  const [{ n } = { n: 0 }] = await db.all<{ n: number }>("SELECT (SELECT COUNT(*) FROM entries) + (SELECT COUNT(*) FROM settings WHERE key = 'onboarded') AS n");
  if (n > 0) return;
  const today = localDate(now);
  const insert = (table: string, row: Record<string, string | number | null>): Statement => ({
    sql: `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`,
    params: Object.values(row),
  });
  const statements: Statement[] = [
    setSetting('onboarded', true),
    setSetting('oldDataMoved', true),
    setSetting('aiConsent', true),
    setSetting('name', 'Sam'),
  ];

  ASKED.forEach(([ago, text], i) => {
    const date = addDays(today, -ago);
    statements.push(insert('questions', { id: `asked-${i}`, for_date: date, text, state: 'active', created_at: new Date(`${date}T07:00:00`).toISOString() }));
  });
  ENTRIES.forEach(([ago, hour, text], i) => {
    const answers = ASKED.findIndex(([, , , by]) => by === ago);
    const date = addDays(today, -ago);
    const at = new Date(`${date}T${time(hour, (i * 17) % 60)}:00`).toISOString();
    statements.push(
      insert('entries', { id: `sample-${i}`, text, date, created_at: at, updated_at: at, question_id: answers < 0 ? null : `asked-${answers}`, tags: JSON.stringify(tagsFor(text)), ai_check: 'settled' }),
    );
  });

  ASKED.forEach(([, , from], i) => {
    for (const ago of from) statements.push(insert('question_sources', { question_id: `asked-${i}`, entry_id: `sample-${ENTRIES.findIndex(([day]) => day === ago)}` }));
  });

  const start = new Date(`${addDays(today, -72)}T08:00:00`).toISOString();
  FIRST_MEASURES.forEach((one, i) => statements.push(insert('measures', { ...one, slot: i + 1, hidden: 0, created_at: start })));
  const roll = dice(7);
  /** Focus came later, and leaves the other numbers as they were. */
  const rollFocus = dice(11);
  const kinds = new Map(ENTRIES.map(([ago, , , kind]) => [ago, kind]));
  for (let ago = 69; ago >= 1; ago--) {
    // A few days without a check-in, as in real life.
    if (roll() < 0.12 && !kinds.has(ago)) continue;
    const base = DAYS[kinds.get(ago) ?? 'plain'];
    FIRST_MEASURES.forEach(({ id }, i) => {
      const value = Math.max(0, Math.min(10, Math.round(base[i]! + ((id === 'focus' ? rollFocus : roll)() - 0.5) * 3.4)));
      const date = addDays(today, -ago);
      statements.push(insert('ratings', { measure_id: id, date, value, updated_at: `${date}T12:00:00.000Z` }));
    });
  }

  const item = (id: string, type: string, title: string, minutes: number | null, count: number | null, period: string | null, done: string | null = null) =>
    insert('life_items', {
      id, type, title, estimate_minutes: minutes, target_count: count, target_period: period, done_on: done, hidden_until: null, created_at: start,
    });
  statements.push(
    item('l-pottery', 'bucket', 'Throw a pottery bowl', 120, null, null),
    item('l-lights', 'bucket', 'See the northern lights', null, null, null),
    item('l-half', 'bucket', 'Run a half marathon', 180, null, null),
    item('l-dumplings', 'bucket', 'Learn Grandma’s dumplings', 180, null, null, addDays(today, -20)),
    item('l-stories', 'bucket', 'Write down Grandma’s stories', 120, null, null, addDays(today, -5)),
    item('l-train', 'bucket', 'Take the slow train home', null, null, null, addDays(today, -6)),
    item('l-run', 'resolution', 'Run', 45, 2, 'week'),
    item('l-read', 'resolution', 'Read a book', null, 24, 'year'),
    item('l-call', 'resolution', 'Call Grandma', 40, 4, 'month'),
  );
  ENTRIES.forEach(([ago, , , kind], i) => {
    // The last run was written about but not counted, so that the app can ask about it.
    if (kind === 'run' && ago > ASKED_BACK) statements.push(insert('life_progress', { id: `p-${i}`, item_id: 'l-run', date: addDays(today, -ago), amount: 1, event_id: null }));
  });
  for (let i = 0; i < 9; i++) {
    statements.push(insert('life_progress', { id: `b-${i}`, item_id: 'l-read', date: addDays(today, -i * 7 - 2), amount: 1, event_id: null }));
  }

  for (const ago of [5, 27, 48, 66]) {
    statements.push(insert('life_progress', { id: `c-${ago}`, item_id: 'l-call', date: addDays(today, -ago), amount: 1, event_id: null }));
  }

  const event = (id: string, title: string, kind: string, from: string, to: string, days: string[], ago = 70, life: string | null = null) =>
    insert('events', {
      id, title, kind, date: addDays(today, -ago), start_time: from, end_time: to, time_zone: 'America/New_York', all_day: 0,
      repeat_days: JSON.stringify(days), repeat_until: null, source_text: null, life_item_id: life,
    });
  const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri'];
  statements.push(
    event('e-standup', 'Standup', 'work', '10:00', '10:20', weekdays),
    event('e-lecture', 'Lecture', 'work', '11:00', '12:30', ['mon', 'wed', 'fri']),
    event('e-lab', 'Lab', 'work', '13:30', '17:00', ['tue', 'thu']),
    event('e-study', 'Study group', 'work', '15:00', '17:30', ['mon', 'wed']),
    event('e-run', 'Run', 'life', '07:00', '07:45', [weekdayOf(addDays(today, -ASKED_BACK)), weekdayOf(addDays(today, 1))], 70, 'l-run'),
    event('e-grandma', 'Call Grandma', 'life', '19:00', '19:40', ['sun', 'wed']),
    event('e-dinner', 'Dinner with Maya', 'life', '18:30', '20:30', ['fri']),
    event('e-market', 'Market', 'life', '10:30', '12:00', ['sat', 'sun']),
    event('e-prep', 'Prep next week', 'work', '14:00', '15:30', ['sun']),
  );
  await db.batch(statements);
}
