import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown } from './helpers.ts';
import { addEvent, addItem } from './hung.ts';
import { addEntry, change } from './saved.ts';

const DAY = '2026-12-24';
const PLANS = [
  addEvent('a', 'Standup', 'work', DAY, '09:00', '09:30'), addEvent('b', 'Slides', 'work', DAY, '14:00', '17:00'),
  addItem('run', 'Run', 60), addEvent('c', 'Run', 'life', DAY, '18:30', '19:30', 'run'),
];
async function openRing(page: Page, more: string[] = []) {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await change(page, [...PLANS, ...more].join('\n'));
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('button', { name: 'How it went' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Thursday, December 24/ }).click();
  await page.getByRole('button', { name: 'How it went' }).click();
}
const became = (page: Page, title: string, state: string) => page.getByRole('group', { name: `What became of ${title}` }).getByRole('button', { name: state });

test('one tap says what became of each plan, and what slipped can find another day', async ({ page }) => {
  await openRing(page);
  await expect(page.getByRole('heading', { name: 'How it went' })).toBeVisible();
  await became(page, 'Standup', 'Happened').click();
  await became(page, 'Slides', 'Moved').click();
  await page.getByRole('button', { name: 'Slides, 15 minutes later' }).click();
  await expect(shown(page, '3:15 PM')).toBeVisible();
  await became(page, 'Run', 'Didn’t happen').click();
  await expect(shown(page, '1 happened, 1 moved, 1 didn’t happen')).toBeVisible();

  await page.getByRole('button', { name: 'Plan Run again on Monday, 5:30 PM' }).click();
  await expect(shown(page, 'Planned for Monday')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Plan Run again/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Plan Run again/ })).toBeVisible();
  await page.getByRole('button', { name: 'Write about it' }).click();
  await expect(shown(page, 'About what took the place of “Run”')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();

  // A second tap takes an answer back, and all of it is still there later.
  await became(page, 'Standup', 'Happened').click();
  await expect(shown(page, '1 moved, 1 didn’t happen, 1 open')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'How it went' }).click();
  await expect(became(page, 'Slides', 'Moved')).toHaveAttribute('aria-pressed', 'true');
  await expect(became(page, 'Standup', 'Happened')).toHaveAttribute('aria-pressed', 'false');
});

test('on a hard day it asks nothing more, and what was flagged leaves no mark', async ({ page }) => {
  await openRing(page, [addEntry('bad', DAY, 'Words that were flagged', 'flagged'), `INSERT INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`]);
  await became(page, 'Run', 'Didn’t happen').click();
  await page.getByRole('button', { name: 'The rest happened' }).click();
  await expect(shown(page, '2 happened, 1 didn’t happen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write about it' })).toHaveCount(0);
});

for (const width of [375, 440]) {
  test(`fits at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openRing(page);
    await became(page, 'Slides', 'Moved').click();
    for (const size of ['100%', '200%']) {
      await page.evaluate((to) => (document.documentElement.style.fontSize = to), size);
      await expect(shown(page, '3:00 PM')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
