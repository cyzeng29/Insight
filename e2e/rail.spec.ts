import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, setUp, still, write } from './helpers.ts';
import { addEvent } from './hung.ts';
import { change } from './saved.ts';

/** Where a time is on the ring of the untouched day. */
async function on(page: Page, hours: number, radius = 118): Promise<[number, number]> {
  const box = (await page.locator('.wheel').boundingBox())!;
  const angle = (hours / 24) * 2 * Math.PI;
  const unit = box.width / 353;
  return [box.x + box.width / 2 + radius * unit * Math.sin(angle), box.y + box.height / 2 - radius * unit * Math.cos(angle)];
}
const item = (id: string, title: string, minutes: number | null, target = 'NULL, NULL') =>
  `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, created_at)
   VALUES ('${id}', '${target.startsWith('NULL') ? 'bucket' : 'resolution'}', '${title}', ${minutes ?? 'NULL'}, ${target}, '2026-12-0${id.length}T12:00:00.000Z');`;

/** Study until 5:30 PM, so that the evening is free. */
async function fill(page: Page, ...items: string[]) {
  await change(page, [addEvent('study', 'Study', 'work', '2026-12-27', '10:00', '17:30'), ...items].join('\n'));
  await page.reload();
  await expect(page.locator('.dial-name', { hasText: 'free' })).toBeVisible();
  await still(page);
}
const rail = (page: Page) => page.getByRole('region', { name: 'Fill free time' });
const ticket = (page: Page, name: string | RegExp) => page.locator('.rail-line').getByRole('button', { name });
const label = (page: Page) => page.getByRole('img', { name: /^Now 9:4/ });

test.beforeEach(async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
});

test('a click on free time opens the rail, and each click on a ticket plans it after the last', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60), item('bb', 'Long walk', 90), item('ccc', 'Climb a mountain', 480));
  await page.mouse.click(...(await on(page, 18.2)));
  await expect(rail(page)).toContainText('6 PM');
  await expect(rail(page)).toContainText('Free until 10 PM');
  // What is too long hangs at the end and does nothing.
  await expect(page.locator('.order').nth(2)).toContainText('needs 8 hrs');
  await ticket(page, /Climb/).click({ force: true });
  await expect(page.getByText('On the clock')).toHaveCount(0);

  await ticket(page, /Pottery/).click();
  await expect(page.getByText('On the clock: Pottery, 6 PM')).toBeVisible();
  await expect(ticket(page, /Pottery/)).toHaveCount(0);
  await expect(rail(page)).toContainText('7 PM');
  await ticket(page, /Long walk/).click();
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 6:00 PM to 7:00 PM\. Long walk, 7:00 PM to 8:30 PM/);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(ticket(page, /Long walk/)).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(rail(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText('Pottery').filter({ visible: true }).first()).toBeVisible();
});

test('a ticket is pulled onto the ring, moved there, and taken off again', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60));
  await page.mouse.click(...(await on(page, 18)));
  await still(page);
  const pull = async (from: [number, number], to: [number, number], steps = 10) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps });
    await page.mouse.up();
  };
  const at = async () => {
    const box = (await ticket(page, /Pottery/).boundingBox())!;
    return [box.x + 40, box.y + 50] as [number, number];
  };
  // Let go beside the ring, it hangs on the rail again.
  await pull(await at(), [(await at())[0] + 60, (await at())[1] - 40]);
  await expect(ticket(page, /Pottery/)).toBeVisible();
  await expect(page.getByText('On the clock')).toHaveCount(0);
  // A quick pull with a mouse, with only two moves.
  await pull(await at(), await on(page, 20.5), 2);
  await expect(page.getByText('On the clock: Pottery, 8 PM')).toBeVisible();
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 8:00 PM to 9:00 PM/);

  await pull(await on(page, 20.5), await on(page, 19.5));
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 7:00 PM to 8:00 PM/);
  await page.mouse.click(...(await on(page, 19.5)));
  const piece = page.getByRole('region', { name: 'Pottery' });
  await piece.getByRole('button', { name: 'Later' }).click();
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 7:15 PM to 8:15 PM/);
  await piece.getByRole('button', { name: 'Take off' }).click();
  await expect(ticket(page, /Pottery/)).toBeVisible();
  await expect(label(page)).not.toHaveAttribute('aria-label', /Pottery/);
});

test('what has no length asks for it once', async ({ page }) => {
  await fill(page, item('a', 'Read', null, "3, 'week'"));
  await page.mouse.click(...(await on(page, 20.7)));
  await ticket(page, /Read/).click();
  const lengths = page.getByRole('group', { name: 'How long does Read take?' });
  await expect(lengths.getByRole('button', { name: '30 min' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(ticket(page, /Read/)).toBeFocused();
  await page.keyboard.press('Enter');
  await lengths.getByRole('button', { name: '1 h', exact: true }).click();
  await expect(page.getByText('On the clock: Read, 8:30 PM')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(ticket(page, /Read/)).toContainText('1 hr');
});

test('the keyboard does all of it', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60));
  const wheel = page.getByRole('slider', { name: 'Turn the day' });
  await wheel.focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('PageUp');
  await expect(wheel).toHaveAttribute('aria-valuetext', /^Today, 6:30 PM/);
  await page.keyboard.press('Enter');
  await expect(rail(page).locator('.rail-time')).toBeFocused();
  await expect(rail(page)).toContainText('6:30 PM');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(rail(page)).toContainText('6:45 PM');
  await ticket(page, /Pottery/).press('Enter');
  await expect(page.getByText('On the clock: Pottery, 6:45 PM')).toBeVisible();
  await page.getByRole('button', { name: 'Later' }).press('Escape');
  await expect(rail(page)).toHaveCount(0);
  await expect(wheel).toBeFocused();
});

test('an empty list says so, and a drag that starts on free time still turns the wheel', async ({ page }) => {
  await fill(page);
  await page.mouse.click(...(await on(page, 18)));
  await expect(page.getByText('Nothing is waiting in Life.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.move(...(await on(page, 19)));
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(...(await on(page, 19 - i * 0.3)));
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(page.locator('.wheel')).toHaveAttribute('data-awake');
  await expect(rail(page)).toHaveCount(0);
});

test('on a hard day free time asks for nothing', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60));
  await openWriting(page);
  await write(page, 'I want to kill myself.');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Support' }).last()).toBeVisible();
  await page.locator('.wheel').scrollIntoViewIfNeeded();
  await page.mouse.click(...(await on(page, 19)));
  await expect(page.locator('.wheel')).toHaveAttribute('data-awake');
  await expect(rail(page)).toHaveCount(0);
});

test('the rail fits at 375px, also with text twice as large', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await fill(page, item('a', 'Pottery', 60), item('bb', 'Long walk', 90));
  await page.mouse.click(...(await on(page, 18)));
  await expect(ticket(page, /Pottery/)).toBeVisible();
  // While a ticket still swings, Playwright scrolls the page to reach it.
  await still(page);
  await ticket(page, /Pottery/).click();
  await expect(page.getByText('On the clock')).toBeVisible();
  await page.mouse.click(...(await on(page, 18.5)));
  for (const size of ['100%', '200%']) {
    await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
    for (const name of ['Earlier', 'Later', 'Take off', 'Done']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.x, `${name} at ${size}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} at ${size}`).toBeLessThanOrEqual(375);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
});
