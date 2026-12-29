import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown, still, stored, write } from './helpers.ts';

/** In the quiet line of Today: by day nobody is asked how the day was. */
const way = (page: Page) => page.getByRole('button', { name: /^(Rate today|Your ratings)$/ });
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
async function openCheckIn(page: Page) {
  await way(page).click();
  await still(page);
}

/** Where a number is on the line of a corner, on the screen. */
async function cornerPoint(page: Page, i: number, value: number, count = 6) {
  const dial = page.getByRole('group', { name: /from 0 to 10/ });
  await dial.scrollIntoViewIfNeeded();
  const box = (await dial.boundingBox())!;
  const reach = ((16 + value * 10.4) * box.width) / 353;
  const turn = (i * 2 * Math.PI) / count;
  return [box.x + box.width / 2 + reach * Math.sin(turn), box.y + box.height / 2 - reach * Math.cos(turn)] as const;
}

test('taps rate the day, and Today leads back to it after a restart', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(way(page)).toHaveText('Rate today');
  await openCheckIn(page);
  for (const [i, value] of [7, 3, 8, 10, 0, 5].entries()) await page.touchscreen.tap(...(await cornerPoint(page, i, value)));
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '7 of 10');
  await expect(slider(page, 'Work-life balance')).toHaveAttribute('aria-valuetext', '10 of 10');
  await expect(slider(page, 'People')).toHaveAttribute('aria-valuetext', '0 of 10');
  await stored(page);
  await page.reload();
  await expect(way(page)).toHaveText('Your ratings');
  await way(page).click();
  for (const [name, value] of Object.entries({ Sleep: 7, Stress: 3, Energy: 8, 'Work-life balance': 10, People: 0, Focus: 5 })) {
    await expect(slider(page, name)).toHaveAttribute('aria-valuetext', `${value} of 10`);
  }
});

test('a corner can be dragged and cleared, and the buttons change it by one', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await page.mouse.move(...(await cornerPoint(page, 1, 5)));
  await page.mouse.down();
  await page.mouse.move(...(await cornerPoint(page, 1, 6)), { steps: 4 });
  await page.mouse.move(...(await cornerPoint(page, 1, 8.3)), { steps: 4 });
  await page.mouse.up();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '8 of 10');
  await expect(shown(page, 'Stretched thin')).toBeVisible();
  await page.getByRole('button', { name: 'Clear Stress' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', 'Not rated');

  // The first step is the middle.
  await page.getByRole('button', { name: 'Stress: one less' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '5 of 10');
  await page.getByRole('button', { name: 'Stress: one less' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '4 of 10');
});

test('a finger that starts on the dial still scrolls the page, and rates nothing', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 500 });
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  // Between two corners, below the middle.
  const [x, y] = await cornerPoint(page, 5, 7, 12);
  const before = await page.evaluate(() => scrollY);
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  for (let n = 1; n <= 10; n++) await send('touchMove', [{ x, y: y - n * 12 }]);
  await send('touchEnd', []);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 50);
  for (const name of ['Sleep', 'Stress', 'Energy']) await expect(slider(page, name)).toHaveAttribute('aria-valuetext', 'Not rated');

  // The corner holds on to the finger, also straight up.
  const [knobX, knobY] = await cornerPoint(page, 0, 5);
  const still = await page.evaluate(() => scrollY);
  await send('touchStart', [{ x: knobX, y: knobY }]);
  for (let n = 1; n <= 10; n++) await send('touchMove', [{ x: knobX, y: knobY - n * 5 }]);
  await send('touchEnd', []);
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', /^(9|10) of 10$/);
  expect(await page.evaluate(() => scrollY)).toBe(still);
});

test('a day that is not rated has no shape, and two numbers begin one', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  const outline = () => page.locator('.dial .shape-edge').getAttribute('d');
  await expect(slider(page, 'Sleep')).toBeAttached();
  expect(await outline()).toBeFalsy();
  await slider(page, 'Sleep').press('7');
  await still(page);
  expect(await outline()).toBeFalsy();
  // The middle, where it waited: nothing has to move for it.
  await slider(page, 'Stress').press('5');
  await expect.poll(outline).toMatch(/^M .+ L .+ L .+ Z$/);
});

