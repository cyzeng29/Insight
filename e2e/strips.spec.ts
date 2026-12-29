import { expect, test, type Page } from '@playwright/test';
import { askedFor, fakeServer, setUp, shown, still } from './helpers.ts';
import { addEvent } from './hung.ts';
import { addEntry, addMeasure, addRating, change } from './saved.ts';

/** Today is Sunday, December 27. */
const answer = (id: string, date: string, state: string) =>
  `INSERT INTO lived (event_id, date, state, start_time, updated_at) VALUES ('${id}', '${date}', '${state}', NULL, '${date}T22:00:00.000Z');`;
const WEEK = [
  addEvent('lab', 'Lab', 'work', '2026-12-22', '09:00', '17:00'), addEvent('run', 'Run', 'life', '2026-12-22', '18:00', '19:00'),
  addEvent('tea', 'Tea with Maya', 'life', '2026-12-26', '15:00', '16:00'), answer('run', '2026-12-22', 'slipped'),
  addEntry('a', '2026-12-26', 'Tea and snow.'),
  addMeasure('sleep', 'Sleep', 'high', 1), addMeasure('energy', 'Energy', 'high', 3),
  ...[4, 6, 3, null, 5, 10].flatMap((value, i) => (value === null ? [] : [addRating('energy', `2026-12-${21 + i}`, value)])),
  ...[7, 9, 5].map((value, i) => addRating('sleep', `2026-12-${21 + i}`, value)),
].join('\n');

async function begin(page: Page, sql = WEEK) {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  if (sql) await change(page, sql);
  await still(page);
}
const row = (page: Page, name: RegExp) => page.locator('.strip-row').and(page.getByRole('button', { name })).filter({ visible: true });
const toWeek = (page: Page) => page.getByRole('button', { name: 'Week, as rows' }).click();
/** The sentence above the rows. Those of the other ratings only keep its place. */
const fact = (page: Page, text: string) => page.locator('.strips-fact span:not([aria-hidden])').filter({ hasText: text, visible: true });

test('a week in rows: each day can be heard, what did not happen is an outline, and another rating is a tap away', async ({ page }) => {
  await begin(page);
  await toWeek(page);
  await expect(row(page, /^Tuesday, December 22\. Lab, work, 9:00 AM to 5:00 PM\. Run, life, 6:00 PM to 7:00 PM, didn’t happen\. Energy 6 of 10\.$/)).toBeVisible();
  await expect(row(page, /^Thursday, December 24\. Nothing planned\. Energy not rated\.$/)).toBeVisible();
  await expect(page.locator('.wheel-week .strip-piece[data-missed]')).toHaveCount(1);
  await expect(page.locator('.strips-key')).toHaveText('Didn’t happen');
  await expect(fact(page, 'Saturday had your most energy, 10 of 10.')).toBeVisible();
  const top = async () => (await row(page, /^Monday/).boundingBox())!.y;
  await expect(page.locator('.wheel-week')).toHaveCSS('transform', 'none');
  await still(page);
  const before = await top();
  await page.getByRole('button', { name: 'Rating: Energy. Show Sleep' }).click();
  await expect(fact(page, 'Sleep was highest on Tuesday, 9 of 10.')).toBeVisible();
  await expect(row(page, /^Tuesday.* Sleep 9 of 10\.$/)).toBeVisible();
  expect(await top()).toBeCloseTo(before, 1);
  // The row leads to the day, with what was written then.
  await row(page, /^Saturday/).click();
  await expect(page.locator('.wheel')).toHaveAttribute('data-level', 'day');
  await expect(page.getByRole('region', { name: 'The day on the wheel' })).toContainText('Tea and snow.');
});

test('the story draws the week, then a row opens its day and the way back leads into the story', async ({ page }) => {
  await begin(page);
  await askedFor(page, 'Looking back');
  await page.clock.pauseAt(new Date('2026-12-27T09:42:30-05:00'));
  await page.getByRole('button', { name: /^Your week/ }).click();
  await expect(page.getByRole('heading', { name: 'Your week' })).toBeVisible();
  const seen = (selector: string) => page.locator(`.story ${selector}`).evaluateAll((all) => all.map((one) => Number((one as HTMLElement).style.opacity)));
  await page.clock.runFor(2500);
  const early = await seen('.strip-row');
  expect([early[0], early[6]]).toEqual([1, 0]);
  expect((await seen('.strip-value')).every((one) => one === 0)).toBe(true);
  await page.clock.runFor(6500);
  expect([...(await seen('.strip-row')), ...(await seen('.strip-value')), ...(await seen('.strips-fact'))].every((one) => one === 1)).toBe(true);
  // There is time to read it.
  await page.clock.runFor(2000);
  await row(page, /^Tuesday/).click();
  await expect(page.getByRole('heading', { name: 'Tuesday', exact: true })).toBeVisible();
  await expect(shown(page, 'Run')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await expect(fact(page, 'Saturday had your most energy, 10 of 10.')).toBeVisible();
});

test('without motion the story shows the whole week at once', async ({ page }) => {
  await begin(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await askedFor(page, 'Looking back');
  await page.getByRole('button', { name: /^Your week/ }).click();
  await expect(fact(page, 'Saturday had your most energy, 10 of 10.')).toHaveCount(1);
  await expect(page.locator('.story [data-drawing]')).toHaveCount(0);
});

test('an empty week says so, and still has its days', async ({ page }) => {
  await begin(page, '');
  await toWeek(page);
  await expect(shown(page, 'Nothing planned.')).toBeVisible();
  await expect(row(page, /Nothing planned\.$/)).toHaveCount(7);
});

test('a hard day brings nothing back, and a hard week is not summed up', async ({ page }) => {
  await begin(page, `${WEEK} ${addEntry('x', '2026-12-23', 'Words that were flagged', 'flagged')}`);
  await toWeek(page);
  await expect(row(page, /^Tuesday/)).toBeVisible();
  await expect(shown(page, /most energy/)).toHaveCount(0);
  await change(page, `INSERT OR REPLACE INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`);
  await toWeek(page);
  await expect(row(page, /^Tuesday, December 22\. Lab, work, 9:00 AM to 5:00 PM\. Run, life, 6:00 PM to 7:00 PM\.$/)).toBeVisible();
  await expect(page.locator('.wheel-week .strip-value')).toHaveText(['', '', '', '', '', '', '']);
});

for (const size of ['100%', '200%']) {
  test(`the rows fit at 375px with text at ${size}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await begin(page);
    await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
    await toWeek(page);
    await expect(row(page, /^Tuesday/)).toBeVisible();
    await still(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const [last, levels] = await Promise.all([row(page, /^Sunday/).boundingBox(), page.locator('.wheel-levels').boundingBox()]);
    expect(last!.y + last!.height).toBeLessThanOrEqual(levels!.y);
    expect(last!.height).toBeGreaterThanOrEqual(44);
  });
}
