import { expect, test, type Page } from '@playwright/test';
import { breakStorage, fakeServer, NOW, setUp, shown, stored } from './helpers.ts';
import { addEvent, addItem, FIGMA } from './hung.ts';
import { addMeasure, addRating, change } from './saved.ts';

/** Today is Sunday, December 27. Its week starts on the 21st. */
const DAY = '2026-12-27';
const PLANS = [addEvent('s', 'Slides', 'work', DAY, '13:00', '15:00'), addEvent('r', 'Run', 'life', DAY, '17:00', '18:00')];

async function openWeek(page: Page, sql: string[]) {
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await change(page, sql.join('\n'));
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
}
const event = (page: Page, name: string | RegExp) => page.locator('.day-scale').getByRole('button', { name });

/** A finger on the screen, which scrolls the page unless the app says no. */
async function finger(page: Page) {
  const chrome = await page.context().newCDPSession(page);
  let at = { x: 0, y: 0 };
  const send = (type: string, points: object[]) => chrome.send('Input.dispatchTouchEvent', { type: type as 'touchMove', touchPoints: points as { x: number; y: number }[] });
  return {
    down: async (x: number, y: number) => send('touchStart', [(at = { x, y })]),
    to: async (x: number, y: number) => {
      const from = at;
      for (let i = 1; i <= 8; i++) {
        await send('touchMove', [(at = { x: from.x + ((x - from.x) * i) / 8, y: from.y + ((y - from.y) * i) / 8 })]);
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(60);
    },
    up: () => send('touchEnd', []),
  };
}
/** Brings an event to the middle of the screen, and says where it is and how high an hour is. */
async function middleOf(page: Page, name: RegExp) {
  await event(page, name).evaluate((one) => window.scrollTo(0, window.scrollY + one.getBoundingClientRect().top - 330));
  const box = (await event(page, name).boundingBox())!;
  const lane = (await page.locator('.day-scale').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + 14, box, hour: lane.height / 16 };
}

test('held for a moment, an event moves in time and to the other side, and the balance follows before it is saved', async ({ page }) => {
  await openWeek(page, PLANS);
  const hand = await finger(page);
  const { x, y, hour } = await middleOf(page, /^Slides/);
  await hand.down(x, y);
  await page.waitForTimeout(350);
  await expect(page.locator('.is-float')).toBeVisible();
  await hand.to(x, y + hour * 1.25);
  await expect(page.locator('.mark')).toHaveText(['2:15', '4:15']);
  await hand.to(x + 200, y + hour * 1.25);
  await expect(shown(page, '3h life')).toBeVisible();
  await hand.up();
  await expect(event(page, 'Slides, 2:15 PM to 4:15 PM, Life')).toBeVisible();
  await expect(shown(page, 'Moved to Life, 2:15 PM')).toBeVisible();
  // It was not a tap, so nothing opened.
  await expect(page.getByLabel('What')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(event(page, 'Slides, 1:00 PM to 3:00 PM, Work')).toBeVisible();
  await event(page, /^Slides/).tap();
  await expect(page.getByLabel('What')).toHaveValue('Slides');
});

test('a finger that moves at once scrolls the page', async ({ page }) => {
  await openWeek(page, PLANS);
  const hand = await finger(page);
  const { x, y } = await middleOf(page, /^Slides/);
  const before = await page.evaluate(() => scrollY);
  await hand.down(x, y);
  await hand.to(x, y - 120);
  await hand.up();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 60);
  await expect(event(page, 'Slides, 1:00 PM to 3:00 PM, Work')).toBeVisible();
});

test('it can be dropped on another day, and its lower edge changes the length', async ({ page }) => {
  await openWeek(page, PLANS);
  const hand = await finger(page);
  const { x, y } = await middleOf(page, /^Slides/);
  const tuesday = (await page.getByRole('button', { name: /^Tuesday, December 22/ }).boundingBox())!;
  await hand.down(x, y);
  await page.waitForTimeout(350);
  await hand.to(tuesday.x + tuesday.width / 2, tuesday.y + 30);
  await hand.up();
  await expect(shown(page, 'Moved to Tuesday')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tuesday, December 22, 1 event' })).toBeVisible();
  await expect(event(page, /^Slides/)).toHaveCount(0);

  const run = await middleOf(page, /^Run/);
  await hand.down(run.x, run.box.y + run.box.height - 4);
  await hand.to(run.x, run.box.y + run.box.height - 4 + run.hour / 2);
  await hand.up();
  await expect(event(page, 'Run, 5:00 PM to 6:30 PM, Life')).toBeVisible();
  await expect(shown(page, 'Ends at 6:30 PM')).toBeVisible();
  await stored(page);
  await page.reload();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(event(page, 'Run, 5:00 PM to 6:30 PM, Life')).toBeVisible();
});

test('an event that was just let go is saved, also when another tab is chosen at once', async ({ page }) => {
  await openWeek(page, PLANS);
  const { x, y, hour } = await middleOf(page, /^Slides/);
  const journal = (await page.getByRole('button', { name: 'Journal', exact: true }).boundingBox())!;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + hour, { steps: 6 });
  await expect(page.locator('.mark')).toHaveText(['2:00', '4:00']);
  await page.mouse.up();
  await page.mouse.click(journal.x + 20, journal.y + 20);
  await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible();
  await expect(shown(page, 'Moved to 2:00 PM')).toBeVisible();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(event(page, 'Slides, 2:00 PM to 4:00 PM, Work')).toBeVisible();
  // Nothing is left hanging, so the next one can be moved.
  await event(page, /^Run/).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(shown(page, 'Moved to 5:15 PM')).toBeVisible();
});

test('near the edge the page scrolls by itself', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openWeek(page, PLANS);
  const hand = await finger(page);
  const { x, y } = await middleOf(page, /^Slides/);
  const before = await page.evaluate(() => scrollY);
  const dock = (await page.locator('.dock').boundingBox())!;
  await hand.down(x, y);
  await page.waitForTimeout(350);
  await hand.to(x, dock.y - 12);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 60);
  await hand.up();
  await expect(shown(page, /^Moved to \d/)).toBeVisible();
});

