import { expect, test, type Page } from '@playwright/test';
import { breakStorage, doubleTap, fakeServer, NOW, openWriting, planItem, SERVER, setUp, shown, stored, write } from './helpers.ts';

const message = 'CS midterm Thursday at 2, standup every weekday at 9, and dinner with Sam';
const items = [
  planItem({ title: 'CS midterm', sourceText: 'CS midterm Thursday at 2', date: '2026-12-31', weekday: 'thu', startTime: '14:00', unclear: ['endTime'] }),
  planItem({ title: 'Standup', sourceText: 'standup every weekday at 9', startTime: '09:00', endTime: '09:15', repeatDays: ['mon', 'tue', 'wed', 'thu', 'fri'] }),
  planItem({ title: 'Dinner with Sam', kind: 'life', sourceText: 'dinner with Sam', unclear: ['date', 'startTime'] }),
];

async function readPlans(page: Page, text = message) {
  await page.getByRole('button', { name: 'Plan' }).click();
  await page.getByLabel('Your plans').fill(text);
  await page.getByRole('button', { name: 'Read my plans' }).click();
  await expect(page.getByRole('heading', { name: 'Your plans' })).toBeVisible();
}

/** The days of a repeat are behind one line. */
async function repeat(page: Page, day: string) {
  await page.getByRole('button', { name: /^Repeat/ }).click();
  await page.getByLabel(day, { exact: true }).check();
}
async function addByHand(page: Page, title: string, from: string, to: string, change: () => Promise<void> = async () => {}) {
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('What').fill(title);
  await page.getByLabel('From').fill(from);
  await page.getByLabel('To (optional)').fill(to);
  await change();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Added: /)).toBeVisible();
}

test('a sentence becomes a week, after the missing answers are given', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items };
  await setUp(page);
  await readPlans(page);
  expect(server.planned[0]).toMatchObject({ text: message, today: '2026-12-27' });

  await expect(page.getByRole('region', { name: 'CS midterm' })).toContainText(/Thursday\s*2 PM\s*Work/);
  await expect(page.getByRole('region', { name: 'Standup' })).toContainText(/Weekdays\s*9 to 9:15 AM/);
  // Dinner has no day of its own, so it goes to the day before it, at the usual time, and says so.
  const dinner = page.getByRole('region', { name: 'Dinner with Sam' });
  await expect(dinner).toContainText(/Thursday\s*7 PM/);
  await expect(dinner).toContainText('The day and the time are a guess.');
  await dinner.getByRole('button', { name: 'Thursday' }).click();
  await dinner.getByRole('group', { name: 'Day' }).getByRole('button', { name: 'Tuesday' }).click();
  await expect(dinner).toContainText('The time is a guess.');
  await page.getByRole('button', { name: 'Add all 3' }).click();

  await expect(page.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await page.getByRole('button', { name: 'Tuesday, December 29, 2 events' }).click();
  await expect(page.getByRole('button', { name: 'Dinner with Sam, 7:00 PM, Life' })).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Tuesday, December 29, 0 events' })).toBeVisible();
  // The sentence is not lost either.
  await page.getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByLabel('Your plans')).toHaveValue(message);
});

test('words of danger typed into the planner bring support, and are not planned', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items };
  await setUp(page);
  const words = 'I want to kill myself on Friday';
  await page.getByRole('button', { name: 'Plan' }).click();
  await page.getByLabel('Your plans').fill(words);
  await page.getByRole('button', { name: 'Read my plans' }).click();
  await expect(page.getByRole('link', { name: 'call 988' })).toBeVisible();
  expect(server.planned).toEqual([]);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByLabel('Your plans')).toHaveValue(words);
});

test('words of danger in the name of an event bring support, and the event is kept', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('What').fill('Kill myself');
  await page.getByLabel('All day').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'call 988' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('All day: Kill myself')).toBeVisible();
});

test('nothing is saved before confirming, and the message is kept', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items };
  await setUp(page);
  await readPlans(page);
  await stored(page);
  await page.reload();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText('Nothing planned.')).toBeVisible();
  await page.getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByLabel('Your plans')).toHaveValue(message);
});

test('a card can be corrected or removed, and points out a clash', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: items.slice(0, 2) };
  await setUp(page);
  await addByHand(page, 'Class', '13:00', '14:30', () => page.getByLabel('Day', { exact: true }).fill('2026-12-31'));
  await readPlans(page);
  const midterm = page.getByRole('region', { name: 'CS midterm' });
  await expect(midterm.getByText('At the same time as Class')).toBeVisible();
  await midterm.getByRole('button', { name: '2 PM' }).click();
  await midterm.getByLabel('From').fill('15:00');
  await expect(midterm.getByText('At the same time')).toHaveCount(0);
  await page.getByRole('region', { name: 'Standup' }).getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CS midterm, 3:00 PM, Work, new' })).toContainText('new');
  // It is only new until the user goes somewhere else.
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: /^Thursday, December 31/ }).click();
  await expect(page.getByRole('button', { name: 'CS midterm, 3:00 PM, Work', exact: true })).toBeVisible();
});