test('works with the keyboard', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await slider(page, 'Energy').focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider(page, 'Energy')).toHaveAttribute('aria-valuetext', '5 of 10');
  await page.keyboard.press('ArrowRight');
  await expect(slider(page, 'Energy')).toHaveAttribute('aria-valuetext', '6 of 10');
  await page.keyboard.press('Home');
  await expect(slider(page, 'Energy')).toHaveAttribute('aria-valuetext', '0 of 10');
  await page.keyboard.press('9');
  await expect(slider(page, 'Energy')).toHaveAttribute('aria-valuetext', '9 of 10');
});

test('another day keeps its own numbers', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await slider(page, 'Sleep').press('4');
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByRole('heading', { name: 'Rate yesterday' })).toBeVisible();
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', 'Not rated');
  await slider(page, 'Sleep').press('9');
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '4 of 10');
  await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled();
});

test('things to rate can be added, renamed, hidden, brought back and removed', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await page.getByRole('button', { name: 'Choose what you rate' }).click();
  await expect(page.getByText('Six is the most')).toBeVisible();
  await page.getByRole('button', { name: /^Focus/ }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove for good' }).click();
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('Name').fill('Pottery');
  await page.getByLabel('What 0 means').fill('None');
  await page.getByLabel('What 10 means').fill('Lots');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('None to lots')).toBeVisible();
  await expect(page.getByText('Six is the most')).toBeVisible();

  await page.getByRole('button', { name: /^Stress/ }).click();
  await page.getByLabel('Name').fill('Pressure');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: /^Pressure/ }).click();
  await page.getByRole('button', { name: 'Stop asking' }).click();
  await page.getByRole('button', { name: 'Bring back Pressure' }).click();
  await expect(page.getByRole('heading', { name: 'Not asked anymore' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Pottery/ }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove for good' }).click();
  await expect(page.getByRole('button', { name: /^Pottery/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(slider(page, 'Pressure')).toBeVisible();
  await expect(slider(page, 'Pottery')).toHaveCount(0);
});

test('patterns show a chosen day with its numbers and its page', async ({ page }) => {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await openCheckIn(page);
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.getByText('Rate a few days to see them here.')).toBeVisible();
  await page.getByRole('button', { name: 'Rate today' }).click();
  await slider(page, 'Sleep').press('7');
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.getByRole('img', { name: /^Sleep: 7 on Sunday, December 27/ })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Stress: no ratings in this time.' })).toBeVisible();

  const plot = (await page.locator('.strand-plot').first().boundingBox())!;
  await page.touchscreen.tap(plot.x + plot.width - 4, plot.y + 20);
  const slip = page.getByRole('region', { name: 'Sunday, December 27' });
  await expect(slip.getByRole('button', { name: /lighthouse/ })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Day' })).toHaveAttribute('aria-valuetext', 'Sunday, December 27. Sleep 7');
  await slip.getByRole('button', { name: 'Day before' }).click();
  await expect(page.getByRole('region', { name: 'Saturday, December 26' }).getByRole('button', { name: 'Rate this day' })).toBeVisible();
  await page.getByRole('button', { name: 'Day after' }).click();
  await slip.getByRole('button', { name: /lighthouse/ }).click();
  await expect(page.getByRole('heading', { name: 'Entry' })).toBeAttached();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Close this day' }).click();

  await page.getByRole('button', { name: 'Show numbers' }).click();
  await expect(page.getByRole('row', { name: 'Dec 27 7 not rated not rated not rated not rated not rated' })).toBeVisible();
});

test('rating makes room for the support card, and a heavy page stays out of patterns', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await slider(page, 'Sleep').press('2');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Blank page' }).click();
  await write(page, 'I want to die');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Support' })).toBeVisible();
  await expect(way(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Patterns' }).click();
  await page.getByRole('slider', { name: 'Day' }).press('ArrowLeft');
  await page.getByRole('button', { name: 'Day after' }).click();
  await expect(page.getByRole('region', { name: 'Sunday, December 27' })).toBeVisible();
  await expect(shown(page, 'I want to die')).toHaveCount(0);
});

test('the pages fit at 375px, also with text twice as large', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await fakeServer(page);
  await setUp(page);
  const fits = async (name: string) => {
    for (const size of ['200%', '100%']) {
      await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} at ${size}`).toBeLessThanOrEqual(375);
    }
  };
  await openCheckIn(page);
  for (const name of ['Sleep', 'Stress', 'Energy', 'Work-life balance', 'People']) await slider(page, name).press('8');
  await fits('Check-in');
  await page.getByRole('button', { name: 'Choose what you rate' }).click();
  await fits('What you rate');
  await page.getByRole('button', { name: /^Stress/ }).click();
  await fits('One thing to rate');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'See patterns' }).click();
  await page.getByRole('slider', { name: 'Day' }).press('ArrowLeft');
  await fits('Patterns');
  await page.getByRole('button', { name: 'Close this day' }).click();
  await page.getByRole('button', { name: 'Show numbers' }).click();
  await fits('The table');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await fits('Today');
});

test('at midnight an open check-in stays with its day, and says so', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await slider(page, 'Stress').press('6');
  await expect(page.getByText('This is for Sunday.')).toHaveCount(0);
  await page.clock.fastForward('15:00:00');
  await expect(shown(page, 'This is for Sunday.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rate yesterday' })).toBeVisible();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '6 of 10');
  await slider(page, 'Stress').press('4');
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', 'Not rated');
  await expect(page.getByText('This is for Sunday.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '4 of 10');
});

test('sleep says which night, and a long name stays inside the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await expect(shown(page, 'last night').first()).toBeVisible();
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(shown(page, 'the night before').first()).toBeVisible();
  const long = 'W'.repeat(22);
  await page.getByRole('button', { name: 'Choose what you rate' }).click();
  await page.getByRole('button', { name: /^Focus/ }).click();
  await page.getByLabel('Name').fill(long);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await slider(page, long).press('9');
  const name = (await page.locator('.corner').last().boundingBox())!;
  expect(name.x).toBeGreaterThanOrEqual(0);
  for (const button of ['Clear', `${long}: one less`]) {
    const box = (await page.getByRole('button', { name: new RegExp(`^${button}`) }).boundingBox())!;
    // Browsers count in parts of a pixel.
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
  }
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await fits();
  await page.getByRole('button', { name: 'See patterns' }).click();
  await expect(page.getByRole('heading', { name: 'Last 7 days' })).toBeVisible();
  await fits();
  await page.getByRole('button', { name: 'Show numbers' }).click();
  await fits();
});

test('two things to rate are bars', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await page.getByRole('button', { name: 'Choose what you rate' }).click();
  for (const name of ['Energy', 'Work-life balance', 'People', 'Focus']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await page.getByRole('button', { name: 'Stop asking' }).click();
    await expect(page.getByRole('button', { name: `Bring back ${name}` })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  const box = (await page.locator('.bar-track').nth(1).boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height / 2);
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '8 of 10');
  await slider(page, 'Sleep').press('3');
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '3 of 10');
});

test('leaves grow for what is better than usual, and none on a hard day', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  const today = page.getByRole('button', { name: 'Next day' });
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Previous day' }).click();
    for (const name of ['Sleep', 'Stress', 'Energy']) await slider(page, name).press('5');
    await expect(slider(page, 'Energy')).toHaveAttribute('aria-valuetext', '5 of 10');
  }
  for (let i = 0; i < 5; i++) await today.click();
  await expect(today).toBeDisabled();
  await expect(shown(page, 'Your usual')).toBeVisible();
  await slider(page, 'Sleep').press('9');
  await slider(page, 'Stress').press('2');
  await slider(page, 'Energy').press('2');
  await expect(shown(page, 'Better than usual: sleep and stress.')).toBeVisible();
  await expect(page.locator('.dial .shape-leaf[data-on]')).toHaveCount(4);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(way(page)).toHaveText('Your ratings');

  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Patterns' }).click();
  await page.getByRole('slider', { name: 'Day' }).press('ArrowLeft');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Blank page' }).click();
  await write(page, 'I want to die');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Patterns' }).click();
  await page.getByRole('slider', { name: 'Day' }).press('ArrowLeft');
  await page.getByRole('button', { name: 'Change the numbers' }).click();
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '5 of 10');
  await expect(shown(page, 'Your usual')).toHaveCount(0);
  await expect(page.locator('.shape-leaf[data-on]').filter({ visible: true })).toHaveCount(0);
});
