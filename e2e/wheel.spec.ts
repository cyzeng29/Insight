import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp } from './helpers.ts';

type Place = [x: number, y: number];

/** Real touches. Places are in the units of the dial, from its middle. */
async function fingers(page: Page) {
  const box = (await page.locator('.wheel').boundingBox())!;
  const unit = box.width / 353;
  const chrome = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', places: Place[]) =>
    chrome.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: places.map(([x, y], id) => ({ id, x: box.x + box.width / 2 + x * unit, y: box.y + box.height / 2 + y * unit })),
    });
  return {
    send,
    async drag(places: Place[], rest = 150) {
      await send('touchStart', [places[0]!]);
      for (const place of places.slice(1)) {
        await send('touchMove', [place]);
        await page.waitForTimeout(12);
      }
      // A finger that rests before it lets go does not throw the wheel.
      await page.waitForTimeout(rest);
      await send('touchEnd', []);
    },
    async tap(place: Place) {
      await send('touchStart', [place]);
      await send('touchEnd', []);
    },
  };
}

/** Where a time is on the untouched dial. */
const on = (minutes: number, radius = 118): Place => {
  const angle = (minutes / 1440) * 2 * Math.PI;
  return [radius * Math.sin(angle), -radius * Math.cos(angle)];
};
/** A path along the ring. */
const along = (from: number, to: number): Place[] => Array.from({ length: 31 }, (_, i) => on(from + ((to - from) * i) / 30));

const wheel = (page: Page) => page.getByRole('slider', { name: 'Turn the day' });
const says = (page: Page, text: string | RegExp) => expect(wheel(page)).toHaveAttribute('aria-valuetext', text);
/** The untouched dial. It is hidden while the wheel is turned. */
const dial = (page: Page) => page.getByRole('img', { name: /^Now 9:41 AM/ });

async function add(page: Page, title: string, from: string, to: string, day?: string) {
  await page.getByRole('button', { name: 'Add something', exact: true }).click();
  await page.getByLabel('What').fill(title);
  if (day) await page.getByLabel('Day', { exact: true }).fill(day);
  await page.getByLabel('From').fill(from);
  await page.getByLabel('To (optional)').fill(to);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
}

test.beforeEach(async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
});

