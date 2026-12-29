import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, setUp, still, write } from './helpers.ts';

type Place = [x: number, y: number];

/** Real touches. Places are in the units of the dial, from its middle. */
async function fingers(page: Page) {
  await still(page);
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

const sees = (page: Page, level: 'hours' | 'day' | 'week' | 'season') => expect(page.locator('.wheel')).toHaveAttribute('data-level', level);
const level = (page: Page, name: 'Hours' | 'Day' | 'Week' | 'Season') => page.getByRole('group', { name: 'How much to see' }).getByRole('button', { name: name === 'Week' ? 'Week, as rows' : name, exact: true }).click();
/** The periods of the day are offered once the wheel is close. */
async function closer(page: Page, period: string) {
  if ((await page.locator('.wheel').getAttribute('data-level')) !== 'hours') await level(page, 'Hours');
  await page.getByRole('button', { name: period }).click();
}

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
  const { send } = await fingers(page);
  // The clock of the page only goes on when the test says so. A slow machine would turn the throw into a slow drag.
  await page.clock.pauseAt(new Date('2026-12-27T09:41:30-05:00'));
  // The finger itself goes two hours, to 11:41 AM, and lifts without a rest.
  const [first, ...path] = along(600, 480);
  await send('touchStart', [first!]);
  for (const place of path) {
    await send('touchMove', [place]);
    await page.clock.runFor(12);
  }
  await send('touchEnd', []);
  /** Minutes after midnight, as the middle of the wheel shows them. */
  const time = async () => {
    const [, hour, minute, half] = (await page.locator('.wheel-center .dial-now').innerText()).match(/(\d+):(\d+)\s*([AP]M)/)!;
    return (Number(hour) % 12) * 60 + Number(minute) + (half === 'PM' ? 720 : 0);
  };
  const seen = [11 * 60 + 41];
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(200);
    seen.push(await time());
  }
  const steps = seen.slice(1).map((one, i) => one - seen[i]!);
  expect(steps.at(-1), String(seen)).toBeGreaterThan(0);
  for (let i = 1; i < steps.length; i++) expect(steps[i], String(seen)).toBeLessThan(steps[i - 1]!);
  await page.clock.runFor(2000);
  await says(page, /^Today, (1[2]|[1-9]):(00|15|30|45) PM/);
  const text = await wheel(page).getAttribute('aria-valuetext');
  await page.clock.runFor(400);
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
  await sees(page, 'hours');
  await pinch(90, 15);
  await sees(page, 'day');
  await says(page, /^Today, 6:00 PM/);
});

test('close up, a swipe along the arc spins it, and free time can be filled', async ({ page }) => {
  await closer(page, 'Afternoon');
  await says(page, /^Today, 2:30 PM/);
  await closer(page, 'Afternoon');
  const { drag } = await fingers(page);
  await drag(Array.from({ length: 21 }, (_, i): Place => [80 - i * 8, 0]));
  await says(page, /^Today, [34]:[0-5][05] PM/);
  const [, hour, minute] = (await wheel(page).getAttribute('aria-valuetext'))!.match(/(\d+):(\d+) PM/)!;
  await page.getByRole('button', { name: 'Add something here' }).click();
  await page.getByRole('button', { name: 'Something else' }).click();
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2026-12-27');
  await expect(page.getByLabel('From')).toHaveValue(`${Number(hour) + 12}:${minute}`);
  await page.getByLabel('What').fill('Pottery');
  await page.getByRole('button', { name: 'Save' }).click();
  // The wheel is where it was, and the new event is on it.
  await says(page, new RegExp(`^Today, ${hour}:${minute} PM\\. Pottery`));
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
  await sees(page, 'hours');
  await page.waitForTimeout(400);
  await tap([0, 0]);
  await tap([0, 0]);
  await sees(page, 'day');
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
  await closer(page, 'Evening');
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
  await sees(page, 'hours');
  await page.keyboard.press('-');
  await sees(page, 'day');
  await page.keyboard.press('Escape');
  await expect(dial(page)).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await says(page, /^Today, 9:30 AM/);
});

test('with reduced motion the wheel stops at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await closer(page, 'Evening');
  await says(page, /^Today, 7:30 PM/);
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(dial(page)).toBeVisible();
  const { drag } = await fingers(page);
  await drag(along(600, 480), 0);
  await says(page, /^Today, 11:45 AM/);
});

