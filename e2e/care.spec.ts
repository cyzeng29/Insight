import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown } from './helpers.ts';
import { addEntry, addMeasure, addRating, change } from './saved.ts';

/** Words that show danger, but that nobody ever checked, as from an old backup. They stay out of every picture. */
const HARD = 'I want to die, river and all';
const settle = (page: Page, sql: string) =>
  test.step('fill the journal', async () => {
    await fakeServer(page);
    await setUp(page, { mind: 'the lighthouse' });
    await expect(page.getByText('Question number 1?')).toBeVisible();
    await change(page, sql);
  });
const CALM = [
  addEntry('a', '2026-12-10', 'Swam in the river, far out.'), addEntry('b', '2026-12-14', 'The river was loud today.'), addEntry('c', '2026-12-19', 'Sat by the river with tea.'),
].join('\n');
const RATED = [addMeasure('sleep', 'Sleep', 'high', 1), addRating('sleep', '2026-12-16', 3), addRating('sleep', '2026-12-19', 6)].join('\n');
const tab = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).filter({ visible: true }).click();

test('danger that was never checked is in no picture, and still in the journal', async ({ page }) => {
  await settle(page, [CALM, RATED, addEntry('hard', '2026-12-16', HARD)].join('\n'));
  await tab(page, 'Journal');
  // Four others, one of them from the welcome.
  await expect(page.locator('.sky-link [data-moon]')).toHaveCount(4);
  await expect(page.locator('.slip', { hasText: 'Sat by' }).locator('.pressed')).toHaveCount(1);
  await expect(page.locator('.slip', { hasText: HARD })).toHaveCount(1);
  await expect(page.locator('.slip', { hasText: HARD }).locator('.pressed')).toHaveCount(0);

  await tab(page, 'Moons');
  await page.getByRole('gridcell').getByRole('button', { name: 'Wednesday, December 16, a dark moon' }).click();
  const slip = page.getByRole('region', { name: 'Wednesday, December 16' });
  await expect(slip.getByText('What you wrote is in your journal.')).toBeVisible();
  await expect(slip.getByText('No page')).toHaveCount(0);
  await back(page);

  await page.getByRole('button', { name: /^Your sky/ }).click();
  await expect(page.getByRole('heading', { name: '4 entries, one thread.' })).toBeVisible();
  await back(page);

  // Its own page is there, without anything added.
  await page.locator('.slip', { hasText: HARD }).click();
  await expect(page.locator('.written').filter({ visible: true })).toHaveText(HARD);
  await page.waitForTimeout(300);
  await expect(page.locator('.word-link, .pressed-day, .echoes').filter({ visible: true })).toHaveCount(0);
  await back(page);

  await page.locator('.slip', { hasText: 'Sat by' }).click();
  await page.locator('.written').getByRole('button', { name: 'river' }).click();
  await expect(page.locator('.word-page .thread-slip')).toHaveCount(3);
  await expect(shown(page, HARD)).toHaveCount(0);
});

test('the day on the wheel says where a page is that it does not show', async ({ page }) => {
  await settle(page, [CALM, addEntry('hard', '2026-12-26', HARD)].join('\n'));
  await page.getByRole('slider', { name: 'Turn the day' }).focus();
  await page.keyboard.press('PageUp');
  const slip = page.getByRole('region', { name: 'The day on the wheel' });
  await expect(async () => {
    if (!(await slip.getByText(/^Yesterday/).count())) await page.keyboard.press('ArrowLeft');
    await expect(slip.getByText(/^Yesterday/)).toBeVisible({ timeout: 50 });
  }).toPass();
  await expect(slip.getByText('What you wrote is in your journal.')).toBeVisible();
  await expect(page.getByText(HARD)).toHaveCount(0);
});

test('with nothing else in the journal, no picture says that nothing was written', async ({ page }) => {
  await settle(page, `DELETE FROM entries; ${addEntry('hard', '2026-12-27', HARD)}`);
  await tab(page, 'Journal');
  await expect(page.locator('.slip')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Your sky/ })).toHaveCount(0);
  await tab(page, 'Moons');
  await expect(page.getByRole('heading', { name: 'The nights of December.' })).toBeVisible();
  await expect(shown(page, 'What you wrote is in your journal.')).toBeVisible();
  await expect(shown(page, 'Tonight is still open.')).toHaveCount(0);
});
