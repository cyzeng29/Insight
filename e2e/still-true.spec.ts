import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown, still, write } from './helpers.ts';
import { ask, change } from './saved.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true });
const card = (page: Page) => page.getByRole('region', { name: 'Still true?' });
const OLD = 'Quiet evening. I want to make fewer things and make them well.';
const asked = (id: string, date: string, text = OLD) =>
  `INSERT INTO questions (id, for_date, text, state, created_at) VALUES ('${id}', '${date}', 'What about ${id}?', 'active', '${date}T12:00:00.000Z');
   INSERT INTO entries (id, text, date, created_at, updated_at, question_id, tags, ai_check) VALUES ('e-${id}', '${text}', '${date}', '${date}T17:00:00.000Z', '${date}T17:00:00.000Z', '${id}', '[]', 'settled');`;

async function open(page: Page, sql = asked('time', '2026-11-20')) {
  await fakeServer(page);
  await setUp(page);
  await change(page, sql);
  await button(page, 'Journal').click();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
}

test('“Still true” keeps a mark on the entry and in Past questions, and can be undone', async ({ page }) => {
  await open(page);
  await expect(card(page)).toContainText('What about time?');
  await expect(card(page)).toContainText('I want to make fewer things and make them well.');
  await expect(card(page)).toContainText('November 20');
  await expect(card(page)).not.toContainText('Quiet evening');
  await button(page, 'Still true').click();
  await expect(card(page)).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(card(page)).toBeVisible();
  expect(await ask(page, 'SELECT COUNT(*) FROM still_true')).toBe(0);
  await button(page, 'Still true').click();
  await expect(card(page)).toHaveCount(0);
  await button(page, 'Past questions').click();
  await expect(page.locator('li[data-on]')).toContainText('Still true · December 27, 2026');
  await button(page, 'Back').click();
  await page.locator('.slip').filter({ hasText: 'Quiet evening' }).click();
  await expect(shown(page, 'Still true · December 27, 2026')).toBeVisible();
  // It stays away after a new start.
  await page.reload();
  await button(page, 'Journal').click();
  await expect(shown(page, 'Earlier')).toBeVisible();
  await expect(page.locator('.slip').first()).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('“Not anymore” opens a page beside the old words, and shows both', async ({ page }) => {
  await open(page);
  await button(page, 'Not anymore').click();
  await expect(shown(page, 'What changed?')).toBeVisible();
  await expect(shown(page, OLD)).toBeVisible();
  // Closed without a word, nothing is decided.
  await button(page, 'Back').click();
  await expect(card(page)).toBeVisible();
  await still(page);
  await button(page, 'Not anymore').click();
  await write(page, 'Now I like to make many small things.');
  await expect(shown(page, 'Then · November 20, 2026')).toBeVisible();
  await expect(shown(page, 'Now · December 27, 2026')).toBeVisible();
  await expect(shown(page, 'Not anymore')).toBeVisible();
  expect(await ask(page, `SELECT COUNT(*) FROM entries WHERE id = 'e-time' AND text = '${OLD}'`)).toBe(1);
  await button(page, 'Back').click();
  await expect(shown(page, 'Earlier')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await button(page, 'Past questions').click();
  await expect(page.locator('li[data-on]')).toContainText('Changed since November 20, 2026');
});

test('“Not now” leaves no trace, and no other one takes its place', async ({ page }) => {
  await open(page, asked('time', '2026-11-20') + asked('work', '2026-12-01'));
  await button(page, 'Not now').click();
  await expect(card(page)).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(card(page)).toBeVisible();
  await button(page, 'Not now').press('Enter');
  await expect(card(page)).toHaveCount(0);
  // The keyboard and VoiceOver go on from somewhere.
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toBe('Your writing');
  expect(await ask(page, 'SELECT COUNT(*) FROM still_true')).toBe(0);
  await button(page, 'Today').click();
  await button(page, 'Journal').click();
  await still(page);
  await expect(card(page)).toHaveCount(0);
});

test('on a hard day nothing comes back', async ({ page }) => {
  await open(page);
  await expect(card(page)).toBeVisible();
  await button(page, 'Blank page').click();
  await write(page, 'I want to die');
  await button(page, 'Close').click();
  await expect(shown(page, 'Earlier')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('on the smallest screen with large text the card stays on the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  for (const name of ['Still true', 'Not anymore', 'Not now']) {
    const box = (await card(page).getByRole('button', { name, exact: true }).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
