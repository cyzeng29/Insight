import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, planItem, setUp, shown, stored, write } from './helpers.ts';

/** What the iPhone's widget would have been given. */
const widget = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('dev_widget') ?? 'null') as { days: { date: string; questionId: string; text: string | null }[] } | null);

/** Leaves the app and comes back, which also brings the widget up to date. */
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

/** The id of today's question, once the widget has it. */
async function questionId(page: Page) {
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await comeBack(page);
  await expect.poll(async () => (await widget(page))?.days[0]?.text).toBe('Question number 1?');
  return (await widget(page))!.days[0]!.questionId;
}

const follow = (page: Page, url: string) =>
  page.evaluate((link) => {
    localStorage.setItem('dev_link', link);
    window.dispatchEvent(new Event('dev-link'));
  }, url);

const openSettings = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
};

test('the question can be hidden on the widget, and shown again', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const id = await questionId(page);
  await openSettings(page);
  await expect(page.getByText('Other people can see your lock screen.')).toBeVisible();
  const hide = page.getByRole('switch', { name: 'Hide my question on widgets' });
  await expect(hide).not.toBeChecked();
  await hide.click();
  await expect.poll(async () => (await widget(page))?.days[0]).toMatchObject({ questionId: id, text: null });
  expect(await page.evaluate(() => localStorage.getItem('dev_widget'))).not.toContain('Question number');
  await stored(page);
  await page.reload();
  await openSettings(page);
  await expect(hide).toBeChecked();
  await hide.click();
  await expect.poll(async () => (await widget(page))?.days[0]?.text).toBe('Question number 1?');
});

test('says so when the widget could not be changed', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await questionId(page);
  await openSettings(page);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'dev_widget') throw new Error('no app group');
      set.call(this, key, value);
    };
  });
  await page.getByRole('switch', { name: 'Hide my question on widgets' }).click();
  await expect(page.getByText('The widget could not be changed. Please try again.')).toBeVisible();
});

test('"Delete everything" also clears the widget', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await questionId(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Delete everything for good' }).click();
  await expect(page.getByLabel('What should I call you?')).toBeVisible();
  expect(await widget(page)).toBeNull();
});

test('a tap on the widget opens the page for its question', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const id = await questionId(page);
  await openSettings(page);
  await follow(page, `insightplus://write?question=${id}`);
  await expect(page.getByLabel('Your entry')).toBeVisible();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await write(page, 'From the widget');
  await expect(page.getByText('Entry saved')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Colin/ })).toBeVisible();
});

test('a link that starts the app opens its page once', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const id = await questionId(page);
  await stored(page);
  await page.evaluate((url) => localStorage.setItem('dev_link', url), `insightplus://write?question=${id}`);
  await page.reload();
  await expect(page.getByLabel('Your entry')).toBeVisible();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /Colin/ })).toBeVisible();
  await expect(page.getByLabel('Your entry')).toBeHidden();
});

test('a link before the first launch is finished waits, and opens Today', async ({ page }) => {
  await fakeServer(page);
  await page.addInitScript(() => localStorage.setItem('dev_link', 'insightplus://write?question=gone'));
  await setUp(page);
  await expect(page.getByLabel('Your entry')).toBeHidden();
});

for (const url of ['insightplus://today', 'insightplus://write?question=gone', 'insightplus://settings', 'nonsense']) {
  test(`${url} opens Today`, async ({ page }) => {
    await fakeServer(page);
    await setUp(page);
    await openWriting(page);
    await follow(page, url);
    await expect(page.getByRole('heading', { name: /Colin/ })).toBeVisible();
  });
}

test('on a day with the support card, a link opens Today', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const id = await questionId(page);
  await openWriting(page);
  await write(page, 'I want to kill myself');
  await expect(page.getByText('988').first()).toBeVisible();
  await comeBack(page);
  await expect.poll(async () => (await widget(page))?.days.some((day) => day.questionId === id) ?? false).toBe(false);
  await follow(page, `insightplus://write?question=${id}`);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(page.getByLabel('Your entry')).toBeHidden();
});

test('a link that arrives while writing keeps both drafts apart', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const id = await questionId(page);
  const field = page.getByLabel('Your entry');
  await openWriting(page);
  await field.fill('A thought of my own');
  await follow(page, `insightplus://write?question=${id}`);
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await expect(field).toHaveValue('');
  await field.fill('An answer');
  // The same link again must not lose what is on the page.
  await follow(page, `insightplus://write?question=${id}`);
  await expect(field).toHaveValue('An answer');
  await page.getByRole('button', { name: 'Back' }).click();
  await openWriting(page);
  await expect(field).toHaveValue('A thought of my own');
});

test('a tap on the widget does not lose an event or a Life item that is being typed', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const id = await questionId(page);
  const field = page.getByLabel('What', { exact: true });
  const back = page.getByRole('button', { name: 'Back' });

  await page.getByRole('button', { name: 'Add something' }).click();
  await field.fill('Choir practice in the old mill');
  await follow(page, `insightplus://write?question=${id}`);
  await expect(page.getByLabel('Your entry')).toBeVisible();
  // A second tap does not put the same page on top of itself.
  await page.getByLabel('Your entry').fill('An answer');
  await follow(page, `insightplus://write?question=${id}`);
  await expect(page.getByLabel('Your entry')).toHaveValue('An answer');
  await back.click();
  await expect(field).toHaveValue('Choir practice in the old mill');
  // There is no question to open here, so what is being typed stays in front.
  await follow(page, 'insightplus://today');
  await expect(field).toHaveValue('Choir practice in the old mill');
  await back.click();

  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Someday' }).click();
  await field.fill('Pottery class');
  await follow(page, `insightplus://write?question=${id}`);
  await write(page, 'From the widget');
  await expect(page.getByText('Entry saved')).toBeVisible();
  await expect(field).toHaveValue('Pottery class');
});

test('a tap on the widget does not lose a plan that is being checked', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Dinner', sourceText: 'dinner', date: '2026-12-28', weekday: 'mon', unclear: ['startTime'] })] };
  await setUp(page);
  const id = await questionId(page);
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await page.getByLabel('Your plans').fill('dinner tomorrow');
  await page.getByRole('button', { name: 'Read my plans' }).click();
  await page.getByRole('button', { name: '7 PM' }).click();
  await page.getByLabel('From').fill('18:00');
  await follow(page, `insightplus://write?question=${id}`);
  await expect(page.getByLabel('Your entry')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('region', { name: 'Dinner' })).toContainText(/Tomorrow\s*6 PM/);
});

test('the licences can be read from Settings', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Licenses' }).click();
  await expect(page.getByRole('heading', { name: 'Licenses' })).toBeVisible();
  await page.getByText('SQLCipher', { exact: true }).click();
  await expect(page.getByText('ZETETIC LLC').first()).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});
