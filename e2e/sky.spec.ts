import { expect, test, type Page } from '@playwright/test';
import initSqlJs from 'sql.js';
import { fakeServer, setUp, shown, stored } from './helpers.ts';

/** Three entries: one long, one short, and one that was flagged for care. */
const EXTRA = `
  INSERT INTO entries (id, text, date, created_at, updated_at, question_id, tags, ai_check) VALUES
    ('long', 'Ran along the river before class. Cold hands and a clear head all day.', '2026-12-20', '2026-12-20T15:00:00.000Z', '2026-12-20T15:00:00.000Z', NULL, '[]', 'settled'),
    ('hard', 'Words that were flagged', '2026-12-22', '2026-12-22T15:00:00.000Z', '2026-12-22T15:00:00.000Z', NULL, '[]', 'flagged');
  INSERT OR IGNORE INTO measures (id, name, low, high, better, slot, hidden, created_at) VALUES ('sleep', 'Sleep', 'Barely slept', 'Slept deeply', 'high', 1, 0, '2026-12-01T12:00:00.000Z');
  INSERT INTO ratings (measure_id, date, value, updated_at) VALUES ('sleep', '2026-12-20', 8, '2026-12-20T15:00:00.000Z');`;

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

async function openSky(page: Page, sql = EXTRA) {
  await fakeServer(page);
  await setUp(page, { mind: 'the lighthouse' });
  await expect(page.getByText('Question number 1?')).toBeVisible();
  if (sql) await change(page, sql);
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: /^Your sky/ }).click();
  await expect(page.getByRole('img', { name: /as small moons/ })).toBeVisible();
}

/** How much of the picture has something on it, and how often it was drawn in a while. */
const drawn = (page: Page, wait = 500) =>
  page.evaluate(async (time) => {
    const canvas = document.querySelectorAll<HTMLCanvasElement>('.sky-layer')[1]!;
    const gl = canvas.getContext('webgl');
    if (!gl) return { filled: -1, frames: 0 };
    let [frames, filled] = [0, 0];
    const draw = gl.drawArrays.bind(gl);
    gl.drawArrays = (...all) => {
      draw(...all);
      frames++;
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      filled = pixels.filter((value, i) => i % 4 === 3 && value > 40).length;
    };
    await new Promise((done) => setTimeout(done, time));
    gl.drawArrays = draw;
    return { filled, frames };
  }, wait);