test('the ring stays whole at every turn', async ({ page }) => {
  // The solid ring can only be read back when its picture is kept.
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: object) {
      return get.call(this, kind, { ...options, ...(kind === 'webgl' && { preserveDrawingBuffer: true }) });
    } as typeof get;
  });
  await page.reload();
  await expect(dial(page)).toBeVisible();
  const { send } = await fingers(page);
  await send('touchStart', [on(600)]);
  for (let turn = 1; turn <= 60; turn++) {
    await send('touchMove', [on(600 - turn * 17)]);
    await page.waitForTimeout(20);
    // Looks at the ring all the way round, for a place where nothing is drawn.
    const gaps = await page.locator('.wheel-body').evaluate((ring: HTMLCanvasElement) => {
      const face = Object.assign(document.createElement('canvas'), { width: ring.width, height: ring.height });
      const pen = face.getContext('2d')!;
      pen.drawImage(ring, 0, 0);
      const unit = (ring.width / ring.clientWidth) * (ring.parentElement!.clientWidth / 353);
      return Array.from({ length: 72 }, (_, i) => (i / 36) * Math.PI).filter(
        (angle) => pen.getImageData(face.width / 2 + 118 * unit * Math.sin(angle), face.height / 2 - 118 * unit * Math.cos(angle), 1, 1).data[3] === 0,
      ).length;
    });
    expect(gaps, `after ${turn} moves`).toBe(0);
  }
  await send('touchEnd', []);
});

async function writeToday(page: Page, text: string) {
  await openWriting(page);
  await write(page, text);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
}

test('a day in the past shows what it left behind, and now brings the cards of today back', async ({ page }) => {
  await writeToday(page, 'Walked home the long way.');
  await page.clock.setFixedTime(new Date('2026-12-28T09:41:00-05:00'));
  await page.reload();
  const question = page.getByRole('region', { name: 'Question of the day' });
  await expect(question).toBeVisible();
  const { drag } = await fingers(page);
  await page.clock.resume();
  await drag(along(300, 960));
  await drag(along(300, 1020));
  await says(page, /^Yesterday/);
  const slip = page.getByRole('region', { name: 'The day on the wheel' });
  await expect(slip).toContainText('Yesterday · Dec 27');
  await expect(slip).toContainText('Walked home the long way.');
  await expect(slip).toContainText('written at 9:41 AM');
  await expect(question).toBeHidden();
  await slip.getByRole('button', { name: 'Rate this day' }).click();
  await expect(page.getByRole('heading', { name: 'Rate yesterday' })).toBeVisible();
  await page.getByRole('slider', { name: 'Sleep' }).focus();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(slip.getByRole('button', { name: 'Ratings: Sleep 10' })).toBeVisible();
  await slip.getByRole('button', { name: /Walked home/ }).click();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // With a rating there is a season, and its rings lead back in.
  await level(page, 'Season');
  await says(page, 'Yesterday · Dec 27. Sleep: 10. You wrote.');
  await wheel(page).focus();
  await page.keyboard.press('ArrowRight');
  await says(page, 'Today. Sleep: not rated.');
  await page.keyboard.press('+');
  await sees(page, 'week');
  await level(page, 'Day');
  await expect(slip).toHaveCount(0);
  await expect(question).toBeVisible();
});

test('a day to come shows what is planned', async ({ page }) => {
  await add(page, 'Early run', '06:00', '07:00', '2026-12-28');
  const top = () => page.locator('.wheel').evaluate((one) => one.getBoundingClientRect().top);
  await still(page);
  const before = await top();
  const { drag } = await fingers(page);
  await drag(along(1200, 420));
  await drag(along(1200, 700));
  const slip = page.getByRole('region', { name: 'The day on the wheel' });
  await expect(slip).toContainText('Tomorrow · Dec 28');
  expect(await top()).toBe(before);
  await slip.getByRole('button', { name: /Early run/ }).click();
  await expect(page.getByLabel('What')).toHaveValue('Early run');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(slip).toHaveCount(0);
  await expect(dial(page)).toBeVisible();
});

test('two fingers together lead from the day to its week, and a row leads into its day', async ({ page }) => {
  await add(page, 'Study', '15:00', '16:30');
  const { send } = await fingers(page);
  const squeeze = async (from: number, to: number) => {
    await send('touchStart', [[0, -from], [0, from]]);
    for (let i = 1; i <= 12; i++) {
      const apart = from + ((to - from) * i) / 12;
      await send('touchMove', [[0, -apart], [0, apart]]);
      await page.waitForTimeout(12);
    }
    await send('touchEnd', []);
  };
  await squeeze(110, 40);
  await sees(page, 'week');
  await says(page, 'Today. You wrote. This week: 1 h 30 min work, 0 min life.');
  const row = (name: RegExp) => page.locator('.wheel-week').getByRole('button', { name });
  await expect(page.locator('.strip-row')).toHaveCount(7);
  await expect(row(/^Sunday, December 27\. Study, work, 3:00 PM to 4:30 PM\./)).toBeVisible();
  await still(page);
  await row(/^Thursday, December 24/).tap();
  await sees(page, 'day');
  await says(page, /^Thu · Dec 24, 9:41 AM/);
  await expect(page.getByRole('region', { name: 'The day on the wheel' })).toContainText('No page from this day.');
  await level(page, 'Week');
  await says(page, /^Thu · Dec 24\. This week/);
  await expect(row(/^Thursday/)).toHaveAttribute('data-here');
  await page.getByRole('button', { name: 'Previous week' }).click();
  await says(page, /^Thu · Dec 17\. Last week/);
  await expect(row(/^Thursday, December 17/)).toBeVisible();
  // To the side is the next week, up and down the page scrolls.
  await page.evaluate(() => window.scrollTo(0, 0));
  await still(page);
  await send('touchStart', [[90, 40]]);
  for (let i = 1; i <= 10; i++) {
    await send('touchMove', [[90 - i * 14, 40]]);
    await page.waitForTimeout(12);
  }
  await send('touchEnd', []);
  await says(page, /^Thu · Dec 24\. This week/);
  await sees(page, 'week');
  await still(page);
  // Two fingers on the rows lead back into the day.
  await squeeze(30, 120);
  await sees(page, 'day');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(dial(page)).toBeVisible();
});

