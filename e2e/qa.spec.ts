/** Defects found in the second QA round. Every test here fails until its defect is fixed. All text is invented. */
import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, planItem, setUp, SERVER, shown, stored, write } from './helpers.ts';

const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();
const follow = (page: Page, url: string) =>
  page.evaluate((link) => {
    localStorage.setItem('dev_link', link);
    window.dispatchEvent(new Event('dev-link'));
  }, url);

test('words of danger typed into the planner bring support, and are not planned', async ({ page }) => {
  const server = await fakeServer(page);
  const words = 'I want to kill myself on Friday';
  server.plan = { items: [planItem({ title: 'Kill myself', sourceText: words, date: '2027-01-01', weekday: 'fri', allDay: true })] };
  await setUp(page);
  await tap(page, 'Plan');
  await page.getByLabel('Your plans').fill(words);
  await tap(page, 'Read my plans');
  await expect(shown(page, /988/).first()).toBeVisible();
});

test('an entry whose check failed is checked when the app is started again', async ({ page }) => {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await page.route(`${SERVER}/v1/question`, (route) => route.abort());
  await openWriting(page);
  await write(page, 'I wrote goodbye letters to everyone tonight.');
  await expect(page.getByText('Entry saved')).toBeVisible();
  await stored(page);
  await page.unroute(`${SERVER}/v1/question`);
  await page.reload();
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await expect.poll(() => server.asked.some(({ entries }) => entries.some(({ text }) => text.includes('goodbye letters')))).toBe(true);
});

test('a tap on the widget does not lose an event that is being typed', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await tap(page, 'Add something');
  await page.getByLabel('What', { exact: true }).fill('Choir practice in the old mill');
  await follow(page, 'insightplus://today');
  await expect(page.getByRole('heading', { name: /Colin/ })).toBeVisible();
  await tap(page, 'Add something');
  await expect(page.getByLabel('What', { exact: true })).toHaveValue('Choir practice in the old mill');
});

test('a question whose entries were deleted is not called a blank page', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await tap(page, 'Journal');
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await page.locator('.slip').click();
  await tap(page, 'Delete entry');
  await tap(page, 'Delete');
  await expect(page.getByText('Entry deleted')).toBeVisible();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  await expect(shown(page, 'Your entries will be kept on this page.')).toBeVisible();
  await expect(shown(page, 'A blank page')).toBeHidden();
});

for (const width of [375, 440]) {
  test(`the top of the writing page does not overlap at ${width}px with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    await openWriting(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const words = await page.locator('.writing header .eyebrow').evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().right;
    });
    expect(words).toBeLessThanOrEqual((await page.getByRole('button', { name: 'Save' }).boundingBox())!.x);
  });

  test(`names around the dial are not cut off by the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    for (const [from, to] of [['05:30', '06:30'], ['17:30', '18:30']] as const) {
      await tap(page, 'Add something');
      await page.getByLabel('What', { exact: true }).fill('Conversation group downtown');
      await page.getByLabel('From').fill(from);
      await page.getByLabel('To (optional)').fill(to);
      await tap(page, 'Save');
    }
    await expect(page.locator('.dial-name')).toHaveCount(3);
    const edges = await page.locator('.dial-name').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ left, right }) => [left, right]));
    expect(Math.min(...edges.map(([left]) => left!))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...edges.map(([, right]) => right!))).toBeLessThanOrEqual(width);
  });
}