test('entries become moons, and a tap on one shows its slip, which opens it', async ({ page }) => {
  await openSky(page);
  await expect(page.getByRole('heading', { name: '2 entries, one thread.' })).toBeVisible();
  const { filled } = await drawn(page);
  expect(filled).not.toBe(0);

  // Looks for the longer one, which is the larger moon.
  const stage = page.locator('.sky-stage');
  const box = (await stage.boundingBox())!;
  const slip = page.getByRole('region', { name: 'Entry' });
  for (let y = 20; y < box.height && !(await slip.getByText('Ran along').count()); y += 30) {
    for (const x of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      await stage.click({ position: { x: box.width * x, y }, force: true, timeout: 500 }).catch(() => {});
      if (await slip.getByText('Ran along').count()) break;
    }
  }
  await expect(slip.getByText('Sun, Dec 20')).toBeVisible();
  await expect(slip.getByText('Sleep 8')).toBeVisible();
  await slip.getByRole('button', { name: /Ran along/ }).click();
  await expect(shown(page, 'Sunday, December 20, 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(slip.getByText('Ran along')).toBeVisible();
  await slip.getByRole('button', { name: 'Close' }).click();
  await expect(slip).toHaveCount(0);
});

test('what was flagged for care is in no arrangement and not in the list', async ({ page }) => {
  await openSky(page);
  await page.getByRole('button', { name: 'Sleep', exact: true }).click();
  await expect(page.getByRole('img', { name: '2 entries as small moons, placed by Sleep from 0, Barely slept, to 10, Slept deeply. 1 of them are from rated days.' })).toBeVisible();
  await page.getByRole('button', { name: 'List' }).click();
  await expect(page.getByRole('heading', { name: 'Sleep 8' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not rated' })).toBeVisible();
  await expect(shown(page, 'the lighthouse')).toBeVisible();
  await expect(shown(page, 'Words that were flagged')).toHaveCount(0);
  await page.getByRole('button', { name: /Ran along/ }).click();
  await expect(shown(page, 'Sunday, December 20, 2026')).toBeVisible();
});

test('the journal grows again, by hand and by itself', async ({ page }) => {
  await openSky(page);
  const until = page.getByRole('slider', { name: 'Until' });
  await expect(until).toHaveAttribute('aria-valuetext', 'Dec 27, 2 entries');
  await until.press('Home');
  await expect(until).toHaveAttribute('aria-valuetext', 'Dec 20, 1 entry');
  await expect(page.getByRole('heading', { name: '1 entry, one thread.' })).toBeVisible();
  await page.getByRole('button', { name: 'Watch it grow' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(until).toHaveAttribute('aria-valuetext', 'Dec 27, 2 entries');
  await expect(page.getByRole('button', { name: 'Watch it grow' })).toBeVisible();
});

test('works with one entry and no ratings', async ({ page }) => {
  // From yesterday: on the first day the sky is not offered yet.
  await openSky(page, "UPDATE entries SET date = '2026-12-26', created_at = '2026-12-26T17:00:00.000Z'");
  await expect(page.getByRole('heading', { name: '1 entry, one thread.' })).toBeVisible();
  await page.getByRole('button', { name: 'Themes' }).click();
  await expect(page.getByText('No word has come back often enough yet.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Arrange by' }).getByRole('button')).toHaveCount(2);
});

test('with reduced motion it stands still at once, and comes to rest', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSky(page);
  await expect(page.getByRole('button', { name: 'Watch it grow' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sleep', exact: true }).click();
  await page.waitForTimeout(300);
  expect((await drawn(page, 400)).frames).toBeLessThan(2);
});

test('still draws without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      return kind === 'webgl' ? null : get.call(this, kind, options);
    } as typeof get;
  });
  await openSky(page);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('.sky-layer')!;
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        return data.filter((value, i) => i % 4 === 3 && value > 100).length;
      }),
    )
    .toBeGreaterThan(2000);
});

test('the dust comes back after the phone took the graphics away', async ({ page }) => {
  await openSky(page);
  await expect.poll(async () => (await drawn(page, 200)).filled).toBeGreaterThan(200);
  const alphas = (layer: number) =>
    page.evaluate((i) => {
      const from = document.querySelectorAll<HTMLCanvasElement>('.sky-layer')[i]!;
      const copy = Object.assign(document.createElement('canvas'), { width: from.width, height: from.height });
      const pen = copy.getContext('2d')!;
      pen.drawImage(from, 0, 0);
      return pen.getImageData(0, 0, copy.width, copy.height).data.filter((value, k) => k % 4 === 3 && value > 100).length;
    }, layer);
  const plain = await alphas(0);
  await page.evaluate(() => {
    const extension = document.querySelectorAll<HTMLCanvasElement>('.sky-layer')[1]!.getContext('webgl')!.getExtension('WEBGL_lose_context')!;
    Object.assign(window, { extension });
    extension.loseContext();
  });
  // Without it, the dust is drawn on the other layer.
  await expect.poll(() => alphas(0)).toBeGreaterThan(plain + 1000);
  await page.evaluate(() => (window as unknown as { extension: WEBGL_lose_context }).extension.restoreContext());
  await expect.poll(() => alphas(0)).toBeLessThan(plain + 1000);
  await expect.poll(async () => (await drawn(page, 200)).filled).toBeGreaterThan(200);
});

test('an entry deleted from its slip does not leave the slip of another one', async ({ page }) => {
  await openSky(page);
  const stage = page.locator('.sky-stage');
  const box = (await stage.boundingBox())!;
  const slip = page.getByRole('region', { name: 'Entry' });
  for (let y = 20; y < box.height && !(await slip.getByText('Ran along').count()); y += 30) {
    for (const x of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      await stage.click({ position: { x: box.width * x, y }, force: true, timeout: 500 }).catch(() => {});
      if (await slip.getByText('Ran along').count()) break;
    }
  }
  await slip.getByRole('button', { name: /Ran along/ }).click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Delete/ }).click();
  await expect(page.getByRole('heading', { name: '1 entry, one thread.' })).toBeVisible();
  await expect(slip).toHaveCount(0);
});