test('a repeat asks whether only this day moves, or every one', async ({ page }) => {
  const weekly = addEvent('w', 'Choir', 'life', '2026-12-20', '13:00', '14:00').replace("0, '[]'", `0, '["sun"]'`);
  await openWeek(page, [weekly]);
  const choir = event(page, /^Choir/);
  const move = async () => {
    await choir.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('status').filter({ hasText: '1:30 PM to 2:30 PM, Life, Sunday' })).toHaveCount(1);
    await page.keyboard.press('Enter');
  };
  await move();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(event(page, 'Choir, 1:00 PM to 2:00 PM, Life')).toBeVisible();
  await move();
  await page.getByRole('button', { name: 'Only this day' }).click();
  await expect(event(page, 'Choir, 1:30 PM to 2:30 PM, Life')).toBeVisible();
  await expect(choir).toBeFocused();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(event(page, 'Choir, 1:00 PM to 2:00 PM, Life')).toBeVisible();
  await move();
  await page.getByRole('button', { name: 'Every time' }).click();
  await expect(event(page, 'Choir, 1:30 PM to 2:30 PM, Life')).toBeVisible();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await expect(event(page, 'Choir, 1:30 PM to 2:30 PM, Life')).toBeVisible();
});

test('the arrow keys do all that a finger does', async ({ page }) => {
  await openWeek(page, PLANS);
  await event(page, /^Slides/).focus();
  await page.keyboard.press('ArrowRight');
  await expect(shown(page, '3h life')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(event(page, 'Slides, 1:00 PM to 3:00 PM, Work')).toBeFocused();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.getByRole('heading', { name: 'Saturday' })).toBeVisible();
  await expect(event(page, /^Slides/)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(shown(page, 'Moved to Saturday')).toBeVisible();
  await expect(event(page, 'Slides, 1:00 PM to 3:15 PM, Work')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Saturday, December 26, 1 event' })).toHaveAttribute('aria-pressed', 'true');
});

test('a move that cannot be saved goes back', async ({ page }) => {
  await openWeek(page, PLANS);
  await breakStorage(page);
  await event(page, /^Slides/).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(shown(page, 'This could not be saved. Please try again.')).toBeVisible();
  await expect(event(page, 'Slides, 1:00 PM to 3:00 PM, Work')).toBeVisible();
});

test('a tap on an empty place adds something there, and the round button adds it anywhere', async ({ page }) => {
  await openWeek(page, PLANS);
  const { hour, box } = await middleOf(page, /^Slides/);
  await page.touchscreen.tap(320, box.y + hour * 0.2);
  await expect(page.getByRole('heading', { name: 'Add something' })).toBeVisible();
  await expect(page.getByLabel('From')).toHaveValue('13:00');
  await expect(page.getByLabel('To (optional)')).toHaveValue('14:00');
  await expect(page.getByRole('radio', { name: 'Life' })).toBeChecked();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Add something' }).click();
  await expect(page.getByLabel('From')).toHaveValue(/:00$/);
});

test('events of the iPhone do not move, and say so', async ({ page }) => {
  await openWeek(page, [...PLANS, `INSERT OR REPLACE INTO settings (key, value) VALUES ('phoneCalendars', '["a"]');`]);
  await page.evaluate((value) => localStorage.setItem('dev_calendar', JSON.stringify(value)), {
    allowed: true, answer: true, calendars: [{ id: 'a', name: 'Home' }],
    events: [{ id: '1', title: 'Dentist', calendarId: 'a', startDate: NOW.getTime() + 3_600_000, endDate: NOW.getTime() + 7_200_000 }],
  });
  await page.reload();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  const dentist = event(page, /^Dentist/);
  await expect(dentist).toContainText('read only');
  await dentist.focus();
  await page.keyboard.press('ArrowDown');
  await expect(event(page, 'Dentist, 10:41 AM to 11:41 AM, iPhone calendar')).toBeVisible();
  await dentist.click();
  await expect(shown(page, 'This is from your iPhone’s calendar. Change it there.')).toBeVisible();
});

const RATED = [...PLANS, addMeasure('sleep', 'Sleep', 'high', 1), addRating('sleep', '2026-12-22', 8)];
test('a day in the row says how it felt', async ({ page }) => {
  await openWeek(page, RATED);
  await expect(page.locator('.felt path')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Tuesday, December 22/ })).toHaveAccessibleDescription('0h work, 0h life, felt 8 of 10');
});
test('on a hard day it does not', async ({ page }) => {
  await openWeek(page, [...RATED, `INSERT INTO settings (key, value) VALUES ('supportDate', '"${DAY}"');`]);
  await expect(event(page, /^Slides/)).toBeVisible();
  await expect(page.locator('.felt path')).toHaveCount(0);
});

