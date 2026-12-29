import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, setUp } from './helpers.ts';
import { addEvent } from './hung.ts';
import { change } from './saved.ts';

const tap = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();

/** Short words that are cut over two lines, and buttons that run out of the page or out of their bar. */
const broken = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const main = [...document.querySelectorAll('main')].find((one) => one.checkVisibility())!;
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!;
      if (!parent.checkVisibility() || parent.closest('svg, textarea, .hidden')) continue;
      for (const { 0: word, index } of node.textContent!.matchAll(/[\p{L}\d]{2,9}/gu)) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        if (new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1) found.push(word);
      }
    }
    for (const button of main.querySelectorAll('button')) {
      if (!button.checkVisibility() || button.closest('[inert], .strip')) continue;
      const box = button.getBoundingClientRect();
      if (box.right > innerWidth || (button.closest('.talk-bar') && button.scrollWidth > button.clientWidth)) found.push(button.textContent || button.ariaLabel || 'button');
    }
    return found;
  });

test('on the smallest screen with text twice as large, words stay whole and buttons stay on the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeServer(page);
  await setUp(page);
  await change(
    page,
    `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at) VALUES ('g', 'resolution', 'Run', NULL, 2, 'week', NULL, NULL, '2026-03-01T12:01:00.000Z');
     INSERT INTO questions (id, for_date, text, state, created_at) VALUES ('q', '2026-12-20', 'What did the river sound like?', 'active', '2026-12-20T12:00:00.000Z');`,
  );
  await page.reload();
  await expect(page.getByRole('region', { name: 'Check-in' })).toBeVisible();
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

  await page.getByRole('region', { name: 'Check-in' }).getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: 'Rate today' })).toBeVisible();
  expect.soft(await broken(page), 'Check-in').toEqual([]);
  await tap(page, /^(Back|Close)$/);

  await tap(page, 'Life');
  await expect(page.getByRole('button', { name: 'Change Run' })).toBeVisible();
  expect.soft(await broken(page), 'Life').toEqual([]);

  await tap(page, 'Journal');
  await tap(page, 'Past questions');
  await expect(page.getByRole('heading', { name: /river/ })).toBeVisible();
  expect.soft(await broken(page), 'Past questions').toEqual([]);
  await tap(page, 'Back');

  await openWriting(page);
  expect.soft(await broken(page), 'New entry').toEqual([]);
});

test('a long name below the ring stays clear of the row under it', async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 800 });
  await fakeServer(page);
  await setUp(page);
  await change(page, addEvent('long', 'Lecture on electrodynamics', 'work', '2026-12-27', '10:00', '14:00'));
  await page.reload();
  const name = page.locator('.dial-name').filter({ hasText: 'electrodynamics' });
  await expect(name).toBeVisible();
  for (const width of [440, 393, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const { y, height } = (await name.boundingBox())!;
    expect(y + height, `${width}px`).toBeLessThanOrEqual((await page.locator('.wheel-levels').boundingBox())!.y);
  }
});
