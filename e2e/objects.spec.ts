import { expect, test, type Locator, type Page } from '@playwright/test';
import { breakStorage, doubleTap, fakeServer, setUp } from './helpers.ts';
import { change } from './saved.ts';

/** The saved items of these tests. `at` keeps them in order. */
const wish = (id: string, title: string, at: number, doneOn = '') =>
  `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at) VALUES ('${id}', 'bucket', '${title}', 60, NULL, NULL, ${doneOn ? `'${doneOn}'` : 'NULL'}, NULL, '2026-03-01T12:00:0${at}.000Z');`;
const goal = (id: string, title: string, count: number, period: string) =>
  `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at) VALUES ('${id}', 'resolution', '${title}', NULL, ${count}, '${period}', NULL, NULL, '2026-03-01T12:01:00.000Z');`;
const HARD_DAY = `INSERT OR REPLACE INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`;

async function start(page: Page, sql: string, tab: 'Life' | 'Today' = 'Life') {
  await fakeServer(page);
  await setUp(page);
  // On Sunday and Monday, Today tells the story of the week in place of the ticket.
  if (tab === 'Today') await page.clock.setFixedTime(new Date('2026-12-29T09:41:00-05:00'));
  await change(page, sql);
  await page.getByRole('button', { name: tab, exact: true }).click();
}

/** A real finger, from the middle of something. */
async function finger(page: Page, target: Locator, moves: [number, number][], lift = true) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const chrome = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    chrome.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2 + x, y: box.y + box.height / 2 + y }] });
  await send('touchStart');
  let [fromX, fromY] = [0, 0];
  for (const [x, y] of moves) {
    for (let i = 1; i <= 8; i++) {
      await send('touchMove', fromX + ((x - fromX) * i) / 8, fromY + ((y - fromY) * i) / 8);
      await page.waitForTimeout(16);
    }
    [fromX, fromY] = [x, y];
  }
  if (lift) await send('touchEnd');
  return () => send('touchEnd');
}

const ticket = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const idea = (page: Page) => page.getByRole('region', { name: 'An idea for your free time' });
const passport = (page: Page) => page.locator('.passport');
const noErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
};

test('what is done gets its stamp in the passport, and Undo takes the ink away', async ({ page }) => {
  const errors = noErrors(page);
  await start(page, wish('a', 'Pottery', 1) + wish('b', 'Kyoto', 2, '2026-04-09'));
  await page.getByRole('button', { name: /^Bucket list.*Pottery/i }).click();
  await doubleTap(page.getByRole('button', { name: 'I did it' }));
  await expect(page.locator('.stamper')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Two stamped. Room for more.' })).toBeVisible();
  await expect(page.locator('.stamper')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pottery, stamped on December 27, 2026' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Pottery, not done yet' })).toBeVisible();
  // It is not stamped again by coming back.
  await page.getByRole('button', { name: 'Kyoto, stamped on April 9, 2026' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.stamper')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(ticket(page, 'Pottery')).toBeVisible();
  expect(errors).toEqual([]);
});

test('saying yes on Life to a wish that was planned stamps it', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1) + `INSERT INTO events (id, title, kind, date, start_time, end_time, time_zone, all_day, repeat_days, repeat_until, source_text, life_item_id) VALUES ('e', 'Pottery', 'life', '2026-12-26', '10:00', '11:00', 'America/Detroit', 0, '[]', NULL, NULL, 'a');`);
  await page.getByRole('region', { name: 'Did it happen?' }).getByRole('button', { name: 'Yes' }).click();
  await expect(page.locator('.stamper')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pottery, stamped on December 26, 2026' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Pottery, not done yet' })).toBeVisible();
});

test('a tap ends the stamping, and with reduced motion there is none', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1) + wish('b', 'Kyoto', 2));
  await ticket(page, 'Pottery').getByRole('button').first().click();
  await page.clock.pauseAt(new Date('2026-12-27T09:50:00-05:00'));
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(page.locator('.stamper')).toHaveCount(1);
  await page.mouse.click(200, 90);
  await expect(page.locator('.stamper')).toHaveCount(0);
  await page.clock.resume();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ticket(page, 'Kyoto').getByRole('button').first().click();
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(page.getByRole('button', { name: /^Kyoto, stamped/ })).toBeVisible();
  await expect(page.locator('.stamper')).toHaveCount(0);
});

