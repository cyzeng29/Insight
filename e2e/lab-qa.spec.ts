import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown } from './helpers.ts';

/** True defects in round 1 of the lab, found by QA. Each test fails until its defect is fixed. */

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const openCheckIn = (page: Page) => page.getByRole('region', { name: 'Check-in' }).getByRole('button').click();
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).click();

interface Point {
  id: number;
  x: number;
  y: number;
}
/** Real touches. A `touchEnd` lists the fingers that are lifted. */
async function touch(page: Page) {
  const chrome = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Point[]) => chrome.send('Input.dispatchTouchEvent', { type, touchPoints });
}

async function importEntries(page: Page, entries: { id: string; text: string; date: string }[]) {
  const file = {
    app: 'insight', format: 1,
    // As from a version before the safety check was kept: there is no ai_check.
    tables: {
      questions: [], question_sources: [], settings: [],
      entries: entries.map(({ id, text, date }) => ({
        id, text, date, created_at: `${date}T15:00:00.000Z`, updated_at: `${date}T15:00:00.000Z`, question_id: null, tags: '[]',
      })),
    },
  };
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Import a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByText(/entr(y|ies) added$/)).toBeVisible();
  await back(page);
}
async function openSky(page: Page) {
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: /^Your sky/ }).click();
  await expect(page.getByRole('img', { name: /as small moons/ })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
});

test('a second finger on the dial does not change the petal that is being pulled', async ({ page }) => {
  await openCheckIn(page);
  const box = (await page.getByRole('group', { name: /from 0 to 10/ }).boundingBox())!;
  const at = (value: number) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 - ((46 + value * 9.6) * box.width) / 353 });
  const send = await touch(page);
  await send('touchStart', [{ id: 0, ...at(0) }]);
  for (let value = 1; value <= 8; value++) await send('touchMove', [{ id: 0, ...at(value) }]);
  await expect(page.locator('.petals-center')).toHaveText('8');
  const palm = { id: 1, x: box.x + box.width * 0.75, y: box.y + box.height * 0.8 };
  await send('touchStart', [{ id: 0, ...at(8) }, palm]);
  await send('touchEnd', [palm]);
  await send('touchEnd', [{ id: 0, ...at(8) }]);
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '8 of 10');
});

test('a second finger on the ruler does not change the number', async ({ page }) => {
  await openCheckIn(page);
  const box = (await page.locator('.ruler').boundingBox())!;
  const at = (id: number, value: number) => ({ id, x: box.x + ((value + 0.5) / 11) * box.width, y: box.y + 20 });
  const send = await touch(page);
  await send('touchStart', [at(0, 9)]);
  await send('touchStart', [at(0, 9), at(1, 1)]);
  await send('touchEnd', [at(1, 1)]);
  await send('touchEnd', [at(0, 9)]);
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '9 of 10');
});

test('the check-in shows a number that was changed from Patterns', async ({ page }) => {
  await openCheckIn(page);
  await slider(page, 'Sleep').press('3');
  await page.getByRole('button', { name: 'See patterns' }).click();
  await page.getByRole('slider', { name: 'Day' }).press('ArrowLeft');
  await page.getByRole('button', { name: 'Day after' }).click();
  await page.getByRole('button', { name: 'Change the numbers' }).click();
  await slider(page, 'Sleep').press('8');
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '8 of 10');
  await back(page);
  await back(page);
  await expect(page.getByRole('heading', { name: 'How is today so far?' })).toBeVisible();
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '8 of 10');
});

test('looking at the night and then at the evening stays on the same day', async ({ page }) => {
  const wheel = page.getByRole('slider', { name: 'Turn the day' });
  const show = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await show('Hours');
  await show('Evening');
  await expect(wheel).toHaveAttribute('aria-valuetext', /^Today, 7:30 PM/);
  await show('Night');
  await expect(wheel).toHaveAttribute('aria-valuetext', /12:00 AM/);
  await show('Evening');
  await expect(wheel).toHaveAttribute('aria-valuetext', /7:30 PM/);
  await expect(wheel).toHaveAttribute('aria-valuetext', /^Today/);
});

test('with text twice as large, "Back to now" does not cover the words in the dial', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await page.getByRole('slider', { name: 'Turn the day' }).press('ArrowRight');
  const button = (await page.getByRole('button', { name: 'Back to now' }).locator('span').boundingBox())!;
  const words = (await page.locator('.wheel-center .dial-next').boundingBox())!;
  expect(words.y + words.height).toBeLessThanOrEqual(button.y + 1);
});

test('after an entry was deleted, the sky does not show the slip of another one', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await importEntries(page, [
    { id: 'a', text: 'Alpha, a walk', date: '2026-12-07' },
    { id: 'b', text: 'Bravo, a swim', date: '2026-12-17' },
    { id: 'c', text: 'Charlie, a climb', date: '2026-12-24' },
  ]);
  await openSky(page);
  const slip = page.getByRole('region', { name: 'Entry' });
  const box = (await page.locator('.sky-stage').boundingBox())!;
  search: for (let y = 15; y < box.height; y += 24) {
    for (let x = 20; x < box.width; x += 30) {
      await page.touchscreen.tap(box.x + x, box.y + y);
      if (await slip.getByText('Bravo').count()) break search;
    }
  }
  await slip.getByRole('button', { name: /Bravo/ }).click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: '3 entries, one thread.' })).toBeVisible();
  await expect(slip).toHaveCount(0);
});

test('an imported entry that shows danger is in no picture, also when it was never checked', async ({ page }) => {
  await importEntries(page, [{ id: 'a', text: 'I want to die', date: '2026-12-20' }]);
  await openSky(page);
  await page.getByRole('button', { name: 'List' }).click();
  await expect(shown(page, /lighthouse|majors/)).toBeVisible();
  await expect(shown(page, 'I want to die')).toHaveCount(0);
});
