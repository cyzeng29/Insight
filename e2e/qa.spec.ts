/**
 * Defects found by independent QA. Each test states the correct behaviour and
 * fails until the defect is fixed. All journal text here is made up.
 */
import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, planItem, setUp, SERVER, write } from './helpers.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Two taps with nothing in between, as with a nervous finger while the phone is still saving. */
const doubleTap = (page: Page, name: string) =>
  button(page, name).evaluate((element: HTMLElement) => {
    element.click();
    element.click();
  });

async function readPlans(page: Page, text: string) {
  await button(page, 'Plan').click();
  await page.getByLabel('Your plans').fill(text);
  await button(page, 'Read my plans').click();
}

test('an edit that was taken back does not return later', async ({ page }) => {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await button(page, 'Journal').click();
  await page.getByText('the lighthouse').click();
  await button(page, 'Edit').click();
  const field = page.getByLabel('Your entry');
  const original = await field.inputValue();
  await field.fill('A sentence I regret');
  await page.waitForTimeout(100);
  await field.fill(original);
  await page.waitForTimeout(100);
  await button(page, 'Back').click();
  await button(page, 'Edit').click();
  await expect(field).toHaveValue(original);
});

test('an unfinished answer can still be found the next day', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByLabel('Question of the day').getByRole('button', { name: 'Write' }).click();
  await page.getByLabel('Your entry').fill('Half an answer about the lighthouse');
  await page.waitForTimeout(200);
  await page.clock.setSystemTime(new Date('2026-12-28T08:00:00-05:00'));
  await page.reload();
  await expect(page.getByText('Question number 2?')).toBeVisible();

  const places: string[] = [await page.locator('main').innerText()];
  await page.getByLabel('Question of the day').getByRole('button', { name: 'Write' }).click();
  places.push(await page.getByLabel('Your entry').inputValue());
  await button(page, 'Back').click();
  await button(page, 'Journal').click();
  await page.waitForTimeout(200);
  places.push(await page.locator('main').innerText());
  await button(page, 'Write').click();
  places.push(await page.getByLabel('Your entry').inputValue());
  expect(places.join('\n')).toContain('Half an answer about the lighthouse');
});

test('two quick taps on Save add one event', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Add something').click();
  await page.getByLabel('What').fill('Choir');
  await page.getByLabel('From').fill('18:00');
  await doubleTap(page, 'Save');
  await button(page, 'Week').click();
  await expect(page.getByRole('button', { name: /^Sunday, December 27, 1 event$/ })).toBeVisible();
});

test('two quick taps on "Add it" place a plan once', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Choir', sourceText: 'choir on Thursday at 6 pm', date: '2026-12-31', weekday: 'thu', startTime: '18:00' })] };
  await setUp(page);
  await readPlans(page, 'choir on Thursday at 6 pm');
  await doubleTap(page, 'Add it');
  await expect(page.getByRole('button', { name: /^Thursday, December 31, 1 event$/ })).toBeVisible();
});

test("the question changes at midnight along with the date above it", async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.clock.setSystemTime(new Date('2026-12-28T00:01:00-05:00'));
  await page.clock.runFor(25_000);
  await expect(page.getByText('Monday, December 28')).toBeVisible();
  await expect(page.getByText('Question number 2?')).toBeVisible();
});

test('answering "Yes" to "Did it happen?" can be undone', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Life').click();
  await button(page, 'Add to Life').click();
  await page.getByLabel('What').fill('Run');
  await page.getByRole('radio', { name: 'Keep doing it' }).check();
  await button(page, 'Save').click();
  await page.getByRole('button', { name: /^Run/ }).click();
  await button(page, 'Pick a time for it').click();
  await page.getByLabel('From').fill('07:00');
  await page.getByLabel('To (optional)').fill('08:00');
  await button(page, 'Save').click();
  await page.clock.fastForward(10_000);
  await page.getByRole('region', { name: 'Did it happen?' }).getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByText('1 of 2 this week')).toBeVisible();
  // The way back must be for the answer, not for the event that was added before it.
  await expect(page.getByText('Added', { exact: true })).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
});

