import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown } from './helpers.ts';
import { addEvent, addItem, FIGMA } from './hung.ts';
import { addMeasure, addRating, change } from './saved.ts';

const POTTERY = addItem('pot', 'Throw a pottery bowl', 120);

async function openMobile(page: Page, sql: string[]) {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await change(page, sql.join('\n'));
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.getByRole('button', { name: 'The week as a mobile' }).click();
  await expect(page.locator('svg.mobile')).toBeVisible();
}
const disc = (page: Page, name: string | RegExp) => page.locator('svg.mobile').getByRole('button', { name });
const atRest = (page: Page) => expect(page.locator('svg.mobile')).not.toHaveAttribute('data-moving', '', { timeout: 14_000 });
/** How far the big arm is tipped, in degrees. */
const tip = async (page: Page) => Number(/rotate\((.+)\)/.exec((await page.locator('[data-wire="main"]').getAttribute('transform'))!)![1]);

test('a week of work tips the mobile, which comes to rest, and a disc shows what it is made of', async ({ page }) => {
  test.setTimeout(30_000);
  await openMobile(page, [...FIGMA, addEvent('open', 'Coffee', 'life', '2026-12-23', '21:00', null)]);
  await expect(page.getByRole('heading', { name: 'This week is leaning toward work.' })).toBeVisible();
  await expect(shown(page, 'Life is 15% of it. At 30%, your goal, it hangs level. One event has no end time and no weight.')).toBeVisible();
  await atRest(page);
  expect(await tip(page)).toBeLessThan(-14);

  await disc(page, 'Study, work, 14 h, 2 times').click();
  const slip = page.getByRole('region', { name: 'Study' });
  await expect(slip.getByRole('button', { name: 'Monday 1:00 PM to 8:00 PM' })).toBeVisible();
  await slip.getByRole('button', { name: /^Wednesday/ }).click();
  await expect(page.getByLabel('What')).toHaveValue('Study');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(slip).toBeVisible();
  await slip.getByRole('button', { name: 'Close' }).click();
  await expect(slip).toHaveCount(0);
});

test('an idea hangs as an outline. Hung up, it weighs, and it can be taken back', async ({ page }) => {
  test.setTimeout(40_000);
  await openMobile(page, [...FIGMA, POTTERY]);
  await expect(shown(page, 'Two hours takes life from 15% to 19% of your week. It fits on Sunday at 10:00 AM.')).toBeVisible();
  await atRest(page);
  const before = await tip(page);
  await page.getByRole('button', { name: 'Hang it' }).click();
  await expect(disc(page, 'Throw a pottery bowl, life, 2 h')).toBeVisible();
  await expect(shown(page, 'Life is 19% of it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hang it' })).toHaveCount(0);
  await expect.poll(() => tip(page), { timeout: 8000 }).toBeGreaterThan(before + 2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(shown(page, 'Life is 15% of it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hang it' })).toBeVisible();
  await atRest(page);
  expect(await tip(page)).toBeCloseTo(before, 0);
});

test('a disc that is pulled comes along, moves the arm, and is not opened', async ({ page }) => {
  test.setTimeout(40_000);
  await openMobile(page, FIGMA);
  await atRest(page);
  const before = await tip(page);
  const box = (await disc(page, /^Journal/).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + 20];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 10, y + 70, { steps: 8 });
  await expect.poll(async () => (await disc(page, /^Journal/).boundingBox())!.y).toBeGreaterThan(box.y + 15);
  await expect.poll(() => tip(page)).toBeGreaterThan(before + 3);
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Journal' })).toHaveCount(0);
  await atRest(page);
  expect(await tip(page)).toBeCloseTo(before, 0);

  // The arrow keys do the same as a finger.
  await disc(page, /^Journal/).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('svg.mobile')).toHaveAttribute('data-moving', '');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Journal' })).toBeVisible();
});

test('other weeks, an empty one, and how the week felt', async ({ page }) => {
  await openMobile(page, [...FIGMA, addMeasure('balance', 'Work-life balance', 'high', 4), addRating('balance', '2026-12-22', 3)]);
  await expect(page.getByRole('region', { name: 'Work-life balance, as you rated it' }).getByRole('listitem', { name: 'Tuesday, 3 of 10' })).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: 'Nothing was hung on this week.' })).toBeVisible();
  await expect(shown(page, 'Work-life balance, as you rated it')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next week' }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Next week' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: 'Nothing hangs here yet.' })).toBeVisible();
});

test('on a day with the support card, nothing is offered', async ({ page }) => {
  await openMobile(page, [...FIGMA, POTTERY, `INSERT INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`]);
  await expect(disc(page, /^Study/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hang it' })).toHaveCount(0);
});

test('without motion it hangs where it will rest', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openMobile(page, FIGMA);
  await expect(page.locator('svg.mobile')).not.toHaveAttribute('data-moving', '');
  expect(await tip(page)).toBeLessThan(-14);
});