test('dragging the ring turns the day under the finger, and there is a way back to now', async ({ page }) => {
  await add(page, 'Study', '15:00', '16:30');
  await expect(dial(page)).toBeVisible();
  await says(page, 'Now, 9:41 AM. Free until 3:00.');
  const { drag } = await fingers(page);
  // Four hours back along the ring brings 1:41 PM under the pointer. It settles on a quarter of an hour.
  await drag(along(600, 360));
  await says(page, 'Today, 1:45 PM. Free until 3:00.');
  await expect(dial(page)).toBeHidden();
  await expect(page.locator('.wheel-center')).toContainText('Today1:45PMFree until 3:00');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(dial(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to now' })).toHaveCount(0);
  await says(page, 'Now, 9:41 AM. Free until 3:00.');

  // A tap in the middle goes back too.
  await drag(along(600, 360));
  await says(page, /1:45 PM/);
  await (await fingers(page)).tap([0, 0]);
  await expect(dial(page)).toBeVisible();
});

test('a thrown wheel keeps turning, slows down and stops on a quarter of an hour', async ({ page }) => {
  const { drag } = await fingers(page);
  await drag(along(600, 480), 0);
  // The finger itself went two hours, to 11:41 AM.
  await says(page, /^Today, (1[2]|[1-9]):(00|15|30|45) PM/);
  const text = await wheel(page).getAttribute('aria-valuetext');
  await page.waitForTimeout(400);
  await says(page, text!);
});

test('turning past midnight goes on into tomorrow, and back into yesterday', async ({ page }) => {
  await add(page, 'Early run', '06:00', '07:00', '2026-12-28');
  const { drag } = await fingers(page);
  await drag(along(1200, 420));
  await drag(along(1200, 760));
  await says(page, /^Tomorrow · Dec 28, 6:00 AM\. Early run until 7:00\.$/);
  await expect(page.locator('.wheel-day')).toHaveText('Mon · Dec 28');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(dial(page)).toBeVisible();
  await drag(along(600, 1260));
  await says(page, /^Yesterday · Dec 26, 10:45 PM/);
});

test('two fingers zoom to the time between them, and out again', async ({ page }) => {
  const { send } = await fingers(page);
  const [x, y] = on(18 * 60);
  const pinch = async (from: number, to: number) => {
    await send('touchStart', [[x, y - from]]);
    await send('touchStart', [[x, y - from], [x, y + from]]);
    for (let i = 1; i <= 12; i++) {
      const apart = from + ((to - from) * i) / 12;
      await send('touchMove', [[x, y - apart], [x, y + apart]]);
      await page.waitForTimeout(12);
    }
    await send('touchEnd', []);
  };
  await pinch(20, 90);
  await says(page, /^Today, 6:00 PM/);
  await expect(page.getByRole('button', { name: 'Evening' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Show the whole day' })).toBeVisible();
  await pinch(90, 15);
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await says(page, /^Today, 6:00 PM/);
});

test('close up, a swipe along the arc spins it, and free time can be filled', async ({ page }) => {
  await page.getByRole('button', { name: 'Afternoon' }).click();
  await says(page, /^Today, 2:30 PM/);
  await page.getByRole('button', { name: 'Afternoon' }).click();
  const { drag } = await fingers(page);
  await drag(Array.from({ length: 21 }, (_, i): Place => [80 - i * 8, 0]));
  await says(page, /^Today, [34]:[0-5][05] PM/);
  const [, hour, minute] = (await wheel(page).getAttribute('aria-valuetext'))!.match(/(\d+):(\d+) PM/)!;
  await page.getByRole('button', { name: 'Add something here' }).click();
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2026-12-27');
  await expect(page.getByLabel('From')).toHaveValue(`${Number(hour) + 12}:${minute}`);
  await page.getByLabel('What').fill('Pottery');
  await page.getByRole('button', { name: 'Save' }).click();
  // The wheel is where it was, and the new event is on it.
  await says(page, new RegExp(`^Today, ${hour}:${minute} PM\\. Pottery\\.`));
  await page.getByRole('button', { name: 'Open Pottery' }).click();
  await expect(page.getByLabel('What')).toHaveValue('Pottery');
});

test('a tap on an event looks closer, and the next one opens it', async ({ page }) => {
  await add(page, 'Study', '15:00', '16:30');
  const { tap } = await fingers(page);
  await tap(on(15.75 * 60));
  await says(page, 'Today, 3:45 PM. Study until 4:30.');
  await expect(page.getByRole('button', { name: 'Open Study' })).toBeVisible();
  await tap([0, 0]);
  await expect(page.getByRole('heading', { name: 'Change event' })).toBeVisible();
});

test('two taps on free time zoom in there, and two more zoom out', async ({ page }) => {
  const { tap } = await fingers(page);
  await tap(on(20 * 60));
  await tap(on(20 * 60));
  await says(page, /^Today, 8:00 PM/);
  await expect(page.getByRole('button', { name: 'Show the whole day' })).toBeVisible();
  await page.waitForTimeout(400);
  await tap([0, 0]);
  await tap([0, 0]);
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
});

test('the page still scrolls from the middle of the dial and from beside the ring, but not from the ring', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 500 });
  const swipe = async (x: number, y: number) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const { send } = await fingers(page);
    await send('touchStart', [[x, y]]);
    for (let i = 1; i <= 12; i++) {
      await send('touchMove', [[x, y - i * 8]]);
      await page.waitForTimeout(12);
    }
    await page.waitForTimeout(150);
    await send('touchEnd', []);
    return page.evaluate(() => window.scrollY);
  };
  expect(await swipe(10, 20)).toBeGreaterThan(50);
  await expect(dial(page)).toBeVisible();
  expect(await swipe(-170, 60)).toBeGreaterThan(50);
  await expect(dial(page)).toBeVisible();
  expect(await swipe(118, 40)).toBe(0);
  await expect(dial(page)).toBeHidden();
  // Close up, the words above the arc scroll the page as well.
  await page.getByRole('button', { name: 'Evening' }).click();
  await says(page, /^Today, 7:30 PM/);
  expect(await swipe(-60, -110)).toBeGreaterThan(50);
  await says(page, /^Today, 7:30 PM/);
});

test('a touch that the phone takes away leaves the wheel on a step', async ({ page }) => {
  const { send } = await fingers(page);
  const path = along(600, 480);
  await send('touchStart', [path[0]!]);
  for (const place of path.slice(1)) await send('touchMove', [place]);
  await send('touchCancel', []);
  await says(page, 'Today, 11:45 AM. Nothing planned.');
});

test('the keyboard turns, zooms and goes back', async ({ page }) => {
  await wheel(page).focus();
  await page.keyboard.press('ArrowRight');
  await says(page, /^Today, 9:45 AM/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await says(page, /^Today, 10:15 AM/);
  await page.keyboard.press('+');
  await expect(page.getByRole('button', { name: 'Show the whole day' })).toBeVisible();
  await page.keyboard.press('-');
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dial(page)).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await says(page, /^Today, 9:30 AM/);
});

test('with reduced motion the wheel stops at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Evening' }).click();
  await says(page, /^Today, 7:30 PM/);
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(dial(page)).toBeVisible();
  const { drag } = await fingers(page);
  await drag(along(600, 480), 0);
  await says(page, /^Today, 11:45 AM/);
});