test('two plans in one message that overlap are pointed out', async ({ page }) => {
  const server = await fakeServer(page);
  const message = 'dentist Thursday 2 to 3 pm, choir Thursday 2:30 to 4 pm';
  server.plan = {
    items: [
      planItem({ title: 'Dentist', sourceText: 'dentist Thursday 2 to 3 pm', date: '2026-12-31', weekday: 'thu', startTime: '14:00', endTime: '15:00' }),
      planItem({ title: 'Choir', sourceText: 'choir Thursday 2:30 to 4 pm', date: '2026-12-31', weekday: 'thu', startTime: '14:30', endTime: '16:00' }),
    ],
  };
  await setUp(page);
  await readPlans(page, message);
  await expect(page.getByRole('region', { name: 'Choir' })).toBeVisible();
  await expect(page.getByText(/At the same time as (Dentist|Choir)/).first()).toBeVisible();
});

test('words typed while the plan is being read are not lost', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Choir', sourceText: 'choir on Thursday at 6 pm', date: '2026-12-31', weekday: 'thu', startTime: '18:00' })] };
  await setUp(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`${SERVER}/v1/plan`, async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await readPlans(page, 'choir on Thursday at 6 pm');
  const field = page.getByLabel('Your plans');
  await expect(button(page, 'Reading…')).toBeVisible();
  // Either the field cannot be changed now, or what is typed must survive.
  if (await field.isEditable()) {
    await field.fill('choir on Thursday at 6 pm, vet on Friday at 9');
    release();
    await button(page, 'Add it').click();
    await expect(page.getByRole('button', { name: /^Choir/ })).toBeVisible();
    await button(page, 'Plan').click();
    await expect(field).toHaveValue(/vet on Friday/);
  }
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
  await button(page, 'Continue').click();
  await button(page, 'No, keep AI off').click();
  await button(page, 'Settings').click();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('entries added')).toBeVisible();
  await page.getByLabel('Your name').focus();
  await page.getByLabel('Your name').blur();
  await button(page, 'Back').click();
  await expect(page.getByRole('heading', { name: /Mara/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean');
});

async function eraseAll(page: Page) {
  await button(page, 'Settings').click();
  await button(page, 'Delete everything').click();
  await button(page, 'Continue').click();
  await button(page, 'Delete everything for good').click();
}

test("deleting everything without a connection deletes the server's record later", async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.route(`${SERVER}/v1/installs/current`, (route) => route.abort());
  await eraseAll(page);
  await page.getByLabel('What should I call you?').fill('Mara');
  await button(page, 'Continue').click();
  await button(page, 'No, keep AI off').click();
  await expect(page.getByRole('heading', { name: /Mara/ })).toBeVisible();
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
  await eraseAll(page);
  await expect(page.getByLabel('What should I call you?')).toBeVisible();
});

test('a failed save of an event says so', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Add something').click();
  await page.getByLabel('What').fill('Choir');
  await page.getByLabel('From').fill('18:00');
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new Error('The disk is full');
    };
  });
  await button(page, 'Save').click();
  await expect(page.getByRole('status').filter({ hasText: /could not be saved/ })).toBeVisible();
});

test('the support page gives back the plan it covered', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Choir', sourceText: 'choir on Thursday', date: '2026-12-31', weekday: 'thu' })] };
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
  await readPlans(page, 'choir on Thursday');
  await page.getByLabel('What time?').fill('18:00');
  release();
  await button(page, 'Close').click();
  await expect(page.getByLabel('What time?')).toHaveValue('18:00');
});

test('"Pick a time for it" keeps a change to the item', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Life').click();
  await button(page, 'Add to Life').click();
  await page.getByLabel('What').fill('Musem');
  await button(page, 'Save').click();
  await page.getByRole('button', { name: /^Musem/ }).click();
  await page.getByLabel('What').fill('Museum');
  await button(page, 'Pick a time for it').click();
  await expect(page.getByLabel('What')).toHaveValue('Museum');
});