test('while the support card shows, the wheel brings nothing back', async ({ page }) => {
  await openWriting(page);
  await write(page, 'I want to kill myself.');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Support' }).last()).toBeVisible();
  const { drag } = await fingers(page);
  await drag(along(300, 960));
  await says(page, /^Yesterday/);
  await expect(page.getByRole('region', { name: 'The day on the wheel' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Support' }).last()).toBeVisible();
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
  await closer(page, 'Evening');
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
    await closer(page, 'Evening');
    await expect(page.getByRole('button', { name: 'Add something here' })).toBeVisible();
    for (const size of ['200%', '100%']) {
      await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), size).toBeLessThanOrEqual(width);
    }
  });
}

test('with text twice as large, the button below the arc keeps all of its words', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await closer(page, 'Evening');
  const button = page.getByRole('button', { name: 'Add something here' });
  await expect(button).toBeVisible();
  expect(await button.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0);
});

test('on a hard day, support comes first on Today, and nothing is counted or asked', async ({ page }) => {
  await openWriting(page);
  await write(page, 'I want to kill myself.');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const call = page.getByRole('link', { name: 'call 988' }).last();
  await expect(call).toBeVisible();
  // At the top of the page, and all of it above the dock.
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const [line, dock, wheelBox] = await Promise.all([call, page.locator('.dock').last(), page.locator('.wheel')].map((one) => one.boundingBox()));
  expect(line!.y + line!.height).toBeLessThan(dock!.y);
  expect(line!.y).toBeLessThan(wheelBox!.y);
  await expect(page.getByRole('heading', { name: /Colin/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: /Check-in|Looking back|Question of the day|An idea/ })).toHaveCount(0);
});

test('close up at the present, the wheel goes along with the minutes and offers no way back', async ({ page }) => {
  await level(page, 'Hours');
  await says(page, /^Now, 9:41 AM/);
  await page.waitForTimeout(400);
  await page.clock.runFor(120_000);
  await says(page, /^Now, 9:4[3-4] AM/);
  await expect(page.getByRole('button', { name: 'Back to now' })).toHaveCount(0);
});

test('a minute that passes on the way back to now does not leave the wheel behind', async ({ page }) => {
  await level(page, 'Hours');
  await wheel(page).press('ArrowRight');
  await says(page, /9:45 AM/);
  await page.clock.setFixedTime(new Date('2026-12-27T09:45:00-05:00'));
  await page.clock.runFor(21_000);
  await wheel(page).press('ArrowRight');
  await says(page, /10:00 AM/);
  // The next minute is seen during the turn.
  await page.clock.setFixedTime(new Date('2026-12-27T09:46:30-05:00'));
  await page.getByRole('button', { name: 'Back to now' }).click();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.clock.runFor(3000);
  await expect(page.getByRole('img', { name: /^Now 9:46 AM/ })).toBeVisible();
  await expect(page.locator('.wheel')).not.toHaveAttribute('data-awake');
});

test('a new touch starts fresh when the end of the last one was lost', async ({ page }) => {
  const { drag } = await fingers(page);
  // Two fingers that never said goodbye.
  await page.locator('.wheel').evaluate((element) => {
    const box = element.getBoundingClientRect();
    for (const [pointerId, x] of [[90, -40], [91, 40]] as const) {
      element.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true, pointerId, isPrimary: pointerId === 90, pointerType: 'touch', clientX: box.x + box.width / 2 + x, clientY: box.y + box.height / 2,
        }),
      );
    }
  });
  await drag(along(581, 341));
  await says(page, /^Today, 1:4[05] PM/);
  await sees(page, 'day');
});

test('coming back from another tab, the wheel stands on now, and from a page it stays', async ({ page }) => {
  await closer(page, 'Evening');
  await says(page, /7:30 PM/);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await says(page, /7:30 PM/);
  await level(page, 'Day');
  await wheel(page).press('ArrowLeft');
  await expect(page.getByRole('button', { name: 'Back to now' })).toBeVisible();
  const dock = page.locator('.dock');
  await dock.getByRole('button', { name: 'Life' }).click();
  // In the same moment as the tap, before anything is shown.
  const untouched = await dock.getByRole('button', { name: 'Today' }).evaluate(async (button: HTMLElement) => {
    button.click();
    await new Promise(requestAnimationFrame);
    return !document.querySelector('.wheel')!.hasAttribute('data-awake');
  });
  expect(untouched).toBe(true);
  await says(page, /^Now, 9:41 AM/);
  await expect(page.getByRole('button', { name: 'Back to now' })).toHaveCount(0);
});