test('what was left open is answered with one tap, and a wrong plan goes with one and comes back', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = {
    items: [
      planItem({ title: 'Run', kind: 'life', sourceText: 'run every Tuesday at 7', repeatDays: ['tue'], unclear: ['startTime', 'endTime'] }),
      planItem({ title: 'Learn to bake bread', kind: 'life', sourceText: 'I want to learn to bake bread someday', unclear: ['date', 'startTime'] }),
      planItem({ title: 'Museum', kind: 'life', sourceText: 'museum', unclear: ['date', 'startTime'] }),
      planItem({ title: 'Dentist', kind: 'life', sourceText: '' }),
    ],
  };
  await setUp(page);
  await readPlans(page, 'run every Tuesday at 7, museum, and I want to learn to bake bread someday');
  await page.getByRole('button', { name: 'Remove Dentist' }).click();
  await expect(page.getByRole('region', { name: 'Dentist' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your plans' })).toBeFocused();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('region', { name: 'Dentist' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Dentist' }).click();
  const run = page.getByRole('region', { name: 'Run' });
  await expect(run).toContainText('The time is a guess.');
  await run.getByRole('button', { name: '7 AM' }).click();
  await run.getByRole('button', { name: '7 PM' }).click();
  await expect(run.getByRole('button', { name: '7 PM' }).first()).toBeVisible();
  await expect(run).not.toContainText('guess');
  await expect(page.getByRole('region', { name: 'Learn to bake bread' })).toContainText('Someday');
  // A weekly run says nothing about the museum, so that is the one question. No day in mind after all.
  await page.getByRole('region', { name: 'What day?' }).getByRole('button', { name: 'Someday' }).click();
  await page.getByRole('button', { name: 'Add all 3' }).click();
  await expect(page.getByText('Added: CS midterm, Standup and 1 more')).toBeVisible();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(shown(page, 'Learn to bake bread').first()).toBeVisible();
  await expect(shown(page, 'Museum').first()).toBeVisible();
});

test('two plans in one message that overlap are pointed out', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = {
    items: [
      planItem({ title: 'Dentist', sourceText: 'dentist Thursday 2 to 3 pm', date: '2026-12-31', weekday: 'thu', startTime: '14:00', endTime: '15:00' }),
      planItem({ title: 'Choir', sourceText: 'choir every Thursday at 2:30', date: '2026-12-31', weekday: 'thu', startTime: '14:30', endTime: '16:00', repeatDays: ['thu'] }),
      planItem({ title: 'Dinner', sourceText: 'dinner Thursday at 7 pm', date: '2026-12-31', weekday: 'thu', startTime: '19:00' }),
    ],
  };
  await setUp(page);
  await readPlans(page, 'dentist Thursday 2 to 3 pm, choir every Thursday at 2:30, dinner Thursday at 7 pm');
  await expect(page.getByRole('region', { name: 'Dentist' })).toContainText('At the same time as Choir');
  await expect(page.getByRole('region', { name: 'Choir' })).toContainText('At the same time as Dentist');
  await expect(page.getByRole('region', { name: 'Dinner' })).not.toContainText('At the same time');
});

test('two quick taps place a plan once, and add an event once', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: items.slice(0, 1) };
  await setUp(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('What').fill('Choir');
  await page.getByLabel('From').fill('18:00');
  await doubleTap(page.getByRole('button', { name: 'Save' }));
  await readPlans(page);
  await doubleTap(page.getByRole('button', { name: 'Add', exact: true }));
  await expect(page.getByRole('button', { name: 'Thursday, December 31, 1 event', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('button', { name: 'Sunday, December 27, 1 event', exact: true })).toBeVisible();
});

test('a failed save says so, keeps the form and can be tried again', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('What').fill('Choir');
  await page.getByLabel('From').fill('18:00');
  await breakStorage(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('This could not be saved. Please try again.')).toBeVisible();
  await expect(page.getByLabel('What')).toHaveValue('Choir');
  await page.evaluate(() => (window as unknown as { fixStorage(): void }).fixStorage());
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Added/)).toBeVisible();

  await breakStorage(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('This could not be undone. Please try again.')).toBeVisible();
  await page.evaluate(() => (window as unknown as { fixStorage(): void }).fixStorage());
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Undone')).toBeVisible();
});

