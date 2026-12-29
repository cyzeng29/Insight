import { expect, test, type Locator, type Page } from '@playwright/test';
import { breakStorage, fakeServer, setUp } from './helpers.ts';
import { addEntry, addMeasure, addRating, change } from './saved.ts';
import { addEvent } from './hung.ts';

test.describe.configure({ timeout: 40_000 });

/** The saved items of these tests. `at` keeps them in order. */
const addWish = (id: string, title: string, at: number, doneOn = '') =>
  `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at) VALUES ('${id}', 'bucket', '${title}', 60, NULL, NULL, ${doneOn ? `'${doneOn}'` : 'NULL'}, NULL, '2026-03-01T12:00:0${at}.000Z');`;
const addGoal = (id: string, title: string, count: number, period: string) =>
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

const wish = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const stubOf = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^Plan ${title}, `) });
const glass = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}, \\d+ of`) });
const idea = (page: Page) => page.getByRole('region', { name: 'An idea for your free time' });
const noErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
};

/** Text on the screen in front. */
const torn = (stub: Locator) => stub.evaluate((one: HTMLElement) => one.dataset.torn ?? '');

test('what is done gets its stamp, and Undo takes it away', async ({ page }) => {
  const errors = noErrors(page);
  await start(page, addWish('a', 'Pottery', 1) + addWish('b', 'Kyoto', 2, '2026-04-09'));
  await page.getByRole('button', { name: 'Pottery', exact: true }).click();
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pottery, done on December 27, 2026' })).toBeVisible();
  await expect(page.locator('.is-fresh')).toHaveCount(0);
  await expect(page.locator('.done-grid li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.done-grid li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Kyoto, done on April 9, 2026' }).click();
  await expect(page.getByRole('heading', { name: 'Kyoto' })).toBeAttached();
  await page.getByRole('button', { name: 'Back' }).click();
  // It is not stamped again by coming back.
  await expect(page.locator('.is-fresh')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(stubOf(page, 'Pottery')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a stamp opens a quiet page with what was written that day, and Edit is a step further', async ({ page }) => {
  await start(page, addWish('b', 'Kyoto', 2, '2026-04-09') + addEntry('e', '2026-04-09', 'The temples were empty.') + addEntry('x', '2026-04-09', 'A hard page.', 'flagged'));
  await page.getByRole('button', { name: 'Done 1' }).click();
  await page.getByRole('button', { name: /^Kyoto, done on/ }).click();
  const day = page.getByRole('region', { name: 'Written that day' });
  await expect(day.getByRole('button')).toHaveText(['The temples were empty.']);
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await day.getByRole('button').click();
  await expect(page.getByText('The temples were empty.').filter({ visible: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
});

test('a torn ticket never comes back', async ({ page }) => {
  await start(page, addWish('a', 'Pottery', 1) + addWish('b', 'Kyoto', 2));
  const stub = page.locator('.ticket-stub').filter({ visible: true }).first();
  const name = (await page.locator('.ticket-title').filter({ visible: true }).first().textContent())!;
  await page.evaluate((title) => {
    const seen: boolean[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const ticket = [...document.querySelectorAll('.ticket')].find((one) => one.getClientRects().length > 0 && one.querySelector('.ticket-title')!.textContent === title);
      const part = ticket?.querySelector('.ticket-stub');
      seen.push(!!part && !(part as HTMLElement).dataset.torn && getComputedStyle(part).opacity === '1');
      requestAnimationFrame(look);
    };
    look();
  }, name);
  await finger(page, stub, [[110, 10]]);
  await expect(page.locator('.ticket-title').filter({ visible: true })).toHaveCount(1);
  await page.waitForTimeout(1800);
  // Whole, then torn, and never whole again.
  const changes = await page.evaluate(() => (window as unknown as { seen: boolean[] }).seen.filter((one, i, all) => one !== all[i - 1]));
  expect(changes).toEqual([true, false]);
});

test('saying yes on Life to a wish that was planned stamps it', async ({ page }) => {
  await start(page, addWish('a', 'Pottery', 1) + addEvent('e', 'Pottery', 'life', '2026-12-26', '10:00', '11:00', 'a'));
  await page.getByRole('region', { name: 'Did it happen?' }).getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('button', { name: 'Pottery, done on December 26, 2026' })).toBeVisible();
});

test('nothing is stamped that was not saved', async ({ page }) => {
  await start(page, addWish('a', 'Pottery', 1));
  await page.getByRole('button', { name: 'Pottery', exact: true }).click();
  await breakStorage(page);
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(page.getByText('This could not be saved. Please try again.')).toBeVisible();
  await expect(page.locator('.done-grid')).toHaveCount(0);
});

test('a hard day offers nothing and has no celebration', async ({ page }) => {
  await start(page, addWish('a', 'Pottery', 1) + addGoal('r', 'Run', 2, 'week') + HARD_DAY);
  await expect(stubOf(page, 'Pottery')).toHaveCount(0);
  await glass(page, 'Run').click();
  await expect(glass(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
  await wish(page, 'Pottery').getByRole('button', { name: 'Pottery', exact: true }).click();
  await page.getByRole('button', { name: 'I did it' }).click();
  await expect(page.getByRole('heading', { name: 'Life' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Done 1' })).toBeVisible();
});

test('a stub is pulled off its ticket with a finger, once it is pulled far enough', async ({ page }) => {
  const errors = noErrors(page);
  await page.setViewportSize({ width: 393, height: 600 });
  await start(page, addWish('a', 'Pottery', 1) + addWish('b', 'Kyoto', 2) + addGoal('r', 'Run', 2, 'week'));
  // Which of the two comes first depends on the day.
  const stub = page.locator('.ticket-stub').filter({ visible: true }).first();
  await expect(page.locator('.ticket').filter({ visible: true })).toHaveCount(2);
  await expect(stub).toHaveAttribute('data-hint', '');
  await finger(page, stub, [[24, 6]]);
  await expect.poll(() => torn(stub)).toBe('');
  await expect(page.getByText('Pull a little further')).toBeVisible();
  await expect(page.getByText(/^Planned for/)).toHaveCount(0);
  await expect(stub).not.toHaveAttribute('data-hint');
  // It hangs by the last bits of the perforation, and to the left is as good as to the right.
  const lift = await finger(page, stub, [[-55, 10]], false);
  expect(await torn(stub)).toBe('partly');
  await lift();
  await expect(page.locator('.toast')).toContainText('Planned for today at 10 AM');
  await expect(page.getByRole('listitem').filter({ hasText: 'Planned for today at 10 AM' })).toHaveCount(1);
  await expect(stub).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  // Nobody has to be shown again.
  await expect(stub).not.toHaveAttribute('data-hint');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.torn')).toHaveCount(0);
  // The page still scrolls when a finger starts on the stub or the ticket.
  for (const part of ['.ticket-stub', '.ticket-main']) {
    await page.evaluate(() => window.scrollTo(0, 0));
    const one = page.locator(part).filter({ visible: true }).first();
    await one.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await finger(page, one, [[2, -110]]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(before);
    await expect.poll(() => torn(one)).toBe('');
  }
  await expect(page.locator('.torn')).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** Every way to pull with a mouse. The last two are so quick that the first move is already outside. */
for (const [name, part, x, y, steps] of [
  ['the stub to the left', '.ticket-stub', -60, 0, 5], ['the stub up', '.ticket-stub', 0, -60, 5], ['the stub down', '.ticket-stub', 0, 60, 5],
  ['the ticket to the left', '.ticket-main', -60, 0, 5], ['the stub away with a flick', '.ticket-stub', 150, 30, 1], ['the ticket down with a flick', '.ticket-main', 10, 120, 1],
] as const) {
  test(`a mouse can pull ${name}`, async ({ page }) => {
    await start(page, addWish('a', 'Pottery', 1));
    await stubOf(page, 'Pottery').scrollIntoViewIfNeeded();
    const box = (await page.locator(part).filter({ visible: true }).boundingBox())!;
    const [atX, atY] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(atX, atY);
    await page.mouse.down();
    await page.mouse.move(atX + x, atY + y, { steps });
    await page.mouse.up();
    await expect(page.locator('.toast')).toContainText('Planned for today at 10 AM');
    await expect(page.getByRole('heading', { name: 'Life' })).toBeVisible();
    await wish(page, 'Pottery').getByRole('button', { name: 'See it, Pottery' }).click();
    await expect(page.getByRole('button', { name: /^Pottery, 10:00 AM to 11:00 AM/ })).toBeVisible();
  });
}

test('a ticket without a time asks when it is pulled, and is whole again after Cancel', async ({ page }) => {
  await start(page, addWish('a', 'Pottery', 1).replace(', 60,', ', NULL,'));
  const stub = page.getByRole('button', { name: 'Plan Pottery', exact: true });
  await finger(page, stub, [[90, 10]]);
  const sheet = page.getByRole('dialog', { name: 'Pottery' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => torn(stub)).toBe('');
  await expect(page.locator('.toast')).toHaveCount(0);
  await finger(page, stub, [[90, 10]]);
  await sheet.getByRole('radio', { name: /^Tomorrow/ }).check();
  await sheet.getByRole('button', { name: 'Plan it' }).click();
  await expect(wish(page, 'Pottery')).toContainText('Planned for tomorrow at 5:30 PM');
});

test('a stub that could not be saved goes back to its ticket', async ({ page }) => {
  await start(page, addWish('a', 'Pottery', 1), 'Today');
  const stub = idea(page).getByRole('button', { name: /^Plan Pottery/ });
  await stub.scrollIntoViewIfNeeded();
  await breakStorage(page);
  await finger(page, stub, [[110, 10]]);
  await expect(page.getByText('This could not be saved. Please try again.')).toBeVisible();
  await expect.poll(() => stub.evaluate((one) => [one.dataset.torn, one.style.transform].join())).toBe(',');
  await page.evaluate(() => (window as unknown as { fixStorage: () => void }).fixStorage());
  await finger(page, stub, [[110, 10]]);
  await expect(page.getByText(/^Planned for/)).toBeVisible();
  await expect(idea(page)).toHaveCount(0);
});

test('a hand moves the level of a glass, and Undo sets it back', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 500 });
  await start(page, addGoal('b', 'Read', 12, 'year') + addGoal('c', 'Call home', 4, 'month') + addGoal('r', 'Run', 9, 'week'));
  const read = glass(page, 'Read');
  const slide = async (y: number) => {
    const box = (await read.boundingBox())!;
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await page.mouse.move(...at);
    await page.mouse.down();
    await page.mouse.move(at[0], at[1] + y, { steps: 6 });
    await page.mouse.up();
  };
  await read.scrollIntoViewIfNeeded();
  const height = (await read.boundingBox())!.height;
  await slide(-height * (5 / 12));
  await expect(read).toHaveAccessibleName(/^Read, 5 of 12/);
  await slide(height * (3 / 12));
  await expect(read).toHaveAccessibleName(/^Read, 2 of 12/);
  await expect(page.getByText('Now 2 this year')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(read).toHaveAccessibleName(/^Read, 5 of 12/);
  // A finger that moves at once scrolls, and counts nothing. One that rests first holds the level.
  await finger(page, read, [[4, -90]]);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(40);
  await expect(read).toHaveAccessibleName(/^Read, 5 of 12/);
  await finger(page, read, [[0, 0], [0, 0], [0, -height * (2 / 12)]]);
  await expect(read).toHaveAccessibleName(/^Read, 7 of 12/);
  await breakStorage(page);
  await glass(page, 'Call home').click();
  await expect(page.getByText('This could not be saved. Please try again.')).toBeVisible();
  await expect(glass(page, 'Call home')).toHaveAccessibleName(/^Call home, 0 of 4/);
});

test('the glasses are drawn, and nothing goes on moving', async ({ page }) => {
  const errors = noErrors(page);
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    Object.assign(window, { frames_: 0 });
    window.requestAnimationFrame = (run) => ask((time) => ((window as unknown as { frames_: number }).frames_++, run(time)));
  });
  await start(page, addGoal('r', 'Run', 2, 'week') + addGoal('c', 'Call home', 4, 'month'));
  await glass(page, 'Run').click();
  await expect(page.locator('[data-plain]')).toHaveCount(0);
  const filled = () => glass(page, 'Run').locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height * 0.8, 1, 1);
    return data[3]! > 200;
  });
  await expect.poll(filled).toBe(true);
  await page.mouse.move(0, 0);
  const frames = () => page.evaluate(() => (window as unknown as { frames_: number }).frames_);
  await expect.poll(async () => {
    const before = await frames();
    await page.waitForTimeout(500);
    return (await frames()) - before;
  }, { timeout: 15_000 }).toBe(0);
  expect(await page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').length)).toBe(0);
  expect(errors).toEqual([]);
});

test('without WebGL there is a plain bar', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl' ? null : (get as (...all: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
  });
  await start(page, addGoal('r', 'Read', 4, 'month'));
  await glass(page, 'Read').click();
  await expect(page.locator('.goal-plain')).toBeVisible();
  await expect(glass(page, 'Read')).toHaveAccessibleName(/^Read, 1 of 4/);
});

test('of many wishes, a few are shown, and all of them are tickets', async ({ page }) => {
  await start(page, Array.from({ length: 9 }, (_, i) => addWish(`w${i}`, `Wish ${i + 1}`, i)).join(''));
  await expect(page.locator('.ticket').filter({ visible: true })).toHaveCount(4);
  await page.getByRole('button', { name: 'Show all 9' }).click();
  await expect(page.locator('.ticket').filter({ visible: true })).toHaveCount(9);
});

/** A good Saturday in the past with two things in it, and a Tuesday to come with work. */
const GOOD = [
  addMeasure('sleep', 'Sleep', 'high', 1), addRating('sleep', '2026-12-19', 9),
  addEvent('m', 'Market', 'life', '2026-12-19', '10:00', '11:00'), addEvent('w', 'Walk', 'life', '2026-12-19', '17:00', '18:00'), addEvent('c', 'Cook', 'life', '2026-12-19', '19:00', '20:00'),
  addEvent('l', 'Lecture', 'work', '2026-12-29', '10:30', '12:00'),
].join('');

test('a good day is laid over a coming one, and what fits is kept', async ({ page }) => {
  const errors = noErrors(page);
  await start(page, GOOD);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add something' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Borrow a day' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: /^Tuesday, December 29/ }).click();
  await page.getByRole('button', { name: 'Borrow a day' }).click();
  await expect(page.getByRole('button', { name: 'Sat, Dec 19 Sleep 9' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('checkbox', { name: 'Market work is there' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Keep these two' })).toBeVisible();
  await page.getByRole('checkbox', { name: /^Walk/ }).uncheck();
  await page.getByRole('button', { name: 'Keep this one' }).click();
  await expect(page.getByText('Added to Tuesday')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Cook, 7:00 PM to 8:00 PM/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Walk, / })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Cook, / })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('no day is offered after a hard page, or on a hard day', async ({ page }) => {
  const look = async () => {
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await page.getByRole('button', { name: 'Next week' }).click();
    await expect(page.getByRole('button', { name: 'Add something' })).toBeVisible();
    await page.waitForTimeout(400);
  };
  await start(page, GOOD + HARD_DAY);
  await look();
  await expect(page.getByRole('button', { name: 'Borrow a day' })).toHaveCount(0);
  await change(page, "DELETE FROM settings WHERE key = 'supportDate';");
  await look();
  await expect(page.getByRole('button', { name: 'Borrow a day' })).toBeVisible();
  await change(page, addEntry('x', '2026-12-19', 'A page.', 'flagged'));
  await look();
  await expect(page.getByRole('button', { name: 'Borrow a day' })).toHaveCount(0);
});

for (const width of [375, 440]) {
  test(`everything fits at ${width}px, also with text twice as large`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
    await start(page, addWish('a', 'A week of walking in the mountains with Grandma', 1) + addWish('b', 'Kyoto', 2, '2026-04-09') + addWish('c', 'Pottery with somebody', 3) + addGoal('r', 'Run', 2, 'week') + addGoal('b2', 'Read a book', 24, 'year') + GOOD, 'Today');
    const fits = async () => {
      for (const size of ['200%', '100%']) {
        await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), size).toBeLessThanOrEqual(width);
        // What is clipped does not count there.
        for (const box of await page.locator('.ticket, .ticket-stub, .goal, .done-grid li, .borrow-list').filter({ visible: true }).all()) {
          const { x, width: wide } = (await box.boundingBox())!;
          expect(x + wide, size).toBeLessThanOrEqual(width);
        }
      }
    };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(idea(page)).toBeVisible();
    await fits();
    await page.getByRole('button', { name: 'Life', exact: true }).click();
    await fits();
    await page.locator('.ticket-stub').filter({ visible: true }).first().click();
    await fits();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Done 1' }).click();
    await fits();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await page.getByRole('button', { name: /^Thursday, December 31/ }).click();
    await page.getByRole('button', { name: 'Borrow a day' }).click();
    await fits();
  });
}
