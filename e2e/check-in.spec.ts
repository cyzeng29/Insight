import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown, stored, write } from './helpers.ts';

const card = (page: Page) => page.getByRole('region', { name: 'Check-in' });
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const openCheckIn = (page: Page) => card(page).getByRole('button').click();

/** Where a number is on a petal, on the screen. */
async function petalPoint(page: Page, i: number, value: number, count = 5) {
  const dial = page.getByRole('group', { name: /from 0 to 10/ });
  await dial.scrollIntoViewIfNeeded();
  const box = (await dial.boundingBox())!;
  const reach = ((46 + value * 9.6) * box.width) / 353;
  const turn = (i * 2 * Math.PI) / count;
  return [box.x + box.width / 2 + reach * Math.sin(turn), box.y + box.height / 2 - reach * Math.cos(turn)] as const;
}

test('five taps rate the day, and the card on Today shows it after a restart', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(card(page)).toContainText('How is today so far?');
  await openCheckIn(page);
  for (const [i, value] of [7, 3, 6, 10, 0].entries()) await page.touchscreen.tap(...(await petalPoint(page, i, value)));
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', '7 of 10');
  await expect(slider(page, 'Work-life balance')).toHaveAttribute('aria-valuetext', '10 of 10');
  await expect(slider(page, 'People')).toHaveAttribute('aria-valuetext', '0 of 10');
  await stored(page);
  await page.reload();
  await expect(card(page)).toContainText('Your day');
  await expect(card(page).getByRole('listitem')).toHaveText(['Sleep 7', 'Stress 3', 'Energy 6', 'Work-life balance 10', 'People 0']);
});

test('a petal can be pulled, cleared, and rated with the ruler', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await page.mouse.move(...(await petalPoint(page, 1, 0)));
  await page.mouse.down();
  await page.mouse.move(...(await petalPoint(page, 1, 4)), { steps: 4 });
  await page.mouse.move(...(await petalPoint(page, 1, 8.3)), { steps: 4 });
  await page.mouse.up();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '8 of 10');
  await expect(shown(page, 'Stretched thin')).toBeVisible();
  await page.getByRole('button', { name: 'Clear Stress' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', 'Not rated');

  const ruler = (await page.locator('.ruler').boundingBox())!;
  await page.mouse.click(ruler.x + (ruler.width / 11) * 2.5, ruler.y + 20);
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '2 of 10');
});

test('a finger that starts on the dial still scrolls the page, and rates nothing', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 500 });
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  // Between two petals, below the middle.
  const [x, y] = await petalPoint(page, 5, 7, 10);
  const before = await page.evaluate(() => scrollY);
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  for (let n = 1; n <= 10; n++) await send('touchMove', [{ x, y: y - n * 12 }]);
  await send('touchEnd', []);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 50);
  for (const name of ['Sleep', 'Stress', 'Energy']) await expect(slider(page, name)).toHaveAttribute('aria-valuetext', 'Not rated');

  // The knob holds on to the finger, also straight up.
  const [knobX, knobY] = await petalPoint(page, 0, 0);
  const still = await page.evaluate(() => scrollY);
  await send('touchStart', [{ x: knobX, y: knobY }]);
  for (let n = 1; n <= 10; n++) await send('touchMove', [{ x: knobX, y: knobY - n * 5 }]);
  await send('touchEnd', []);
  await expect(slider(page, 'Sleep')).toHaveAttribute('aria-valuetext', /^[56] of 10$/);
  expect(await page.evaluate(() => scrollY)).toBe(still);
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
  await expect(page.getByRole('heading', { name: 'How was yesterday?' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: /Nothing to compare/ })).toBeVisible();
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

  await page.getByLabel('Table').check();
  await expect(page.getByRole('row', { name: 'Dec 27 7 not rated not rated not rated not rated' })).toBeVisible();
});

test('the card makes room for the support card, and a heavy page stays out of patterns', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await expect(card(page)).toBeVisible();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Blank page' }).click();
  await write(page, 'I want to die');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Support' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Patterns' }).click();
  await page.getByRole('button', { name: 'Rate today' }).click();
  await slider(page, 'Sleep').press('2');
  await page.getByRole('button', { name: 'See patterns' }).click();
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
  await page.getByLabel('Table').check();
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
  await expect(page.getByRole('heading', { name: 'How was yesterday?' })).toBeVisible();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '6 of 10');
  await slider(page, 'Stress').press('4');
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', 'Not rated');
  await expect(page.getByText('This is for Sunday.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(slider(page, 'Stress')).toHaveAttribute('aria-valuetext', '4 of 10');
});

test('sleep says which night, and long names stay on their part of the rim', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await fakeServer(page);
  await setUp(page);
  await openCheckIn(page);
  await expect(shown(page, 'last night').first()).toBeVisible();
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(shown(page, 'the night before').first()).toBeVisible();
  await page.getByRole('button', { name: 'Choose what you rate' }).click();
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('Name').fill('W'.repeat(22));
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await slider(page, 'W'.repeat(22)).press('9');
  await page.evaluate(() => document.fonts.ready);
  // The text has to be shorter than the line it runs along.
  const over = () => page.locator('.rim text').evaluateAll((all) =>
    all.map((text) => (text as SVGTextElement).getComputedTextLength() - (text.previousElementSibling as SVGPathElement).getTotalLength()));
  for (const extra of await over()) expect(extra).toBeLessThanOrEqual(0);
  const clear = (await page.getByRole('button', { name: /^Clear/ }).boundingBox())!;
  expect(Math.min(clear.width, clear.height)).toBeGreaterThanOrEqual(44);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await fits();
  await page.getByRole('button', { name: 'Next day' }).click();
  await slider(page, 'W'.repeat(22)).press('9');
  await page.getByRole('button', { name: 'See patterns' }).click();
  for (const view of ['Lines', 'Landscape', 'Table']) {
    await page.getByRole('radio', { name: view }).check();
    await fits();
  }
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(card(page)).toContainText('WWW');
  await fits();
});
