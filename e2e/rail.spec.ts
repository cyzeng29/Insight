import { expect, test, type Page } from '@playwright/test';
import { angleAt, pointAt, ringAt } from '../app/src/core/wheel.ts';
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
/** The same once the wheel is close, with the pointer on another time. */
async function near(page: Page, hours: number, pointer: number, zoom = 0.6): Promise<[number, number]> {
  const box = (await page.locator('.wheel').boundingBox())!;
  const unit = box.width / 353;
  const ring = ringAt(zoom);
  const { x, y } = pointAt(ring, angleAt({ time: pointer * 60, zoom, home: 0 }, hours * 60), ring.radius);
  return [box.x + box.width / 2 + x * unit, box.y + box.height / 2 + y * unit];
}
const wheel = (page: Page) => page.getByRole('slider', { name: 'Turn the day' });
/** Where the wheel stands, once it does. */
const says = (page: Page, text: RegExp) => expect(wheel(page)).toHaveAttribute('aria-valuetext', text);
const level = (page: Page, name: string) => expect(page.locator('.wheel')).toHaveAttribute('data-level', name);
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
/** What the day has now. The dial is out of sight while the wheel is close. */
const label = (page: Page) => page.locator('.wheel .dial');

test.beforeEach(async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
});

test('a click on free time goes into it, and each click on a ticket plans it after the last', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60), item('bb', 'Long walk', 90), item('ccc', 'Climb a mountain', 480));
  await page.mouse.click(...(await on(page, 18.2)));
  await level(page, 'hours');
  await says(page, /^Today, 6:00 PM/);
  await expect(rail(page)).toContainText('6 PM');
  // What is too long hangs at the end and does nothing.
  await expect(page.locator('.order').nth(2)).toContainText('needs 8 hrs');
  await ticket(page, /Climb/).click({ force: true });
  await expect(page.getByText('On the clock')).toHaveCount(0);

  await ticket(page, /Pottery/).click();
  await expect(page.getByText('On the clock: Pottery, 6 PM')).toBeVisible();
  await expect(ticket(page, /Pottery/)).toHaveCount(0);
  // The ring turns to where the next one goes.
  await expect(rail(page)).toContainText('7 PM');
  await says(page, /^Today, 7:00 PM/);
  await ticket(page, /Long walk/).click();
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 6:00 PM to 7:00 PM\. Long walk, 7:00 PM to 8:30 PM/);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(ticket(page, /Long walk/)).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(rail(page)).toHaveCount(0);
  // Back where it began.
  await expect(page.locator('.wheel')).not.toHaveAttribute('data-awake');
  await expect(label(page)).toBeVisible();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText('Pottery').filter({ visible: true }).first()).toBeVisible();
});

test('turning the ring chooses the time, and a click beside it leads back out', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60));
  // By its name, free time is meant from its start.
  const name = (await page.locator('.dial-name', { hasText: 'free' }).boundingBox())!;
  await page.mouse.click(name.x + name.width / 2, name.y + name.height / 2);
  await says(page, /^Today, 5:30 PM/);
  await page.mouse.move(...(await near(page, 17.5, 17.5)));
  await page.mouse.down();
  await page.mouse.move(...(await near(page, 15.5, 17.5)), { steps: 12 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await says(page, /^Today, 7:30 PM/);
  await expect(rail(page)).toContainText('7:30 PM');
  await page.mouse.click(...(await near(page, 18.5, 19.5)));
  await expect(rail(page)).toContainText('6:30 PM');
  await says(page, /^Today, 6:30 PM/);
  await ticket(page, /Pottery/).click();
  await expect(page.getByText('On the clock: Pottery, 6:30 PM')).toBeVisible();
  await says(page, /^Today, 7:30 PM/);
  const box = (await page.locator('.wheel-center .dial-now').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(rail(page)).toHaveCount(0);
  await expect(page.locator('.wheel')).not.toHaveAttribute('data-awake');
});

test('VoiceOver has a button that goes there', async ({ page }) => {
  await fill(page);
  await page.getByRole('button', { name: 'Go to free time, 5:30 PM to 10:00 PM' }).dispatchEvent('click');
  await level(page, 'hours');
  await expect(rail(page)).toBeVisible();
});

test('a ticket is pulled onto the ring, moved there, and taken off again', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60));
  await page.mouse.click(...(await on(page, 19)));
  await says(page, /^Today, 7:00 PM/);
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
  await pull(await at(), [(await at())[0] + 60, (await at())[1] + 20]);
  await expect(ticket(page, /Pottery/)).toBeVisible();
  await expect(page.getByText('On the clock')).toHaveCount(0);
  // A quick pull with a mouse, with only two moves.
  await pull(await at(), await near(page, 20.5, 19), 2);
  await expect(page.getByText('On the clock: Pottery, 8 PM')).toBeVisible();
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 8:00 PM to 9:00 PM/);
  await says(page, /^Today, 9:00 PM/);

  await pull(await near(page, 20.5, 21), await near(page, 19.5, 21));
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 7:00 PM to 8:00 PM/);
  await page.mouse.click(...(await near(page, 19.5, 21)));
  // What was tapped comes to the pointer.
  await says(page, /^Today, 7:00 PM/);
  const piece = page.getByRole('region', { name: 'Pottery' });
  await piece.getByRole('button', { name: 'Later' }).click();
  await expect(label(page)).toHaveAttribute('aria-label', /Pottery, 7:15 PM to 8:15 PM/);
  await says(page, /^Today, 7:15 PM/);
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
  await wheel(page).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('PageUp');
  await says(page, /^Today, 6:30 PM/);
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
  await expect(wheel(page)).toBeFocused();
  // It came from the whole day at this time, and goes back there.
  await level(page, 'day');
  await says(page, /^Today, 6:30 PM/);
});

test('an empty list says so, and a drag that starts on free time still turns the wheel', async ({ page }) => {
  await fill(page);
  await page.mouse.click(...(await on(page, 18)));
  await expect(page.getByText('Nothing is waiting in Life.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.wheel')).not.toHaveAttribute('data-awake');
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
  await says(page, /^Today, 7:00 PM/);
  await page.mouse.click(...(await near(page, 18.5, 19)));
  await says(page, /^Today, 6:00 PM/);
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

test('at midnight the tickets go away, so that none lands on the wrong day', async ({ page }) => {
  await fill(page, item('a', 'Pottery', 60));
  await page.mouse.click(...(await on(page, 19)));
  await says(page, /^Today, 7:00 PM/);
  await expect(rail(page)).toBeVisible();
  await page.clock.fastForward('15:00:00');
  await expect(rail(page)).toHaveCount(0);
});
