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
  for (const name of ['Sleep', 'Stress', 'Energy', 'Work-life balance', 'People']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await page.getByRole('button', { name: 'Stop asking' }).click();
    await expect(page.getByRole('button', { name: `Bring back ${name}` })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.getByRole('heading', { name: 'Your days are still here.' })).toBeVisible();
  await expect(page.getByText('You stopped rating Stress.')).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(page.getByRole('img', { name: /^Stress: 0 on Sunday/ })).toBeVisible();
});

test('in the landscape a name lifts its ridge, and a turn can begin on a name', async ({ page }) => {
  await rateDays(page, 4);
  await page.getByRole('radio', { name: 'Landscape' }).check();
  const name = page.getByRole('group', { name: 'Lift one out' }).getByRole('button', { name: 'Stress' });
  const view = (which: string) => page.getByRole('button', { name: which, exact: true });
  await name.click();
  await expect(name).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/^Each dot is one day/)).toBeVisible();
  await expect(view('Side')).toHaveAttribute('aria-pressed', 'true');

  const box = (await name.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 20, { steps: 6 });
  await page.mouse.up();
  await expect(view('Side')).toHaveAttribute('aria-pressed', 'false');
  await expect(name).toHaveAttribute('aria-pressed', 'true');

  await view('Side').click();
  await name.click();
  await expect(name).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('slider', { name: 'Day' }).press('End');
  await expect(page.getByRole('region', { name: 'Day' })).toContainText('Stress 0');
});