test('the sentence cannot be changed while it is being read', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: items.slice(0, 1) };
  await setUp(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`${SERVER}/v1/plan`, async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await page.getByRole('button', { name: 'Plan' }).click();
  await page.getByLabel('Your plans').fill(message);
  await page.getByRole('button', { name: 'Read my plans' }).click();
  await expect(page.getByRole('button', { name: 'Reading…' })).toBeVisible();
  await expect(page.getByLabel('Your plans')).not.toBeEditable();
  release();
  await expect(page.getByRole('heading', { name: 'Your plans' })).toBeVisible();
});

test('the support page gives back the plan it covered', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: items.slice(2) };
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  server.question = () => ({ status: 200, body: { kind: 'support' } });
  await page.route(`${SERVER}/v1/question`, async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await openWriting(page);
  await write(page, 'A hard evening.');
  await readPlans(page);
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  release();
  await expect(page.getByRole('link', { name: 'call 988' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('region', { name: 'Dinner with Sam' })).toContainText(/Tomorrow\s*7 PM/);
});

test('a last date that was not understood is said plainly, and can be set', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Physio', kind: 'life', sourceText: 'physio every Monday at 9 until the end of February', startTime: '09:00', repeatDays: ['mon'], repeatUntil: '2027-02-29' })] };
  await setUp(page);
  await readPlans(page, 'physio every Monday at 9 until the end of February');
  const physio = page.getByRole('region', { name: 'Physio' });
  await expect(physio).toContainText('The last day was not clear, so it has no end.');
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
  await physio.getByRole('button', { name: 'Every Monday' }).click();
  await physio.getByRole('button', { name: /^Repeat/ }).click();
  await physio.getByLabel('Until (optional)').fill('2027-02-28');
  await expect(physio.getByRole('button', { name: 'Every Monday until Feb 28' })).toBeVisible();
  await expect(physio).not.toContainText('was not clear');
});

test('without any hint of a day there is one question for all of them', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [items[2]!, planItem({ title: 'Museum', kind: 'life', sourceText: 'museum', unclear: ['date', 'startTime'] })] };
  await setUp(page);
  await readPlans(page, 'dinner with Sam and museum');
  const place = page.getByRole('button', { name: 'Add all 2' });
  await expect(place).toBeDisabled();
  const ask = page.getByRole('region', { name: 'What day?' });
  await expect(ask).toHaveCount(1);
  await ask.getByRole('button', { name: 'Tomorrow' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Museum' })).toContainText(/Tomorrow\s*Any time/);
  await place.click();
  await expect(page.getByText('2 added')).toBeVisible();
});

test('today shows the same events as a dial and as a list', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByRole('img', { name: 'Now 9:41 AM. Nothing planned.' })).toBeVisible();
  await addByHand(page, 'Study', '11:00', '12:30');
  await expect(page.getByRole('img', { name: /Next: Study at 11:00 AM\. Study, 11:00 AM to 12:30 PM\./ })).toBeVisible();
  await expect(page.getByText('Study in 1 h 19 min')).toBeVisible();
  await page.getByRole('button', { name: 'Show the day as a list' }).click();
  await expect(page.getByRole('button', { name: 'Study 11:00 AM to 12:30 PM · Work' })).toBeVisible();
  await expect(page.getByText('Study in 1 h 19 min')).toBeVisible();
  await expect(page.getByText('Now 9:41 AM.')).toBeVisible();
  await expect(page.getByText('Longest free time: 12:30 PM to 10:00 PM')).toBeVisible();
  await stored(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Study 11:00 AM to 12:30 PM' })).toBeVisible();
});

