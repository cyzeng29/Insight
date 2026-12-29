import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp } from './helpers.ts';

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const day = (page: Page) => page.getByRole('slider', { name: 'Day' });

/** Rates this many days up to today, and ends on Patterns. */
async function rateDays(page: Page, count: number) {
  await page.getByRole('region', { name: 'Check-in' }).getByRole('button').click();
  for (let i = 0; i < count; i++) {
    if (i > 0) await page.getByRole('button', { name: 'Previous day' }).click();
    await slider(page, 'Stress').press(String(i % 10));
    await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', `${i % 10} of 10`);
  }
  await page.getByRole('button', { name: 'See patterns' }).click();
}

test.beforeEach(async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
});

test('an average needs seven rated days', async ({ page }) => {
  await rateDays(page, 6);
  await expect(page.getByRole('img', { name: /^Stress: .* 6 days rated/ })).toBeVisible();
  await expect(page.getByText(/^average/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Previous day' }).click();
  await slider(page, 'Stress').press('6');
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.getByText('average 3.0')).toBeVisible();
});

test('the large numbers are all from one day, and it is named', async ({ page }) => {
  await rateDays(page, 2);
  await page.getByRole('button', { name: 'Back' }).click();
  // Newer than the rest, and only one of them.
  for (let i = 0; i < 2 && (await page.getByRole('button', { name: 'Next day' }).isEnabled()); i++) await page.getByRole('button', { name: 'Next day' }).click();
  await slider(page, 'Sleep').press('9');
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.locator('.strand-when')).toHaveText('Today');
  await expect(page.locator('.strand-number').first()).toHaveText('9');
  await page.getByRole('slider', { name: 'Day' }).press('ArrowLeft');
  await expect(page.locator('.strand-when')).toHaveText('Sat, Dec 26');
});

test('a second finger does not move the day, and the page of the day covers no line', async ({ page }) => {
  await rateDays(page, 2);
  const plot = (await page.locator('.strand-plot').nth(1).boundingBox())!;
  const at = (id: number, part: number) => ({ id, x: plot.x + plot.width * part, y: plot.y + 20 });
  const chrome = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: ReturnType<typeof at>[]) => chrome.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [at(0, 0.6)]);
  for (const part of [0.7, 0.8, 0.9, 0.98]) await send('touchMove', [at(0, part)]);
  await expect(day(page)).toHaveAttribute('aria-valuetext', /^Sunday, December 27/);
  await send('touchStart', [at(0, 0.98), at(1, 0.2)]);
  await send('touchEnd', [at(1, 0.2)]);
  await send('touchEnd', [at(0, 0.98)]);
  await expect(day(page)).toHaveAttribute('aria-valuetext', /^Sunday, December 27/);

  const axis = (await page.locator('.strand-axis').boundingBox())!;
  const slip = (await page.getByRole('region', { name: 'Sunday, December 27' }).boundingBox())!;
  expect(slip.y).toBeGreaterThanOrEqual(axis.y + axis.height);
});

test('with everything put away, the history can be brought back', async ({ page }) => {
  await rateDays(page, 1);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Choose what you rate' }).click();
  for (const name of ['Sleep', 'Stress', 'Energy', 'Work-life balance', 'People', 'Focus']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await page.getByRole('button', { name: 'Stop asking' }).click();
    await expect(page.getByRole('button', { name: `Bring back ${name}` })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.getByText('You stopped rating Stress.')).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(page.getByRole('img', { name: /^Stress: 0 on Sunday/ })).toBeVisible();
});

test('week by week: every day has its number, another rating can be shown, and a tap opens the day', async ({ page }) => {
  await rateDays(page, 6);
  // All of it is one week, which stands below already.
  await expect(page.getByRole('heading', { name: 'Last 7 days' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Week by week' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Previous day' }).click();
  await slider(page, 'Stress').press('8');
  await slider(page, 'Sleep').press('4');
  await page.getByRole('button', { name: 'See patterns' }).click();

  const season = page.getByRole('region', { name: 'Week by week' });
  await expect(season.getByRole('row')).toHaveCount(3);
  await expect(season.getByRole('rowheader', { name: 'Week of December 21' })).toBeVisible();
  await season.getByRole('radio', { name: 'Stress' }).check();
  await expect(season.getByRole('gridcell').getByRole('button', { name: 'Sunday, December 20. Stress 8 of 10' })).toHaveText('8');
  await expect(season.getByRole('button', { name: 'Monday, December 21. Stress not rated' })).toHaveText('');
  // The average of six days, and none for a week with a single one.
  await expect(season.getByRole('row').nth(2)).toContainText('2.5');
  await expect(season.getByRole('row').nth(1)).toHaveText(/148$/);

  // One stop for the keyboard, and the arrows go on from there, but not past today.
  await season.getByRole('radio', { name: 'Stress' }).focus();
  await page.keyboard.press('Tab');
  await expect(season.getByRole('button', { name: 'Sunday, December 27. Stress 0 of 10' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect(season.getByRole('button', { name: /December 20/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sunday', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ratings: Sleep 4, Stress 8' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(season.getByRole('radio', { name: 'Stress' })).toBeChecked();
});
