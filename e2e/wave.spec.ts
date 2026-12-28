import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown } from './helpers.ts';
import { addEntry, change } from './saved.ts';

const PAGES = [
  addEntry('p1', '2026-12-01', 'Ran along the river before class.'), addEntry('p2', '2026-12-04', 'Walked to the market.'),
  addEntry('p3', '2026-12-07', 'Went running with Maya. The market again.'), addEntry('p4', '2026-12-12', 'Exhausted and stressed. Skipped the run, and cried.'),
  addEntry('p5', '2026-12-17', 'Dinner at home. Grandma told the Kyoto story again.'), addEntry('p6', '2026-12-03', 'Grandma told the Kyoto story on the phone.'),
  addEntry('p7', '2026-12-10', 'Wrote the Kyoto story down for Grandma.'), addEntry('bad', '2026-12-16', 'Words that were flagged', 'flagged'),
].join('\n');

async function open(page: Page, sql = PAGES) {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await expect(page.getByText('Question number 1?')).toBeVisible();
  await change(page, sql);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.locator('.wave')).toBeVisible();
}
const slider = (page: Page) => page.getByRole('slider', { name: 'How your writing sounds, day by day' });
const reading = (page: Page) => page.locator('.wave-day');
const written = (page: Page) => page.locator('.written').filter({ visible: true });
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).filter({ visible: true }).click();
/** The colors that were drawn, how many, and how often in a while. */
const drawn = (page: Page, wait = 400) =>
  page.evaluate(async (time) => {
    const canvas = document.querySelector<HTMLCanvasElement>('.wave-stage canvas')!;
    const gl = canvas.getContext('webgl')!;
    let [frames, sum] = [0, 0];
    const draw = gl.drawArrays.bind(gl);
    gl.drawArrays = (...all) => {
      draw(...all);
      frames++;
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      sum = pixels.filter((value, i) => i % 4 === 0 && value > 40).length;
    };
    await new Promise((done) => setTimeout(done, time));
    gl.drawArrays = draw;
    return { frames, filled: sum };
  }, wait);

test('the largest change has a name, and a tap on what it says opens the entry', async ({ page }) => {
  await open(page);
  await expect(page.locator('.wave-names button').first()).toHaveText('Dec 12much heavier');
  await expect(reading(page)).toContainText('Much heavier than the week before');
  await expect(reading(page)).toContainText('exhausted');
  expect((await drawn(page)).filled).toBeGreaterThan(500);
  await reading(page).click();
  await expect(written(page)).toContainText('Exhausted and stressed');
  await back(page);
  await expect(reading(page)).toContainText('Much heavier');
});

test('a mouse moves through time, scatters the grains and opens with a click', async ({ page }) => {
  await open(page);
  await page.locator('.wave').scrollIntoViewIfNeeded();
  const box = (await page.locator('.wave-stage').boundingBox())!;
  await page.mouse.move(box.x + box.width - 12, box.y + 120);
  await expect(reading(page)).toContainText('Dec 27');
  await page.mouse.move(box.x + 14, box.y + 120, { steps: 12 });
  await expect(reading(page)).toContainText('Your first page');
  await page.mouse.down();
  await page.mouse.up();
  await expect(written(page)).toContainText('Ran along the river');
});

test('with a finger, the first tap shows a day and the next one opens it', async ({ page }) => {
  await open(page);
  await page.locator('.wave').scrollIntoViewIfNeeded();
  const box = (await page.locator('.wave-stage').boundingBox())!;
  await page.touchscreen.tap(box.x + 14, box.y + 170);
  await expect(reading(page)).toContainText('Your first page');
  await page.touchscreen.tap(box.x + 14, box.y + 170);
  await expect(written(page)).toContainText('Ran along the river');
});

test('the keyboard and VoiceOver go from day to day, and the list has them all', async ({ page }) => {
  await open(page);
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'December 12, much heavier than the week before');
  await slider(page).press('End');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', /^December 27, /);
  await slider(page).press('Home');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'December 1, your first page');
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.locator('.wave-list li')).toHaveCount(8);
  await expect(shown(page, 'Words that were flagged').and(page.locator('.wave *'))).toHaveCount(0);
  await page.getByRole('button', { name: 'Wave', exact: true }).click();
  await expect(slider(page)).toHaveCount(1);
});

test('few pages make a calm wave that says it will grow', async ({ page }) => {
  await open(page, addEntry('one', '2026-12-20', 'Awful. I cried.'));
  await expect(page.getByText('This wave grows as you write.')).toBeVisible();
  await expect(page.locator('.wave-names button')).toHaveCount(0);
  await expect(page.locator('.wave')).not.toContainText('heavier');
});

