import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { fakeServer, setUp, SERVER, write } from './helpers.ts';

test('from first launch to an answered question that survives a restart', async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  expect(server.asked[0]!.entries[0]!.text).toContain('whether to change majors');

  await page.getByLabel('Question of the day').getByRole('button', { name: 'Write' }).click();
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await write(page, 'Because I am scared of picking wrong.');
  await expect(page.getByText('Entry saved')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.getByRole('button', { name: 'Journal' }).click();
  await page.getByText('Because I am scared').click();
  await expect(page.getByText('Question number 1?')).toBeVisible();
});

test('a draft survives closing the app', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Write' }).click();
  await page.getByLabel('Your entry').fill('half a thought');
  await page.waitForTimeout(200);
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: 'Write' }).click();
  await expect(page.getByLabel('Your entry')).toHaveValue('half a thought');
});

test('an entry can be edited and deleted', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Journal' }).click();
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
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Detroit' });
  await page.getByRole('button', { name: today }).click();
  await expect(page.getByText('whether to change majors')).toBeVisible();
});

test('a question can be swapped twice', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: /2 left/ }).click();
  await expect(page.getByText('Question number 2?')).toBeVisible();
  await page.getByRole('button', { name: /1 left/ }).click();
  await expect(page.getByText('Question number 3?')).toBeVisible();
  await expect(page.getByRole('button', { name: /something else/ })).toHaveCount(0);
});

test('without permission nothing is sent, and journaling works', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => request.url().startsWith(SERVER) && requests.push(request.url()));
  await fakeServer(page);
  await setUp(page, { ai: false });
  await expect(page.getByText('Daily questions are off.')).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Write' }).click();
  await write(page, 'Just for me');
  await expect(page.getByText('Entry saved')).toBeVisible();
  expect(requests).toEqual([]);

  await page.getByRole('button', { name: 'Open Settings' }).click();
  await page.getByRole('switch').click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('Question number 1?')).toBeVisible();
});

test('a failed request explains itself and can be tried again', async ({ page }) => {
  const server = await fakeServer(page);
  const good = server.question;
  server.question = () => ({ status: 429, body: { error: { code: 'daily_limit', retryAfter: 3600 } } });
  await setUp(page);
  await expect(page.getByText("Today's AI requests are used up", { exact: false })).toBeVisible();
  server.question = good;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/Question number/)).toBeVisible();
});

test('words of danger bring support instead of a question', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Write' }).click();
  await write(page, 'I want to kill myself');
  await expect(page.getByRole('link', { name: 'call 988' })).toHaveAttribute('href', 'tel:988');
  await page.getByRole('button', { name: 'Close' }).click();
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
  expect(server.forgotten).toBe(1);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);

  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'No, keep AI off' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('not an Insight+ export')).toBeVisible();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(page.getByText('1 entry added')).toBeVisible();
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
  await page.getByRole('button', { name: 'Journal' }).click();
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
