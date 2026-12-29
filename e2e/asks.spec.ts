import { expect, test, type Page } from '@playwright/test';
import { askedFor, fakeServer, setUp, still, write } from './helpers.ts';
import { addEntry, change } from './saved.ts';

const RUN = `INSERT INTO life_items (id, type, title, target_count, target_period, created_at) VALUES ('r', 'resolution', 'Run', 2, 'week', '2026-12-01T12:00:00.000Z');
  INSERT INTO events (id, title, kind, date, start_time, end_time, time_zone, all_day, repeat_days, life_item_id)
  VALUES ('e', 'Run', 'life', '2026-12-29', '10:00', '11:00', 'America/Detroit', 0, '[]', 'r');`;
const TUESDAY = '2026-12-29T09:41:00-05:00';

async function begin(page: Page, at: string, sql = '') {
  await fakeServer(page);
  await setUp(page);
  await page.clock.setSystemTime(new Date(at));
  if (sql) await change(page, sql);
  else await page.reload();
}
const asks = (page: Page) => page.locator('.asks');
const region = (page: Page, name: string) => asks(page).getByRole('region', { name });
const later = (page: Page) => asks(page).getByRole('button', { name: 'Not now' });
const line = (page: Page, name: string) => asks(page).locator('.asks-beside').getByRole('button', { name });
const end = (page: Page) => page.getByText('That’s all for now.');

test('one thing is asked, what is set aside waits in the line, and in the end there is nothing', async ({ page }) => {
  await begin(page, '2026-12-29T19:00:00-05:00');
  await expect(region(page, 'Check-in')).toBeVisible();
  await expect(asks(page).getByRole('region')).toHaveCount(1);
  await expect(asks(page).locator('.asks-beside')).toHaveCount(0);
  await later(page).press('Enter');
  // The keyboard goes along.
  await expect(region(page, 'Question of the day')).toBeFocused();
  await expect(asks(page).getByRole('region')).toHaveCount(1);
  await later(page).click();
  await expect(end(page)).toBeFocused();
  await expect(asks(page).getByRole('region')).toHaveCount(0);

  await page.reload();
  await expect(end(page)).toBeVisible();
  await line(page, 'Question').click();
  await expect(region(page, 'Question of the day')).toBeVisible();
  await expect(line(page, 'Question')).toHaveCount(0);
  await line(page, 'Rate today').click();
  await page.getByRole('slider', { name: 'Sleep', exact: true }).press('6');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(line(page, 'Your ratings')).toBeVisible();
  await expect(region(page, 'Question of the day')).toBeVisible();
});

test('nothing changes by itself while it is looked at, and after leaving it does', async ({ page }) => {
  await begin(page, TUESDAY, RUN);
  await expect(region(page, 'Question of the day')).toBeVisible();
  await page.waitForTimeout(600);
  // The run ends, and it gets late.
  await page.clock.setSystemTime(new Date('2026-12-29T18:00:00-05:00'));
  await page.clock.runFor(70_000);
  await expect(region(page, 'Question of the day')).toBeVisible();
  // Also after a page that covered it.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForTimeout(600);
  await expect(region(page, 'Question of the day')).toBeVisible();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(region(page, 'Did it happen?')).toBeVisible();
});

test('an answer brings the next thing, and Undo brings it back', async ({ page }) => {
  await begin(page, '2026-12-29T12:00:00-05:00', RUN);
  const happened = region(page, 'Did it happen?');
  await happened.getByRole('button', { name: 'Yes' }).click();
  await expect(region(page, 'Question of the day')).toBeVisible();
  await expect(happened).toHaveCount(0);
  await still(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(happened).toBeVisible();
  await expect(region(page, 'Question of the day')).toHaveCount(0);
});

test('on Monday the week is first, and once seen it makes way', async ({ page }) => {
  await begin(page, '2026-12-28T09:00:00-05:00', addEntry('a', '2026-12-24', 'A slow day by the river.'));
  await region(page, 'Looking back').getByRole('button', { name: 'Your week' }).click();
  await expect(page.locator('.story')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(region(page, 'Question of the day')).toBeVisible();
  await expect(line(page, 'Your week')).toBeVisible();
});

test('an answered question is not asked again', async ({ page }) => {
  await begin(page, TUESDAY);
  await (await askedFor(page, 'Question of the day')).getByRole('button').click();
  await write(page, 'The quiet one.');
  await expect(page.getByText('Entry saved')).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(end(page)).toBeVisible();
  await expect(line(page, 'Question')).toHaveCount(0);
});

test('without motion it changes at once, and it fits with large text', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await begin(page, '2026-12-28T19:00:00-05:00', RUN + addEntry('a', '2026-12-24', 'A slow day by the river.'));
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  for (let i = 0; i < 4; i++) {
    await asks(page).getByRole('button', { name: /^Not (now|this week)$/ }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
  await expect(end(page)).toBeVisible();
});
