import { expect, test, type Page } from '@playwright/test';
import initSqlJs from 'sql.js';
import { fakeServer, setUp, shown, stored } from './helpers.ts';

const TEXTS: [string, string, string, string?][] = [
  ['r1', '2026-12-01', 'Ran along the river before class. Cold hands.'],
  ['r2', '2026-12-05', 'Went running with Maya by the river. Soup after.'],
  ['r3', '2026-12-09', 'Didn’t run. It was far too cold.'],
  ['r4', '2026-12-15', 'Ran! Two miles, badly. The river was frozen.'],
  ['bad', '2026-12-16', 'A run that was flagged', 'flagged'],
  ['k1', '2026-12-03', 'Grandma told the Kyoto story on the phone.'],
  ['k2', '2026-12-17', 'Dinner at home. Grandma told the Kyoto story again.'],
  ['other', '2026-12-18', 'Pottery with Theo.'],
];
const RATED = [['2026-12-01', 8], ['2026-12-05', 9], ['2026-12-09', 2]] as const;
const SQL_TEXT = [
  ...TEXTS.map(([id, date, text, check = 'settled']) =>
    `INSERT INTO entries (id, text, date, created_at, updated_at, question_id, tags, ai_check) VALUES ('${id}', '${text}', '${date}', '${date}T15:00:00.000Z', '${date}T15:00:00.000Z', NULL, '[]', '${check}');`),
  `INSERT OR IGNORE INTO measures (id, name, low, high, better, slot, hidden, created_at) VALUES ('sleep', 'Sleep', 'Wide awake', 'Slept deeply', 'high', 1, 0, '2026-12-01T12:00:00.000Z');`,
  ...RATED.map(([date, value]) => `INSERT INTO ratings (measure_id, date, value, updated_at) VALUES ('sleep', '${date}', ${value}, '${date}T15:00:00.000Z');`),
].join('\n');

/** Changes the saved database behind the app's back, and starts the app again. */
async function change(page: Page, sql: string) {
  await stored(page);
  const bytes = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const open = indexedDB.open('insight');
        open.onsuccess = () => {
          const read = open.result.transaction('files').objectStore('files').get('db');
          read.onsuccess = () => (open.result.close(), resolve([...(read.result as Uint8Array)]));
        };
      }),
  );
  const SQL = await initSqlJs();
  const db = new SQL.Database(new Uint8Array(bytes));
  db.exec(sql);
  await page.evaluate(
    (next) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('insight');
        open.onsuccess = () => {
          const turn = open.result.transaction('files', 'readwrite');
          turn.objectStore('files').put(new Uint8Array(next), 'db');
          turn.oncomplete = () => (open.result.close(), resolve());
        };
      }),
    [...db.export()],
  );
  await page.reload();
}

async function openEntry(page: Page, text: string, sql = SQL_TEXT) {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await change(page, sql);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  const all = page.getByRole('button', { name: /^See all|^All/ });
  if (await all.count()) await all.first().click();
  await page.getByRole('button', { name: new RegExp(text) }).first().click();
  await expect(page.locator('.written').filter({ visible: true })).toContainText(text);
}

const slips = (page: Page) => page.locator('.word-page .thread-slip').filter({ visible: true });
const pinAt = (page: Page, n: number) =>
  page.locator('.word-page .thread-pin').filter({ visible: true }).nth(n).evaluate((pin) => (pin as HTMLElement).offsetLeft + (pin as HTMLElement).offsetWidth / 2);