test('there is no wave and no similar day on a day with the support card', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await change(page, `${PAGES} INSERT OR REPLACE INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.locator('.slip').first()).toBeVisible();
  await expect(page.locator('.wave')).toHaveCount(0);
  await page.locator('.slip', { hasText: 'Dinner at home' }).click();
  await expect(written(page)).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page.locator('.similar')).toHaveCount(0);
});

test('with reduced motion it stands still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.waitForTimeout(300);
  expect((await drawn(page)).frames).toBe(0);
  await slider(page).press('Home');
  await expect(reading(page)).toContainText('Your first page');
});

test('it is also drawn without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      return kind === 'webgl' ? null : get.call(this, kind, options);
    } as typeof get;
  });
  await open(page);
  const filled = () =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.wave-stage canvas')!;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      return data.filter((value, i) => i % 4 === 3 && value > 60).length;
    });
  await expect.poll(filled).toBeGreaterThan(1500);
});

test('it comes back after the phone took the graphics away', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const extension = document.querySelector<HTMLCanvasElement>('.wave-stage canvas')!.getContext('webgl')!.getExtension('WEBGL_lose_context')!;
    Object.assign(window, { extension });
    extension.loseContext();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => (window as unknown as { extension: WEBGL_lose_context }).extension.restoreContext());
  await expect.poll(async () => (await drawn(page, 200)).filled).toBeGreaterThan(500);
});

test('it also comes back when that happened while another tab was open', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.locator('.wave')).toBeHidden();
  await page.evaluate(() => {
    const extension = document.querySelector<HTMLCanvasElement>('.wave-stage canvas')!.getContext('webgl')!.getExtension('WEBGL_lose_context')!;
    Object.assign(window, { extension });
    extension.loseContext();
  });
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.locator('.wave')).toBeVisible();
  await page.evaluate(() => (window as unknown as { extension: WEBGL_lose_context }).extension.restoreContext());
  await expect.poll(async () => (await drawn(page, 200)).filled).toBeGreaterThan(500);
});

test('similar days are cards: a swipe shows the next one, and the shared words are lit in both', async ({ page }) => {
  await open(page);
  await page.locator('.slip', { hasText: 'Dinner at home' }).click();
  const similar = page.getByRole('region', { name: 'Similar days' });
  const front = similar.locator('li:not([inert])');
  await expect(similar.getByText('1 of 2')).toBeVisible();
  await expect(front.locator('mark').first()).toBeVisible();
  await expect(written(page).locator('mark')).toHaveText(['Grandma', 'Kyoto', 'story']);
  await expect(front).toContainText(/Both mention .*Kyoto/);
  const before = await front.innerText();

  const box = (await front.boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 62, { steps: 6 });
  await page.mouse.up();
  await expect(similar.getByText('2 of 2')).toBeVisible();
  expect(await front.innerText()).not.toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await similar.getByRole('button', { name: 'Next similar day' }).click();
  await expect(similar.getByText('1 of 2')).toBeVisible();
  // The arrow keys go on from card to card.
  await front.getByRole('button').press('ArrowRight');
  await expect(front.getByRole('button')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(similar.getByText('1 of 2')).toBeVisible();
  await front.getByRole('button').click();
  await expect(written(page)).not.toContainText('Dinner at home');
});

test('an entry like no other shows no similar days', async ({ page }) => {
  await open(page, `${PAGES} ${addEntry('solo', '2026-12-18', 'Pottery with Theo.')}`);
  await page.locator('.slip', { hasText: 'Pottery' }).click();
  await expect(page.getByRole('button', { name: 'Delete entry' }).filter({ visible: true })).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page.locator('.similar')).toHaveCount(0);
});

test('a word leads to every entry about it, and the last one deleted leaves a page that says so', async ({ page }) => {
  await open(page);
  await page.locator('.slip', { hasText: 'Went running' }).click();
  await written(page).getByRole('button', { name: 'running' }).click();
  await expect(page.getByRole('heading', { name: 'Running' })).toBeVisible();
  await expect(page.getByText('You wrote about it three times.')).toBeVisible();
  const rows = page.locator('.word-page li').filter({ visible: true });
  await expect(rows).toHaveCount(3);
  await expect(rows.last().locator('mark')).toHaveText('Ran');
  for (let left = 2; left >= 0; left--) {
    await rows.first().getByRole('button').click();
    await page.getByRole('button', { name: 'Delete entry' }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).filter({ visible: true }).click();
    await expect(rows).toHaveCount(left);
  }
  await expect(page.getByText('Nothing in your journal is about it any more.')).toBeVisible();
});