test('Balance says what is missing, and an idea from Life fills some of it', async ({ page }) => {
  await openWeek(page, [...FIGMA, addItem('pot', 'Throw a pottery bowl', 120)]);
  await expect(event(page, 'Add Throw a pottery bowl at 10:00 AM')).toBeVisible();
  await page.getByRole('button', { name: 'Balance' }).click();
  await expect(shown(page, '15% life')).toBeVisible();
  await expect(shown(page, 'This is below your goal.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'To reach 30%' })).toContainText('+9h more life');
  await page.getByRole('button', { name: /Throw a pottery bowl/ }).click();
  await expect(shown(page, '19% life')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(shown(page, '15% life')).toBeVisible();
  await page.getByRole('button', { name: 'Wednesday, 7h work, 0h life' }).click();
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
});

for (const width of [375, 440]) {
  test(`Week and Balance fit at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openWeek(page, [...FIGMA, ...PLANS, addEvent('o', 'Reading group', 'work', DAY, '13:30', '14:30'), addItem('pot', 'Throw a pottery bowl', 120)]);
    for (const name of ['Week', 'Balance']) {
      if (name === 'Balance') await page.getByRole('button', { name }).click();
      for (const size of ['200%', '100%']) {
        await page.evaluate((to) => (document.documentElement.style.fontSize = to), size);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} at ${size}`).toBeLessThanOrEqual(width);
      }
    }
  });
}