async function followRun(page: Page) {
  await openEntry(page, 'Ran! Two miles');
  await page.locator('.written').getByRole('button', { name: 'Ran', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You wrote about running four times.' })).toBeVisible();
}

test('a word in an entry leads to everything written about it, without flagged pages', async ({ page }) => {
  await followRun(page);
  await expect(page.getByText('Dec 1 to Dec 15')).toBeVisible();
  await expect(slips(page)).toHaveCount(4);
  await expect(slips(page).nth(0)).toContainText('Ran along the river before class.');
  await expect(slips(page).nth(2)).toContainText('not this time');
  await expect(slips(page).nth(3).locator('u')).toHaveText('Ran');
  // One thread from each slip to the next, and to the invitation.
  await expect(page.locator('.word-page .thread-line .line')).toHaveCount(4);
  await slips(page).nth(0).click();
  await expect(page.locator('.written').filter({ visible: true })).toContainText('Ran along the river');
});

test('with a measure, each pin sits at that day’s number', async ({ page }) => {
  await followRun(page);
  await page.getByRole('button', { name: 'Sleep', exact: true }).click();
  await expect(shown(page, /Each pin sits at that day’s number for sleep.*Empty pins were not rated/)).toBeVisible();
  await expect(slips(page).nth(2)).toHaveAccessibleName(/Sleep 2 of 10/);
  await expect(slips(page).nth(3)).toHaveAccessibleName(/Sleep not rated/);
  const [eight, nine, two] = [await pinAt(page, 0), await pinAt(page, 1), await pinAt(page, 2)];
  expect(nine).toBeGreaterThan(eight);
  expect(eight).toBeGreaterThan(two + 100);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a slip that is pulled moves with the thread, springs back, and does not open', async ({ page }) => {
  await followRun(page);
  const slip = slips(page).nth(0);
  await page.clock.runFor(3000);
  const box = (await slip.boundingBox())!;
  const line = page.locator('.word-page .thread-line .line').first();
  const before = await line.getAttribute('d');
  await page.mouse.move(box.x + 60, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 60, { steps: 5 });
  await page.clock.runFor(200);
  expect((await slip.boundingBox())!.x).toBeGreaterThan(box.x + 40);
  expect(await line.getAttribute('d')).not.toBe(before);
  await page.mouse.up();
  await page.clock.runFor(4000);
  expect((await slip.boundingBox())!.x).toBeCloseTo(box.x, 0);
  await expect(page.getByRole('heading', { name: /You wrote about running/ })).toBeVisible();
  // And nothing is drawn any more.
  const still = await line.getAttribute('d');
  await page.clock.runFor(1000);
  expect(await line.getAttribute('d')).toBe(still);
});

test('it ends with an invitation to write', async ({ page }) => {
  await followRun(page);
  await page.getByRole('button', { name: 'Write', exact: true }).filter({ visible: true }).click();
  await expect(shown(page, 'About running')).toBeVisible();
  await page.getByLabel('Your entry').fill('Ran before breakfast.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'You wrote about running five times.' })).toBeVisible();
});

test('an entry shows the earlier one it echoes, and one like no other shows none', async ({ page }) => {
  await openEntry(page, 'Dinner at home');
  const echo = page.getByRole('region', { name: 'You were here before' });
  await expect(echo.getByRole('button').first()).toContainText('Dec 3');
  await echo.getByRole('button').first().click();
  await expect(page.locator('.written').filter({ visible: true })).toContainText('on the phone');
  await page.getByRole('button', { name: 'Back' }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Back' }).filter({ visible: true }).click();
  await page.getByRole('button', { name: /Pottery with Theo/ }).first().click();
  await expect(page.getByRole('button', { name: 'Delete entry' }).filter({ visible: true })).toBeVisible();
  await expect(page.locator('.echoes').filter({ visible: true })).toHaveCount(0);
});

test('on a day with the support card, no old page comes up', async ({ page }) => {
  await openEntry(page, 'Ran! Two miles', `${SQL_TEXT} INSERT OR REPLACE INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`);
  await expect(page.locator('.written').getByRole('button', { name: 'Ran', exact: true })).toBeVisible();
  await expect(page.locator('.echoes')).toHaveCount(0);
});

test('with reduced motion, everything hangs still at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await followRun(page);
  const line = page.locator('.word-page .thread-line .line').first();
  const before = await line.getAttribute('d');
  expect(before).toMatch(/^M/);
  await page.mouse.wheel(0, 300);
  await page.clock.runFor(500);
  expect(await line.getAttribute('d')).toBe(before);
});

test('with text twice as large, a slip has the whole width and the thread goes behind it', async ({ page }) => {
  await followRun(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const [slip, thread] = [slips(page).first(), page.locator('.word-page .thread')];
  await expect.poll(() => slip.evaluate((one) => (one as HTMLElement).offsetWidth)).toBe(await thread.evaluate((one) => (one as HTMLElement).offsetWidth));
  await expect(page.locator('.word-page .thread-line')).toHaveCSS('z-index', '-1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a theme that is edited away leaves a thread that says so', async ({ page }) => {
  await openEntry(page, 'Pottery with Theo', `${SQL_TEXT} UPDATE entries SET text = 'Nothing much.' WHERE id IN ('r1', 'r2');`);
  await page.getByRole('button', { name: 'Back' }).filter({ visible: true }).click();
  await page.getByRole('button', { name: /Ran! Two miles/ }).first().click();
  // Two are too few to be a theme, so nothing leads there any more.
  await expect(page.getByRole('button', { name: 'Delete entry' }).filter({ visible: true })).toBeVisible();
  await expect(page.locator('.written').filter({ visible: true }).getByRole('button', { name: 'Ran' })).toHaveCount(0);
});

test('the last slip deleted from its thread leaves no slip behind', async ({ page }) => {
  await followRun(page);
  for (let left = 3; left >= 0; left--) {
    await slips(page).last().click();
    await page.getByRole('button', { name: 'Delete entry' }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).filter({ visible: true }).click();
    await expect(slips(page)).toHaveCount(left);
  }
  await expect(page.getByRole('heading', { name: 'Nothing is tied to this thread any more.' })).toBeVisible();
});
