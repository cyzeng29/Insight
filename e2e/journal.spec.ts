import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, SERVER, setUp, shown, stored, write } from './helpers.ts';

test('from first launch to an answered question that survives a restart', async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  expect(server.asked[0]!.entries[0]!.text).toContain('whether to change majors');

  await page.getByLabel('Question of the day').getByRole('button', { name: 'Question number 1?' }).click();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await write(page, 'Because I am scared of picking wrong.');
  await expect(page.getByText('Entry saved')).toBeVisible();

  await stored(page);
  await page.reload();
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByText('Because I am scared').click();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
});

test('a draft survives closing the app', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await page.getByLabel('Your entry').fill('half a thought');
  await stored(page);
  await page.reload();
  await openWriting(page);
  await expect(page.getByLabel('Your entry')).toHaveValue('half a thought');
});

test('taking back an edit or clearing a new page leaves nothing unfinished', async ({ page }) => {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByText('the lighthouse').click();
  await page.getByRole('button', { name: 'Edit' }).click();
  const field = page.getByLabel('Your entry');
  const original = await field.inputValue();
  await field.fill('A sentence I regret');
  await field.fill(original);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(field).toHaveValue(original);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();

  await openWriting(page);
  await field.fill('Never mind');
  await field.fill('');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Tonight’s page' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unfinished' })).toHaveCount(0);
});

test('an unfinished answer can be found, finished or discarded on a later day', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Question number 1?' }).click();
  await page.getByLabel('Your entry').fill('Half an answer about the lighthouse');
  await stored(page);
  await page.clock.setSystemTime(new Date('2026-12-28T08:00:00-05:00'));
  await page.reload();
  await expect(page.getByText('Question number 2?')).toBeVisible();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();

  const unfinished = page.getByRole('region', { name: 'Unfinished' });
  await unfinished.getByRole('button', { name: 'Discard' }).click();
  await expect(unfinished).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await unfinished.getByRole('button', { name: /^Answer.*Half an answer/ }).click();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await expect(page.getByLabel('Your entry')).toHaveValue('Half an answer about the lighthouse');
  await write(page, 'A whole answer');
  await expect(page.getByText('A whole answer')).toBeVisible();
  await expect(unfinished).toHaveCount(0);
});

test('the question changes at midnight with the date, on Today and in Journal', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.clock.setSystemTime(new Date('2026-12-28T00:01:00-05:00'));
  await page.clock.runFor(25_000);
  await expect(page.getByText('Monday · Dec 28')).toBeVisible();
  await expect(page.getByText('Question number 2?')).toBeVisible();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByText('Question number 2?')).toBeVisible();
  await page.clock.setSystemTime(new Date('2026-12-29T00:01:00-05:00'));
  await page.clock.runFor(25_000);
  await expect(page.getByText('Question number 3?')).toBeVisible();
});

test('going back returns to the same place in the list', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 400 });
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'See all' }).scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => window.scrollY);
  expect(place).toBeGreaterThan(0);
  await page.getByText('whether to change majors').click();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place);
});

test('an entry can be edited and deleted', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByText('whether to change majors').click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await write(page, 'Changed my mind');
  await expect(page.getByText('Changed my mind')).toBeVisible();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Changed my mind')).toBeVisible();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('source dates open their entry', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Dec 27', exact: true }).click();
  await expect(shown(page, 'whether to change majors')).toBeVisible();
  // The writing page shows them too, and keeps what was typed.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await expect(shown(page, 'A question from one entry')).toBeVisible();
  await page.getByLabel('Your entry').fill('Half an answer');
  await page.getByRole('button', { name: 'Dec 27', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('Your entry')).toHaveValue('Half an answer');
});

test('the journal shows the streak and lists all entries', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tonight’s page' })).toBeVisible();
  await expect(page.getByText('1-day streak')).toBeVisible();
  await page.getByRole('button', { name: 'or talk it out' }).click();
  await expect(page.getByPlaceholder('Tap the microphone on your keyboard, and talk…')).toBeFocused();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'See all' }).click();
  await shown(page, 'whether to change majors').click();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
});

for (const width of [375, 440]) {
  test(`journal pages fit at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    const fits = async (name: string) => {
      for (const size of ['200%', '100%']) {
        await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} at ${size}`).toBeLessThanOrEqual(width);
      }
    };
    await openWriting(page);
    await page.getByLabel('Your entry').fill('An unfinished page with a first line that is longer than the screen is wide');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('region', { name: 'Unfinished' })).toBeVisible();
    await fits('Journal');
    await page.getByRole('button', { name: 'Write', exact: true }).click();
    await fits('Write');
  });
}

test('a question can be swapped twice', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: /2 left/ }).click();
  await expect(page.getByText('Question number 2?')).toBeVisible();
  await page.getByRole('button', { name: /1 left/ }).click();
  await expect(page.getByText('Question number 3?')).toBeVisible();
  await expect(page.getByRole('button', { name: /something else/ })).toHaveCount(0);
});

test('another question is only offered while one can be asked', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Let AI' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await expect(page.getByRole('button', { name: /something else/ })).toHaveCount(0);
});