for (const width of [375, 393, 440]) {
  test(`names around the dial are not cut off by the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    await addByHand(page, 'Conversation group downtown', '05:30', '06:30');
    // Wide letters need more room than most.
    await addByHand(page, 'WWWWWWWWWWWWWWWWWWWW', '17:30', '18:30');
    await expect(page.locator('.dial-name')).toHaveCount(3);
    const edges = await page.locator('.dial-name').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()));
    expect(Math.min(...edges.map(({ left }) => left))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...edges.map(({ right }) => right))).toBeLessThanOrEqual(width);
  });
}

test('one date of a repeat can be changed without the others', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addByHand(page, 'Run', '18:00', '19:00', async () => {
    await page.getByRole('radio', { name: 'Life' }).check();
    await repeat(page, 'Sun');
  });
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText('1h life', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Run, 6:00 PM' }).click();
  await page.getByLabel('From').fill('17:00');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Run, 5:00 PM to 7:00 PM, Life' })).toBeVisible();
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: 'Run, 6:00 PM to 7:00 PM, Life' }).click();
  await page.getByRole('radio', { name: 'All dates' }).check();
  await page.getByRole('button', { name: 'Delete all dates' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Nothing planned.')).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('button', { name: 'Run, 5:00 PM' })).toBeVisible();
});

test('an event with something missing is not saved', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Give it a name first.')).toBeVisible();
  await page.getByLabel('What').fill('Trip');
  await page.getByLabel('From').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Pick a start time')).toBeVisible();
  await page.getByRole('switch', { name: 'All day' }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All day: Trip')).toBeVisible();
});

test('planning by hand works with AI off', async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page, { ai: false });
  await page.getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByText('needs AI, which is off')).toBeVisible();
  await page.getByRole('button', { name: 'Add by hand' }).click();
  await expect(page.getByRole('heading', { name: 'Add something' })).toBeVisible();
  expect(server.planned).toEqual([]);
});

const calendar = (over: object = {}) => ({
  allowed: false,
  answer: true,
  calendars: [{ id: 'a', name: 'Home' }, { id: 'b', name: 'Birthdays' }],
  events: [
    { id: '1', title: 'Dentist', calendarId: 'a', startDate: NOW.getTime() + 3_600_000, endDate: NOW.getTime() + 7_200_000 },
    { id: '2', title: "Ana's birthday", calendarId: 'b', startDate: +new Date('2026-12-27T00:00-05:00'), endDate: +new Date('2026-12-28T00:00-05:00'), isAllDay: true },
  ],
  ...over,
});
const setCalendar = (page: Page, value: object) => page.evaluate((v) => localStorage.setItem('dev_calendar', JSON.stringify(v)), value);

test('iPhone events are shown when allowed, chosen by calendar, and never sent', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items };
  await setUp(page);
  await setCalendar(page, calendar());
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: "Show events from my iPhone’s calendar" }).click();
  await page.getByRole('switch', { name: 'Birthdays' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('img', { name: /Next: Dentist at 10:41 AM/ })).toBeVisible();
  await expect(page.getByText("Ana's birthday")).toHaveCount(0);

  await readPlans(page);
  expect(JSON.stringify([server.planned, server.asked])).not.toContain('Dentist');

  // Access is taken away in iOS Settings.
  await setCalendar(page, calendar({ allowed: false }));
  await stored(page);
  await page.reload();
  await expect(page.getByRole('img', { name: /Nothing planned/ })).toBeVisible();
});

test('declining calendar access changes nothing else', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await setCalendar(page, calendar({ answer: false }));
  await page.getByRole('button', { name: 'Settings' }).click();
  const toggle = page.getByRole('switch', { name: "Show events from my iPhone’s calendar" });
  await toggle.click();
  await expect(page.getByText('Access is off.')).toBeVisible();
  await expect(toggle).not.toBeChecked();
});

for (const width of [375, 440]) {
  test(`planning screens fit at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const server = await fakeServer(page);
    server.plan = { items };
    await setUp(page);
    const fits = async (name: string) => {
      for (const size of ['200%', '100%']) {
        await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} at ${size}`).toBeLessThanOrEqual(width);
      }
    };
    await addByHand(page, 'Study', '11:00', '12:30');
    await fits('Today');
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await fits('Week');
    await page.getByRole('button', { name: 'Study' }).click();
    await fits('Event');
    await page.getByRole('button', { name: 'Back' }).click();
    await readPlans(page);
    await fits('Plan');
    // A choice keeps its words whole, also inside a card.
    await page.getByRole('button', { name: 'Details' }).first().click();
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    for (const word of ['Work', 'Life']) {
      const box = (await page.locator('.choice span', { hasText: word }).first().boundingBox())!;
      expect(box.height, word).toBeLessThan(100);
    }
  });
}

test('a new plan starts at the next hour, and its end follows until one is picked', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  const [from, to] = [page.getByLabel('From'), page.getByLabel('To (optional)')];
  await expect(from).toHaveValue('10:00');
  await expect(to).toHaveValue('11:00');
  await from.fill('23:30');
  await expect(to).toHaveValue('00:30');
  await to.fill('23:45');
  await from.fill('22:00');
  await expect(to).toHaveValue('23:45');
  // What was picked is said in words.
  await expect(shown(page, '10:00 PM')).toBeVisible();
});

test('no form is wider than the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await fakeServer(page);
  await setUp(page);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button', { name: 'Settings' }).click();
  await fits();
  await page.getByRole('button', { name: 'Back' }).click();
  await addByHand(page, 'Run', '18:00', '19:00', () => repeat(page, 'Sun'));
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.getByRole('button', { name: 'Run, 6:00 PM' }).click();
  await fits();
  await page.getByRole('radio', { name: 'All dates' }).check();
  await fits();
});

test('what is planned for today from Today lands on the clock there', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Run', kind: 'life', sourceText: 'run today at 5', date: '2026-12-27', weekday: 'sun', startTime: '17:00', endTime: '17:30' })] };
  await setUp(page);
  await readPlans(page, 'run today at 5');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Colin/ })).toBeVisible();
  await expect(page.getByText(/^Added: /)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Your day' })).toContainText('Run in 7 h');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('region', { name: 'Your day' })).not.toContainText('Run');
});
