import { expect, test, type Page } from '@playwright/test';
import { fakeServer, NOW, setUp, shown } from './helpers.ts';
import { addEntry, addMeasure, addRating, change } from './saved.ts';

const RUN = 'Went for a run along the cold river before the sun was up.';
const FULL = [
  addEntry('a', '2026-12-01', 'Went for a run.'), addEntry('b', '2026-12-21', RUN), addEntry('c', '2026-12-24', 'Another run, slow and quiet.'),
  addMeasure('sleep', 'Sleep', 'high', 1), addRating('sleep', '2026-12-21', 8), addRating('sleep', '2026-12-23', 6),
].join('\n');

async function begin(page: Page, sql = FULL) {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await expect(page.getByText('Question number 1?')).toBeVisible();
  if (sql) await change(page, sql);
}
const card = (page: Page) => page.getByRole('button', { name: 'Your week, in a minute' });
const title = (page: Page, name: string) => page.getByRole('heading', { name });
const story = (page: Page) => page.locator('.story');

test('the week plays by itself, and ends with something to write about', async ({ page }) => {
  await begin(page);
  await card(page).click();
  await expect(title(page, 'Seven days, one turn each.')).toBeVisible();
  await expect(page.getByText('Pages on 3 days.', { exact: true })).toBeVisible();
  const wait = () => page.clock.runFor(12_000);
  await wait();
  await expect(title(page, 'How the days felt.')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(title(page, 'One word came back.')).toBeVisible();
  await expect(page.getByText('On Monday and Thursday.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(title(page, 'You wrote this down.')).toBeVisible();
  await page.getByRole('button', { name: 'Open the page' }).click();
  await expect(shown(page, 'Monday, December 21, 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(title(page, 'What would you keep from this week?')).toBeVisible();
  await page.getByRole('button', { name: 'Write about it' }).click();
  // The question comes along.
  await expect(shown(page, 'About the week')).toBeVisible();
  await expect(page.locator('.writing .question')).toHaveText('What would you keep from this week?');
  await page.getByLabel('Your entry').fill('The river.');
  await page.getByRole('button', { name: 'Save' }).click();
  // Not back in the story, but where the page is now.
  await expect(shown(page, 'Entry saved')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Journal', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.slip-text').first()).toHaveText('The river.');
});

test('taps go both ways, holding stops the time, and a pull down closes', async ({ page }) => {
  await begin(page);
  await card(page).click();
  await expect(title(page, 'Seven days, one turn each.')).toBeVisible();
  await page.mouse.click(330, 400);
  await expect(title(page, 'How the days felt.')).toBeVisible();
  await page.mouse.click(40, 400);
  await expect(title(page, 'Seven days, one turn each.')).toBeVisible();

  await page.mouse.move(330, 400);
  await page.mouse.down();
  await page.clock.runFor(30_000);
  await page.mouse.up();
  await expect(title(page, 'Seven days, one turn each.')).toBeVisible();

  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.runFor(30_000);
  await expect(title(page, 'Seven days, one turn each.')).toBeVisible();
  await page.getByRole('button', { name: 'Play' }).click();

  const pull = async (by: number) => {
    await page.mouse.move(200, 300);
    await page.mouse.down();
    await page.mouse.move(202, 300 + by, { steps: 4 });
    await page.mouse.up();
  };
  await pull(50);
  await expect(story(page)).toBeVisible();
  await pull(200);
  await expect(story(page)).toHaveCount(0);
  await expect(card(page)).toBeVisible();
});

test('with the keyboard it waits, and without motion it shows the end of each picture', async ({ page }) => {
  await begin(page);
  await card(page).click();
  await page.keyboard.press('ArrowRight');
  await expect(title(page, 'How the days felt.')).toBeVisible();
  await page.clock.runFor(30_000);
  await expect(title(page, 'How the days felt.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(story(page)).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await card(page).click();
  await expect(shown(page, 'Dec 21 – 27')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  await page.clock.runFor(30_000);
  await expect(title(page, 'Seven days, one turn each.')).toBeVisible();
});

test('it is offered on Sunday and Monday, and for past weeks in Week', async ({ page }) => {
  await begin(page);
  await expect(card(page)).toBeVisible();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(card(page)).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByText('Dec 14–20')).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  await page.clock.setSystemTime(new Date(NOW.getTime() + 2 * 86_400_000));
  await page.reload();
  await expect(page.getByText('Tuesday · Dec 29')).toBeVisible();
  await expect(page.getByText('How is today so far?')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(card(page)).toBeVisible();
});

test('it is not offered while the support card is there, and never shows what was flagged', async ({ page }) => {
  await begin(page, `DELETE FROM entries; ${addEntry('x', '2026-12-23', 'Words that were flagged', 'flagged')}`);
  await expect(page.getByText('How is today so far?')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await change(page, `${FULL} INSERT OR REPLACE INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`);
  await expect(page.getByRole('region', { name: 'Your day' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText('Dec 21–27')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('the page of a sentence can be deleted while the story is open', async ({ page }) => {
  await begin(page);
  await card(page).click();
  for (const next of ['How the days felt.', 'One word came back.', 'You wrote this down.']) {
    await page.keyboard.press('ArrowRight');
    await expect(title(page, next)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Open the page' }).click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(story(page)).toBeVisible();
  await expect(shown(page, RUN)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card(page)).toBeVisible();
});

test('a hard week is not asked anything, also not on the page after it', async ({ page }) => {
  await begin(page, `DELETE FROM entries; ${addEntry('a', '2026-12-22', 'Tea and snow.')} ${addMeasure('sleep', 'Sleep', 'high', 1)} ${addRating('sleep', '2026-12-22', 1)} ${addRating('sleep', '2026-12-24', 2)}`);
  await card(page).click();
  await page.keyboard.press('ArrowRight');
  await expect(title(page, 'How the days felt.')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(title(page, 'That was the week. You can put it down here.')).toBeVisible();
  await page.getByRole('button', { name: 'Write about it' }).click();
  await expect(shown(page, 'About the week')).toBeVisible();
  await expect(page.locator('.writing .question')).toHaveCount(0);
});
