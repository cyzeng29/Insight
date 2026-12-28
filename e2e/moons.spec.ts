import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown } from './helpers.ts';
import { addEntry, addMeasure, addRating, change } from './saved.ts';

const LONG = 'Walked home the long way and the whole street smelled like wood smoke. '.repeat(4).trim();

async function openMoons(page: Page) {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await change(page, [
    addEntry('one', '2026-12-08', LONG), addEntry('two', '2026-12-10', LONG), addEntry('small', '2026-12-15', 'A few words only.'),
    addEntry('hard', '2026-12-16', 'Words that were flagged', 'flagged'), addEntry('old', '2026-11-12', 'An evening in November.'),
    addMeasure('sleep', 'Sleep', 'high', 1), addRating('sleep', '2026-12-15', 7), addRating('sleep', '2026-12-16', 3),
  ].join('\n'));
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Moons', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'Nights of December 2026' })).toBeVisible();
}
const night = (page: Page, name: string | RegExp) => page.getByRole('gridcell').getByRole('button', { name });

test('each night is a moon, and a tap shows its page, which opens', async ({ page }) => {
  await openMoons(page);
  await expect(page.getByRole('heading', { name: 'Some nights you filled the page.' })).toBeVisible();
  // The last night with a page is there from the start: the first one, from the welcome.
  await expect(shown(page, 'the lighthouse')).toBeVisible();
  await night(page, 'Tuesday, December 8, a full moon, 52 words').click();
  const slip = page.getByRole('region', { name: 'Tuesday, December 8' });
  await expect(slip.getByText('Tue · Dec 8, a full moon')).toBeVisible();
  await expect(slip.getByText('52 words, written at 12:00 PM')).toBeVisible();
  await slip.getByRole('button', { name: /^Walked home/ }).click();
  await expect(shown(page, 'Tuesday, December 8, 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(slip).toBeVisible();

  await expect(page.getByRole('gridcell', { name: 'December 28, still to come' })).toBeVisible();
  await expect(night(page, 'Wednesday, December 2, a dark moon')).toBeVisible();
});

test('what was flagged for care is a dark moon like any other', async ({ page }) => {
  await openMoons(page);
  await night(page, 'Wednesday, December 16, a dark moon').click();
  const slip = page.getByRole('region', { name: 'Wednesday, December 16' });
  await expect(slip.getByText('Sleep 3')).toBeVisible();
  await expect(shown(page, 'Words that were flagged')).toHaveCount(0);
});

test('a rating is a ring around the moon', async ({ page }) => {
  await openMoons(page);
  await page.getByRole('button', { name: 'Sleep', exact: true }).click();
  await expect(shown(page, 'The ring shows Sleep. A closed one is a 10: slept deeply.')).toBeVisible();
  await expect(night(page, 'Tuesday, December 15, a crescent moon, 4 words, Sleep 7 of 10')).toBeVisible();
  // December 15 is the first day of the third week.
  await expect(page.locator('.moon').nth(15).locator('circle').last()).toHaveAttribute('stroke-dasharray', '0.7000 1');
  await expect(page.locator('.moon').nth(17).locator('circle').last()).toHaveCSS('opacity', '0');
});

test('other months come with the arrows, a swipe and the keyboard', async ({ page }) => {
  await openMoons(page);
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('grid', { name: 'Nights of November 2026' })).toBeVisible();
  await expect(shown(page, 'An evening in November.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Write tonight’s page' })).toHaveCount(0);

  const box = (await page.getByRole('grid').boundingBox())!;
  const swipe = async (by: number) => {
    const [x, y] = [box.x + box.width / 2 - by / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by, y + 4, { steps: 5 });
    await page.mouse.up();
  };
  await swipe(-160);
  await expect(page.getByRole('grid', { name: 'Nights of December 2026' })).toBeVisible();
  // There is no January yet.
  await swipe(-160);
  await expect(page.getByRole('grid', { name: 'Nights of December 2026' })).toBeVisible();

  await night(page, /December 15/).click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Monday, December 7' })).toBeVisible();
  await page.keyboard.press('PageUp');
  await expect(page.getByRole('grid', { name: 'Nights of November 2026' })).toBeVisible();
});

test('tonight’s page lights tonight’s moon', async ({ page }) => {
  await openMoons(page);
  await change(page, "DELETE FROM entries WHERE date = '2026-12-27'");
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Moons', exact: true }).click();
  await night(page, 'Sunday, December 27, tonight, a dark moon').click();
  await expect(shown(page, 'Tonight is still open.')).toBeVisible();
  await page.getByRole('button', { name: 'Write tonight’s page' }).click();
  await page.getByLabel('Your entry').fill('Snow on the roof, and tea.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(night(page, 'Sunday, December 27, tonight, a crescent moon, 6 words')).toBeVisible();
  await expect(shown(page, 'Snow on the roof, and tea.')).toBeVisible();
});

test('when the page of the first month is deleted, there is still a way back', async ({ page }) => {
  await openMoons(page);
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.getByRole('button', { name: /^An evening in November/ }).click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No moons in November.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('grid', { name: 'Nights of December 2026' })).toBeVisible();
});