test('the ring stays whole at every turn', async ({ page }) => {
  const { send } = await fingers(page);
  await send('touchStart', [on(600)]);
  for (let turn = 1; turn <= 60; turn++) {
    await send('touchMove', [on(600 - turn * 17)]);
    await page.waitForTimeout(20);
    // Looks at the ring all the way round, for a place where nothing is drawn.
    const gaps = await page.locator('.wheel canvas').evaluate((face: HTMLCanvasElement) => {
      const pen = face.getContext('2d')!;
      const unit = (face.width / face.clientWidth) * (face.parentElement!.clientWidth / 353);
      return Array.from({ length: 72 }, (_, i) => (i / 36) * Math.PI).filter(
        (angle) => pen.getImageData(face.width / 2 + 118 * unit * Math.sin(angle), face.height / 2 - 118 * unit * Math.cos(angle), 1, 1).data[3] === 0,
      ).length;
    });
    expect(gaps, `after ${turn} moves`).toBe(0);
  }
  await send('touchEnd', []);
});

test('nothing is drawn while the wheel stands still', async ({ page }) => {
  await page.evaluate(() => {
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    Object.assign(window, { drawn: 0 });
    CanvasRenderingContext2D.prototype.clearRect = function (...box) {
      (window as unknown as { drawn: number }).drawn++;
      return clear.apply(this, box);
    };
  });
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn);
  await page.getByRole('button', { name: 'Evening' }).click();
  await says(page, /^Today, 7:30 PM/);
  await page.waitForTimeout(400);
  const before = await drawn();
  expect(before).toBeGreaterThan(5);
  await page.waitForTimeout(500);
  expect(await drawn()).toBe(before);
});

for (const width of [375, 440]) {
  test(`the wheel fits at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.getByRole('button', { name: 'Evening' }).click();
    await expect(page.getByRole('button', { name: 'Add something here' })).toBeVisible();
    for (const size of ['200%', '100%']) {
      await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), size).toBeLessThanOrEqual(width);
    }
  });
}