test('without permission nothing is sent, and journaling works', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => request.url().startsWith(SERVER) && requests.push(request.url()));
  await fakeServer(page);
  await setUp(page, { ai: false });
  await expect(page.getByText('Daily questions are off.')).toBeVisible();
  await openWriting(page);
  await write(page, 'Just for me');
  await expect(page.getByText('Entry saved')).toBeVisible();
  expect(requests).toEqual([]);

  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Open Settings' }).click();
  await page.getByRole('switch', { name: 'Let AI' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('Question number 1?')).toBeVisible();
});

test('a failed request explains itself and can be tried again', async ({ page }) => {
  const server = await fakeServer(page);
  const good = server.question;
  server.question = () => ({ status: 429, body: { error: { code: 'daily_limit', retryAfter: 3600 } } });
  await setUp(page);
  await expect(page.getByText('Today’s AI requests are used up', { exact: false })).toBeVisible();
  server.question = good;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/Question number/)).toBeVisible();
});

test('words of danger bring support instead of a question', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await write(page, 'I want to kill myself');
  const call = page.getByRole('link', { name: 'call 988' });
  await expect(call).toHaveAttribute('href', 'tel:988');
  // The browser's own blue cannot be read on paper.
  expect(await call.evaluate((link) => getComputedStyle(link).color === getComputedStyle(link.parentElement!).color)).toBe(true);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('link', { name: 'text 988' })).toBeVisible();
  await expect(page.getByText(/Question number/)).toHaveCount(0);
});

test('export, delete everything and import', async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export everything' }).click()]);
  const file = await readFile(await download.path(), 'utf8');
  expect(file).toContain('whether to change majors');

  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Delete everything for good' }).click();
  await expect(page.getByLabel('What should I call you?')).toBeVisible();
  await expect.poll(() => server.forgotten).toBe(1);
  await expect.poll(() => page.evaluate(() => localStorage.length)).toBe(0);

  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'No, keep AI off' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('not an Insight+ export')).toBeVisible();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(page.getByText('1 entry added')).toBeVisible();
});

const backup = {
  app: 'insight', format: 1,
  tables: {
    questions: [], entries: [], question_sources: [],
    settings: [{ key: 'name', value: '"Mara"' }, { key: 'theme', value: '"ocean"' }],
  },
};

test('an imported name and theme show at once, and are not overwritten', async ({ page }) => {
  await fakeServer(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'No, keep AI off' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Forest' }).check();
  await page.getByLabel('Your name').fill('Someone');
  await page.getByLabel('Your name').blur();
  await stored(page);
  // The file wins over what this phone has only if this phone has nothing.
  await erase(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'No, keep AI off' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('Imported. No new entries.')).toBeVisible();
  await expect(page.getByLabel('Your name')).toHaveValue('Mara');
  await expect(page.getByRole('radio', { name: 'Ocean' })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean');
  await page.getByLabel('Your name').focus();
  await page.getByLabel('Your name').blur();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: /Mara/ })).toBeVisible();
});

async function erase(page: Page) {
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Delete everything for good' }).click();
  await expect(page.getByLabel('What should I call you?')).toBeVisible();
}

test("deleting everything without a connection deletes the server's record later", async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.route(`${SERVER}/v1/installs/current`, (route) => route.abort());
  await page.getByRole('button', { name: 'Settings' }).click();
  await erase(page);
  await page.getByLabel('What should I call you?').fill('Mara');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'No, keep AI off' }).click();
  await expect(page.getByRole('heading', { name: /Mara/ })).toBeVisible();
  await stored(page);
  // The connection is back.
  await page.unroute(`${SERVER}/v1/installs/current`);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Mara/ })).toBeVisible();
  await expect.poll(() => server.forgotten).toBe(1);
});

test('deleting everything does not wait for a slow server', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.route(`${SERVER}/v1/installs/current`, () => {});
  await page.getByRole('button', { name: 'Settings' }).click();
  await erase(page);
});

test('entries from the first version arrive on launch', async ({ page }) => {
  await fakeServer(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('groq_key', 'gsk_x');
    localStorage.setItem('insight_theme', 'ocean');
    localStorage.setItem('insight_abc_entries', JSON.stringify([{ id: 1, date: '2026-06-18T12:00:00.000Z', text: 'From the old app', tags: ['mood'] }]));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'No, keep AI off' }).click();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByText('From the old app')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean');
  expect(await page.evaluate(() => localStorage.getItem('groq_key'))).toBeNull();
});

test('works from its own files, with no other site', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (!/^(http:\/\/localhost:(4173|8787)|data:|blob:)/.test(request.url())) outside.push(request.url());
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  expect(outside).toEqual([]);
  expect(problems).toEqual([]);
});

for (const width of [375, 440]) {
  test(`every setting can be reached at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    for (const size of ['100%', '200%']) {
      await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
      const settings = page.getByRole('button', { name: 'Settings' });
      if (await settings.isVisible()) await settings.click();
      for (const control of await page.locator('button:visible, input:visible, .theme').all()) {
        await control.scrollIntoViewIfNeeded();
        const box = (await control.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}

test('the dock stays on a small screen, with text twice as large', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await fakeServer(page);
  await setUp(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  for (const name of ['Today', 'Week', 'Journal', 'Life']) {
    await page.getByRole('button', { name, exact: true }).click();
    const box = (await page.getByRole('navigation').boundingBox())!;
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(375);
  }
});
