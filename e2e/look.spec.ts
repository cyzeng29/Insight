import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp } from './helpers.ts';
import { addEntry, change } from './saved.ts';

const tab = (page: Page, name: string) => page.locator('.dock').getByRole('button', { name, exact: true });
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

async function begin(page: Page) {
  await fakeServer(page);
  await setUp(page);
  await change(page, Array.from({ length: 8 }, (_, i) => addEntry(`e${i}`, `2026-12-${10 + i}`, `Entry number ${i}.`)).join('\n'));
}

test('a tab comes back at once as it was left, and at the same place', async ({ page }) => {
  await begin(page);
  await tab(page, 'Journal').click();
  await expect(page.locator('.slip')).toHaveCount(9);
  await page.evaluate(() => window.scrollTo(0, 120));
  await tab(page, 'Today').click();
  await expect.poll(() => scrolled(page)).toBe(0);
  // In the same moment as the tap, before anything can have loaded.
  const there = await tab(page, 'Journal').evaluate((button: HTMLElement) => {
    button.click();
    return new Promise<number>((done) => queueMicrotask(() => done([...document.querySelectorAll('.slip')].filter((one) => one.getClientRects().length).length)));
  });
  expect(there).toBe(9);
  expect(await scrolled(page)).toBe(120);
  // The chosen tab again leads to its top.
  await tab(page, 'Journal').click();
  await expect.poll(() => scrolled(page)).toBe(0);
});

test('a tab that was not in sight shows what changed meanwhile', async ({ page }) => {
  await begin(page);
  await tab(page, 'Journal').click();
  await expect(page.locator('.slip-text').first()).toContainText('My name is Colin');
  await tab(page, 'Today').click();
  await page.getByRole('button', { name: 'Question number 1?' }).click();
  await page.getByLabel('Your entry').fill('Something new.');
  await page.getByRole('button', { name: 'Save' }).click();
  await tab(page, 'Today').click();
  await tab(page, 'Journal').click();
  await expect(page.locator('.slip-text').first()).toHaveText('Something new.');
});

test('the title stays at the top in small, and the way back stays at hand', async ({ page }) => {
  await begin(page);
  const edge = page.locator('.top-edge');
  await expect(edge).toBeHidden();
  await tab(page, 'Journal').click();
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect(edge).toBeVisible();
  await expect(edge).toHaveAttribute('data-title', 'Journal');
  await tab(page, 'Today').click();
  await expect(edge).toBeHidden();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect(edge).toHaveAttribute('data-title', 'Settings');
  const back = page.getByRole('button', { name: 'Back' });
  await expect(back).toBeInViewport();
  await back.click();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
});

test('the focus follows the tab that was pressed, and the dock is out of reach below a page', async ({ page }) => {
  await begin(page);
  for (const name of ['Journal', 'Life', 'Journal', 'Today']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toBeFocused();
  }
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await expect(page.locator('.dock')).toBeHidden();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Plan', exact: true })).toBeFocused();
});

test('a screen glides in, leaves nothing behind, and does not move with reduced motion', async ({ page }) => {
  await begin(page);
  /** What moves right after a tap. */
  const after = (name: string) =>
    tab(page, name).evaluate(async (button: HTMLElement) => {
      button.click();
      await new Promise(requestAnimationFrame);
      return { copies: document.querySelectorAll('.leaving').length, moves: document.getAnimations().some((one) => (one as CSSAnimation).animationName === 'arrive') };
    });
  expect(await after('Week')).toEqual({ copies: 1, moves: true });
  await expect(page.locator('.leaving')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await after('Today')).toEqual({ copies: 0, moves: false });
});

test('names beside the wheel use two lines before they are cut', async ({ page }) => {
  await begin(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('What').fill('Study group');
  await page.getByLabel('From').fill('16:00');
  await page.getByLabel('To (optional)').fill('18:30');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.dial-name', { hasText: 'Study' }).locator('tspan')).toHaveText(['Study', 'group']);
});

test('one screen is gone before the next one can be read', async ({ page }) => {
  await begin(page);
  const times = await tab(page, 'Journal').evaluate(async (button: HTMLElement) => {
    button.click();
    await new Promise(requestAnimationFrame);
    const of = (name: string) => document.getAnimations().find((one) => (one as CSSAnimation).animationName === name)!.effect!.getComputedTiming();
    return { gone: Number(of('leave').endTime), begins: Number(of('arrive').delay), ends: Number(of('arrive').endTime) };
  });
  expect(times.begins).toBeGreaterThanOrEqual(times.gone);
  expect(times.ends).toBeLessThanOrEqual(250);
});

test('the list of the day comes into sight when it is asked for from below', async ({ page }) => {
  await begin(page);
  await page.getByRole('button', { name: 'Show the day as a list' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole('button', { name: 'Show the day as a list' }).click();
  await expect(page.getByText(/^Now 9:41 AM/)).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole('button', { name: 'Show the day as a dial' }).click();
  await expect(page.getByRole('img', { name: /^Now 9:41 AM/ })).toBeInViewport();
});
