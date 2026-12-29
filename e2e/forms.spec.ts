import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, still } from './helpers.ts';
import { ask } from './saved.ts';

const from = (page: Page) => page.getByLabel('From', { exact: true });
const to = (page: Page) => page.getByLabel('To (optional)');
const when = (page: Page) => page.getByRole('slider', { name: 'When' });
const line = (page: Page) => page.locator('.form-line').filter({ visible: true });

async function openNew(page: Page) {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Add something' }).click();
  await expect(line(page)).toHaveText('Today, 10 to 11 AM');
}
/** Pulls something sideways by so many minutes. An hour is 64 pixels wide. */
async function pull(page: Page, selector: string, minutes: number, finger: boolean) {
  await still(page);
  const box = (await page.locator(selector).boundingBox())!;
  const [x, y, by] = [box.x + box.width / 2, box.y + box.height / 2, (minutes / 60) * 64];
  if (!finger) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by, y, { steps: 6 });
    return page.mouse.up();
  }
  const chrome = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at = 0) => chrome.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + at, y }] });
  await send('touchStart');
  for (let i = 1; i <= 6; i++) await send('touchMove', (by * i) / 6);
  await send('touchEnd');
}

for (const finger of [true, false]) {
  test(`the time is a piece to move and stretch with ${finger ? 'a finger' : 'a mouse'}`, async ({ page }) => {
    await openNew(page);
    await pull(page, '.slice-body', 30, finger);
    await expect(line(page)).toHaveText('Today, 10:30 to 11:30 AM');
    await pull(page, '.slice-grip.end', 30, finger);
    await expect(to(page)).toHaveValue('12:00');
    await pull(page, '.slice-grip.start', -30, finger);
    await expect(from(page)).toHaveValue('10:00');
    await expect(line(page)).toHaveText('Today, 10 AM to 12 PM');
    await page.getByLabel('What').fill('Lunch');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/^Added: /)).toBeVisible();
    expect(await ask(page, "SELECT COUNT(*) FROM events WHERE start_time = '10:00' AND end_time = '12:00'")).toBe(1);
  });
}

test('at the edge, the day moves along below the hand', async ({ page }) => {
  await openNew(page);
  await still(page);
  const box = (await page.locator('.slice-body').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(385, box.y + 20, { steps: 8 });
  await expect.poll(async () => Number(await when(page).getAttribute('aria-valuenow'))).toBeGreaterThan(17 * 60);
  await page.mouse.up();
  await still(page);
  await expect(page.locator('.slice-body')).toBeInViewport();
});

test('the arrow keys move the time, and it stays within the day', async ({ page }) => {
  await openNew(page);
  await when(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(when(page)).toHaveAttribute('aria-valuetext', '11:15 AM to 12:15 PM');
  await page.getByRole('slider', { name: 'How long' }).press('ArrowRight');
  await expect(to(page)).toHaveValue('12:30');
  await from(page).fill('00:15');
  await to(page).fill('00:45');
  for (let i = 0; i < 3; i++) await when(page).press('ArrowLeft');
  await expect(line(page)).toHaveText('Today, 12 to 12:30 AM');
});

test('a day is tapped, and a repeat on one weekday moves along', async ({ page }) => {
  await openNew(page);
  await page.getByRole('button', { name: 'Wednesday, December 30' }).click();
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2026-12-30');
  await page.getByRole('button', { name: /^Repeat/ }).click();
  await page.getByLabel('Wed', { exact: true }).check();
  await expect(line(page)).toHaveText('Every Wednesday, 10 to 11 AM');
  await page.getByRole('button', { name: 'Friday, January 1', exact: true }).click();
  await expect(line(page)).toHaveText('Every Friday, 10 to 11 AM');
  // A day that is far away comes onto the strip.
  await page.getByLabel('Fri', { exact: true }).uncheck();
  await page.getByLabel('Day', { exact: true }).fill('2027-06-09');
  await expect(page.getByRole('button', { name: 'Wednesday, June 9' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Wednesday, June 9' })).toBeInViewport();
});

test('what is at the same time is said at once, but not the event itself', async ({ page }) => {
  await openNew(page);
  await page.getByLabel('What').fill('Class');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Add something' }).click();
  // It starts with the first hour that is free.
  await expect(from(page)).toHaveValue('11:00');
  await expect(page.getByText('Nothing planned after it')).toBeVisible();
  await from(page).fill('10:30');
  await expect(page.getByText('At the same time as Class')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.getByRole('button', { name: /^Class, 10:00 AM/ }).click();
  await expect(line(page)).toHaveText('Today, 10 to 11 AM');
  await expect(page.getByText('At the same time as')).toHaveCount(0);
});

test('without a time, a tap on the day sets it', async ({ page }) => {
  await openNew(page);
  await from(page).fill('');
  await expect(when(page)).toHaveCount(0);
  const day = (await page.locator('.slice-lane').boundingBox())!;
  await page.touchscreen.tap(day.x + 64 * 9.7, day.y + 40);
  await expect(from(page)).toHaveValue('09:30');
});

test('with large text every field can be reached', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openNew(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await page.getByRole('button', { name: /^Repeat/ }).click();
  await page.getByLabel('Mon', { exact: true }).check();
  await expect(page.getByLabel('Until (optional)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('a start behind the end takes the end along, and a night stays a night', async ({ page }) => {
  await openNew(page);
  await to(page).fill('10:30');
  await from(page).fill('22:30');
  await expect(line(page)).toHaveText('Today, 10:30 to 11 PM');
  await to(page).fill('01:00');
  await expect(line(page)).toHaveText('Today, 10:30 PM to 1 AM');
  // Picked up at its end and hardly moved
  await expect.poll(() => page.locator('.slice-scroll').evaluate((box) => box.scrollWidth - box.clientWidth - box.scrollLeft)).toBeLessThanOrEqual(22);
  const grip = (await page.locator('.slice-grip.end').boundingBox())!;
  await page.mouse.move(grip.x + 4, grip.y + 30);
  await page.mouse.down();
  await page.mouse.move(grip.x + 3, grip.y + 30);
  await expect(to(page)).toHaveValue('01:00');
  await page.mouse.move(grip.x - 28, grip.y + 30, { steps: 4 });
  await page.mouse.up();
  await expect(to(page)).toHaveValue('00:30');
  // The whole day is never one piece, because it would end when it starts.
  await from(page).fill('00:15');
  await to(page).fill('23:45');
  await page.getByRole('slider', { name: 'How long' }).press('ArrowRight');
  await page.getByRole('slider', { name: 'How long' }).press('ArrowRight');
  await expect(line(page)).toHaveText('Today, 12:15 AM to 12 AM');
});

test('one date of a repeat can move behind the last one', async ({ page }) => {
  await openNew(page);
  await page.getByLabel('What').fill('Class');
  await page.getByRole('button', { name: /^Repeat/ }).click();
  await page.getByLabel('Sun', { exact: true }).check();
  await page.getByLabel('Until (optional)').fill('2026-12-27');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.getByRole('button', { name: /^Class, 10:00 AM/ }).click();
  await page.getByRole('button', { name: 'Tuesday, December 29' }).click();
  await expect(line(page)).toHaveText('Tuesday, 10 to 11 AM');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Changed: /)).toBeVisible();
  expect(await ask(page, "SELECT COUNT(*) FROM events WHERE date = '2026-12-29' AND repeat_days = '[]'")).toBe(1);
});
