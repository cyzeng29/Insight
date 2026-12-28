import { expect, test, type Page } from '@playwright/test';
import { breakStorage, doubleTap, fakeServer, openWriting, setUp, shown, write } from './helpers.ts';

const dust = (page: Page) => page.locator('canvas.dust');
/** On the first day it is only a picture, and leads nowhere yet. */
const strand = (page: Page) => page.locator('.sky-link');
/** The newest moon on the strand. */
const newest = (page: Page) => page.locator('.sky-link [data-moon]').last();

async function start(page: Page) {
  const server = await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  return server;
}

test('a saved page turns to dust, and the dust to a moon on the strand', async ({ page }) => {
  await start(page);
  await openWriting(page);
  await write(page, 'Walked home the long way.');
  await expect(dust(page)).toHaveCount(2);
  // The journal is there already, with the entry in it.
  await expect(page.locator('.slip-text').first()).toHaveText('Walked home the long way.');
  await expect(newest(page)).toHaveClass('is-coming');
  await expect(dust(page)).toHaveCount(0);
  await expect(newest(page)).toHaveCSS('opacity', '1');
  await expect(strand(page)).toBeInViewport();
});

test('the page that crumbles looks like the page that was written on', async ({ page }) => {
  await start(page);
  await openWriting(page);
  await page.getByLabel('Your entry').fill('Two lines of ink,\nto be read back.');
  const paper = page.locator('.writing .notebook');
  const box = (await paper.boundingBox())!;
  // Holds the first frame.
  await page.evaluate(() => (window.requestAnimationFrame = () => 0));
  const before = await inkOf(page, box);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(shown(page, 'Entry saved')).toBeVisible();
  const after = await inkOf(page, box);
  // Half a pixel to any side does not matter: each machine smooths letters in its own way.
  const wide = Math.round(box.width);
  const near = [-wide, 0, wide].flatMap((row) => [row - 1, row, row + 1]);
  const all = before.filter(Boolean).length;
  const likeness = (away: number) => before.filter((dark, i) => dark && near.some((step) => after[i + step + away])).length / all;
  expect(all).toBeGreaterThan(300);
  expect(likeness(0)).toBeGreaterThan(0.85);
  // The measure does tell when the words are somewhere else.
  expect(likeness(5 * wide + 5)).toBeLessThan(0.7);
});

/** Which pixels of the upper part of the page are dark. */
async function inkOf(page: Page, { x, y, width }: { x: number; y: number; width: number }): Promise<boolean[]> {
  const image = await page.screenshot({ clip: { x, y, width, height: 200 }, scale: 'css', caret: 'hide' });
  return page.evaluate(async (data) => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
    const pen = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
    pen.drawImage(picture, 0, 0);
    const { data: pixels } = pen.getImageData(0, 0, picture.width, picture.height);
    return Array.from({ length: pixels.length / 4 }, (_, i) => pixels[i * 4]! < 130);
  }, image.toString('base64'));
}

test('any tap ends it and still does what it is for', async ({ page }) => {
  await start(page);
  await openWriting(page);
  await write(page, 'Short.');
  await expect(dust(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Life', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(dust(page)).toHaveCount(0, { timeout: 600 });
  await expect(page.locator('.dust-veil')).toHaveCount(0);
});

test('from Today the dust goes to the Journal in the dock, and Today stays', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Question number 1?' }).click();
  await write(page, 'An answer.');
  await expect(dust(page)).toHaveCount(2);
  await expect(page.locator('.dock .has-caught')).toHaveCount(1);
  await expect(dust(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Today', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('nothing moves with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await openWriting(page);
  await write(page, 'A still evening.');
  await expect(shown(page, 'Entry saved')).toBeVisible();
  expect(await dust(page).count()).toBe(0);
  await expect(newest(page)).toHaveCSS('opacity', '1');
});

test('no dust, no flower and no offer to rate on a hard day', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    new MutationObserver((all) => {
      if (all.some(({ addedNodes }) => [...addedNodes].some((node) => node instanceof HTMLCanvasElement && node.classList.contains('dust')))) document.body.dataset.dusty = '';
    }).observe(document.body, { childList: true });
  });
  await openWriting(page);
  await write(page, 'I want to kill myself.');
  await expect(page.getByRole('region', { name: 'Support' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Earlier' })).toBeVisible();
  await expect(page.locator('.rate-day')).toHaveCount(0);
  // Also for a calm entry later that day.
  await openWriting(page);
  await write(page, 'Had some soup.');
  await expect(shown(page, 'Entry saved')).toBeVisible();
  await expect(page.locator('.slip-text').first()).toHaveText('Had some soup.');
  await expect(page.locator('body')).not.toHaveAttribute('data-dusty');
});

test('the dust stops at once when the AI calls for the support card', async ({ page }) => {
  const server = await start(page);
  server.question = () => ({ status: 200, body: { kind: 'support' } });
  await openWriting(page);
  await write(page, 'A heavy evening.');
  await expect(page.getByRole('region', { name: 'Support' })).toBeVisible();
  await expect(dust(page)).toHaveCount(0, { timeout: 600 });
  await expect(page.locator('.dust-veil')).toHaveCount(0);
});

test('a page that could not be saved stays as it is', async ({ page }) => {
  await start(page);
  await openWriting(page);
  await breakStorage(page);
  await write(page, 'Do not lose this.');
  await expect(shown(page, 'This could not be saved. Please try again.')).toBeVisible();
  await expect(page.getByLabel('Your entry')).toHaveValue('Do not lose this.');
  expect(await dust(page).count()).toBe(0);
});

test('after writing, the day can be rated, and then lies pressed in the page', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(strand(page)).toBeVisible();
  await expect(page.locator('.pressed')).toHaveCount(0);

  await openWriting(page);
  await write(page, 'Soup and an open window.');
  await page.getByRole('button', { name: /^How is the day so far\?/ }).click();
  await page.getByRole('slider', { name: 'Sleep' }).focus();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.slip .pressed').first()).toBeVisible();
  await expect(page.locator('.rate-day')).toHaveCount(0);

  await page.locator('.slip').first().click();
  const flower = page.getByRole('button', { name: /^This day, pressed/ });
  await flower.click();
  await expect(page.getByText('One petal for each thing you rated.')).toBeVisible();
  await expect(page.locator('.pressed-list')).toHaveText(/Sleep\s*10/);
});

test('turning the phone ends the dust, and a double tap saves once', async ({ page }) => {
  await start(page);
  await openWriting(page);
  await page.getByLabel('Your entry').fill('A long evening. '.repeat(2000));
  await doubleTap(page.getByRole('button', { name: 'Save' }));
  await expect(dust(page)).toHaveCount(2);
  await page.setViewportSize({ width: 660, height: 393 });
  await expect(dust(page)).toHaveCount(0, { timeout: 700 });
  // This one, and the one from the welcome.
  await expect(page.locator('.slip-text')).toHaveCount(2);
});
