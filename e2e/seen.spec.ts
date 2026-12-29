import { expect, test, type Page } from '@playwright/test';
import { fakeServer, planItem, setUp } from './helpers.ts';

/* What was saved is seen where it is, and can be taken back. */

async function add(page: Page, title: string, from: string, day?: string) {
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByLabel('What').fill(title);
  if (day) await page.getByRole('button', { name: day }).click();
  await page.getByLabel('From').fill(from);
  await page.getByRole('button', { name: 'Save' }).click();
}
const toast = (page: Page) => page.locator('.toast');

test('something for another day is shown in Week at its time, and the message leaves the plus free', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await add(page, 'Dentist', '18:15', 'Tuesday, December 29');
  await expect(page.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dentist, 6:15 PM/ })).toBeInViewport({ ratio: 1 });
  await expect(toast(page)).toContainText('Added: Dentist, Tuesday 6:15 PM');
  await page.waitForTimeout(700);
  const [message, plus] = [(await toast(page).boundingBox())!, (await page.locator('.week-add').boundingBox())!];
  expect(message.y + message.height).toBeLessThanOrEqual(plus.y);

  // A change goes along with it, and comes back whole.
  await page.getByRole('button', { name: /^Dentist/ }).click();
  await page.getByLabel('What').fill('Dentist and shoes');
  await page.getByLabel('From').fill('08:00');
  await page.getByLabel('To (optional)').fill('08:30');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Changed: Dentist and shoes, Tuesday 8 AM');
  await expect(page.getByRole('button', { name: 'Dentist and shoes, 8:00 AM to 8:30 AM, Work', exact: true })).toBeInViewport({ ratio: 1 });
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Dentist, 6:15 PM/ })).toHaveCount(1);

  await page.getByRole('button', { name: /^Dentist/ }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(toast(page)).toContainText('Deleted: Dentist');
  await expect(page.getByRole('button', { name: /^Dentist/ })).toHaveCount(0);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Dentist, 6:15 PM/ })).toHaveCount(1);
});

test('something for today that was added on Today stays there', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await add(page, 'Run', '17:00');
  await expect(toast(page)).toContainText('Added: Run, today 5 PM');
  await expect(page.getByRole('button', { name: 'Today', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('a wish is seen on Life', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Someday' }).click();
  await page.getByLabel('What').fill('Juggle');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Added to Someday: Juggle');
  await expect(page.getByRole('button', { name: 'Juggle', exact: true })).toBeInViewport();
});

test('the details of a spoken plan have one picture of its time and one name', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = { items: [planItem({ title: 'Run', sourceText: 'run tomorrow at 5', date: '2026-12-28', startTime: '17:00' })] };
  await setUp(page);
  await page.getByRole('button', { name: 'Plan' }).click();
  await page.getByLabel('Your plans').fill('run tomorrow at 5');
  await page.getByRole('button', { name: 'Read my plans' }).click();
  await expect(page.locator('.near')).toHaveCount(1);
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.locator('.slice')).toHaveCount(1);
  await expect(page.locator('.near')).toHaveCount(0);
  await page.getByLabel('What').fill('Slow run');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Slow run' })).toBeVisible();
});

test.describe('with a mouse and a keyboard', () => {
  test.use({ viewport: { width: 1280, height: 850 }, isMobile: false, hasTouch: false });

  test('a time is typed at once, stepped with the arrows, or chosen from the list', async ({ page }) => {
    await fakeServer(page);
    await setUp(page);
    await page.getByRole('button', { name: 'Add something' }).click();
    const [from, to, list] = [page.getByRole('combobox', { name: 'From' }), page.getByRole('combobox', { name: 'To (optional)' }), page.getByRole('listbox')];
    const line = page.locator('.form-line');
    await from.click();
    await page.keyboard.type('5:15');
    await expect(list.getByRole('option')).toHaveText(['5:15 PM', '5:15 AM']);
    await page.keyboard.press('Enter');
    await expect(line).toHaveText('Today, 5:15 to 6:15 PM');
    await expect(list).toHaveCount(0);
    await from.click();
    await page.keyboard.type('615p');
    await page.keyboard.press('Tab');
    await expect(line).toHaveText('Today, 6:15 to 7:15 PM');
    await expect(to).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(line).toHaveText('Today, 6:15 to 7:30 PM');
    await from.click();
    await page.keyboard.type('17:15');
    await page.keyboard.press('Escape');
    await expect(from).toHaveValue('6:15 PM');
    await from.click();
    await list.getByRole('option', { name: '6:45 PM' }).click();
    await expect(line).toHaveText('Today, 6:45 to 7:30 PM');
    // What means nothing is forgotten.
    await from.click();
    await page.keyboard.type('soon');
    await page.getByLabel('What').click();
    await expect(from).toHaveValue('6:45 PM');
  });
});