test('nothing is stamped that was not saved', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1));
  await ticket(page, 'Pottery').getByRole('button').first().click();
  await breakStorage(page);
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(page.getByText('This could not be saved. Please try again.')).toBeVisible();
  await expect(passport(page)).toHaveCount(0);
});

test('a hard day has no celebration', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1) + wish('b', 'Kyoto', 2, '2026-04-09') + goal('r', 'Run', 2, 'week') + HARD_DAY);
  await ticket(page, 'Pottery').getByRole('button').first().click();
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(ticket(page, 'Pottery')).toContainText('You did it on Dec 27');
  await expect(page.getByText('Well lived')).toHaveCount(0);
  await page.getByRole('button', { name: 'Passport', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your passport.' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'See them take shape' }).click();
  await expect(page.getByRole('heading', { name: 'Your resolutions.' })).toBeVisible();
  await page.getByRole('button', { name: 'Count Run once' }).click();
  await expect(page.getByText('1 of 2 this week')).toHaveCount(1);
  await expect(page.locator('.runner')).toHaveCount(0);
});

test('words of danger are never a ticket, a stamp or a thing on a shelf', async ({ page }) => {
  await start(page, wish('a', 'Kill myself', 1) + goal('r', 'Hurt myself', 2, 'week'), 'Today');
  await expect(page.getByRole('button', { name: 'Add something' })).toBeVisible();
  await expect(idea(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(ticket(page, 'Kill myself')).not.toContainText('tap to book');
  await page.getByRole('button', { name: 'Passport', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A new passport' })).toBeVisible();
  await expect(passport(page).getByRole('button')).toHaveCount(0);
});

test('pages turn with a finger, the buttons and the keyboard, and the page still scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 500 });
  await start(page, Array.from({ length: 8 }, (_, i) => wish(`w${i}`, `Wish ${i + 1}`, i)).join(''));
  await page.getByRole('button', { name: 'Passport', exact: true }).click();
  await expect(page.getByText('Pages 1 and 2 of 4')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wish 1,/ })).toBeVisible();
  await finger(page, passport(page), [[-150, 5]]);
  await expect(page.getByText('Pages 3 and 4 of 4')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wish 8,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wish 1,/ })).toHaveCount(0);
  // The end of a swipe opens nothing.
  await expect(page.getByRole('heading', { name: 'Change it' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous pages' }).click();
  await expect(page.getByText('Pages 1 and 2 of 4')).toBeVisible();
  await page.getByRole('button', { name: /^Wish 1,/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Pages 3 and 4 of 4')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await finger(page, passport(page), [[4, -140]]);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(40);
});

test('the next ink is the next planned thing, and its ticket opens', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1));
  await ticket(page, 'Pottery').getByRole('button', { name: /^Add Pottery/ }).click();
  await expect(ticket(page, 'Pottery')).toContainText('Planned');
  await page.getByRole('button', { name: 'Passport', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Next ink' })).toContainText('Pottery, today at 10 AM');
  await expect(page.getByRole('button', { name: 'Pottery, planned for December 27, 2026' })).toBeVisible();
  await page.getByRole('button', { name: 'See ticket' }).click();
  await expect(page.getByLabel('What')).toHaveValue('Pottery');
});

test('a ticket on Today is torn off with a finger, once it is pulled far enough', async ({ page }) => {
  const errors = noErrors(page);
  await start(page, wish('a', 'Pottery', 1), 'Today');
  await expect(idea(page)).toContainText('On your list since March');
  const stub = idea(page).getByRole('button', { name: 'Add it' });
  await stub.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1300);
  const scrolled = await page.evaluate(() => window.scrollY);
  await finger(page, stub, [[4, 30]]);
  await page.waitForTimeout(100);
  await expect(page.getByText('Added to your week')).toHaveCount(0);
  await expect(stub).not.toHaveAttribute('data-torn');
  // Pulling it down does not pull the page.
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await finger(page, stub, [[10, 110]]);
  await expect(page.getByText('Added to your week')).toBeVisible();
  await expect(idea(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(idea(page)).toBeVisible();
  // The page still scrolls when a finger starts on the stub and goes up.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.scrollBy(0, -160));
  const before = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(1300);
  await finger(page, stub, [[0, -120]]);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('a stub that could not be saved goes back to its ticket', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1), 'Today');
  const stub = idea(page).getByRole('button', { name: 'Add it' });
  await stub.scrollIntoViewIfNeeded();
  await breakStorage(page);
  await stub.click();
  await expect(page.getByText('This could not be saved. Please try again.')).toBeVisible();
  await expect.poll(() => stub.evaluate((one) => [one.dataset.torn, one.style.transform, one.getAnimations().length].join())).toBe(',,0');
  await page.evaluate(() => (window as unknown as { fixStorage: () => void }).fixStorage());
  await stub.click();
  await expect(page.getByText('Added to your week')).toBeVisible();
  await expect(idea(page)).toHaveCount(0);
});

test('a ticket in the list is torn off to the side', async ({ page }) => {
  await start(page, wish('a', 'Pottery', 1));
  const stub = ticket(page, 'Pottery').getByRole('button', { name: /^Add Pottery/ });
  await finger(page, stub, [[40, 45], [60, 70]]);
  await expect(ticket(page, 'Pottery')).toContainText('PlannedDec 27');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
});

test('resolutions are a track, a shelf and stones that fill up', async ({ page }) => {
  const errors = noErrors(page);
  await start(page, goal('r', 'Run', 2, 'week') + goal('b', 'Read', 12, 'year') + goal('c', 'Call Grandma', 4, 'month'));
  await page.getByRole('button', { name: 'See them take shape' }).click();
  await expect(page.locator('.object.is-track .lap.is-full')).toHaveCount(0);
  await doubleTap(page.getByRole('button', { name: 'Count Run once' }));
  await expect(page.locator('.object.is-track .lap.is-full')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'One run. And room for more.' })).toBeVisible();
  await page.getByRole('button', { name: 'Count Read once' }).click();
  await expect(page.locator('.object.is-shelf .book')).toHaveCount(1);
  await expect(page.locator('.object.is-shelf .book-gap')).toHaveCount(11);
  await page.getByRole('button', { name: 'Count Call Grandma once' }).click();
  await expect(page.locator('.object.is-cairn .stone')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.object.is-cairn .stone')).toHaveCount(0);
  await page.waitForTimeout(1500);
  // Nothing goes on moving.
  expect(await page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').length)).toBe(0);
  await page.getByRole('button', { name: /^Read 12 times a year. 1 of 12 this year/ }).click();
  await expect(page.getByLabel('What')).toHaveValue('Read');
  expect(errors).toEqual([]);
});

for (const width of [375, 440]) {
  test(`everything fits at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await start(page, wish('a', 'A week of walking in the mountains with Grandma', 1) + wish('b', 'Kyoto', 2, '2026-04-09') + goal('r', 'Run', 2, 'week') + goal('b2', 'Read a book', 24, 'year') + goal('c', 'Swim', 9, 'month'), 'Today');
    const fits = async () => {
      for (const size of ['200%', '100%']) {
        await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
        await page.waitForTimeout(100);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), size).toBeLessThanOrEqual(width);
      }
    };
    await expect(idea(page)).toBeVisible();
    await fits();
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    // What does not fit is clipped, so that is not enough to go by.
    for (const part of ['.printed-side', '.printed-ticket', '.printed-stub']) {
      const box = (await page.locator(part).first().boundingBox())!;
      expect(box.width, part).toBeGreaterThan(150);
      expect(box.x + box.width, part).toBeLessThanOrEqual(width);
    }
    await page.getByRole('button', { name: 'Life', exact: true }).click();
    await fits();
    await page.getByRole('button', { name: 'Passport', exact: true }).click();
    await fits();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'See them take shape' }).click();
    await fits();
  });
}
