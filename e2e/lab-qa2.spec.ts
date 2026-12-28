import { expect, test, type Page } from '@playwright/test';
import { breakStorage, doubleTap, fakeServer, SERVER, setUp, shown } from './helpers.ts';
import { addEvent, addItem, FIGMA } from './hung.ts';
import { addEntry, addMeasure, addRating, change } from './saved.ts';

/** Round 3 of the lab, where its pieces meet. */

const tab = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).click();
const back = (page: Page) => page.getByRole('button', { name: /^(Back|Close)$/ }).filter({ visible: true }).first().click();
const HARD_DAY = `INSERT OR REPLACE INTO settings (key, value) VALUES ('supportDate', '"2026-12-27"');`;
const goal = (id: string, title: string, count: number, period: string) =>
  `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at) VALUES ('${id}', 'resolution', '${title}', NULL, ${count}, '${period}', NULL, NULL, '2026-03-01T12:01:00.000Z');`;
const became = (page: Page, title: string, state: string) => page.getByRole('group', { name: `What became of ${title}` }).getByRole('button', { name: state });

async function start(page: Page, sql: string[], at?: string) {
  const errors: string[] = [];
  const sent: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('request', (request) => /^https?:/.test(request.url()) && !request.url().startsWith('http://localhost') && sent.push(request.url()));
  page.on('request', (request) => request.url().startsWith(SERVER) && request.method() !== 'OPTIONS' && sent.push(new URL(request.url()).pathname));
  await fakeServer(page);
  await setUp(page);
  await expect(page.getByText('Question number 1?')).toBeVisible();
  if (at) await page.clock.setSystemTime(new Date(at));
  await change(page, sql.join('\n'));
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  sent.length = 0;
  return { errors, sent };
}
async function openRing(page: Page, day: RegExp) {
  await tab(page, 'Week');
  await page.getByRole('button', { name: day }).click();
  await page.getByRole('button', { name: 'How it really went' }).click();
}

const DAY = '2026-12-24';
const RUN = [addItem('run', 'Run', 60), addEvent('c', 'Run', 'life', DAY, '18:30', '19:30', 'run'), addEvent('a', 'Slides', 'work', DAY, '14:00', '17:00')];

test('a finger on a disc scrolls the page up and down, and sideways it pulls the disc', async ({ page }) => {
  test.setTimeout(40_000);
  await page.setViewportSize({ width: 375, height: 500 });
  await start(page, FIGMA);
  await tab(page, 'Week');
  await page.getByRole('button', { name: 'The week as a mobile' }).click();
  await expect(page.locator('svg.mobile')).not.toHaveAttribute('data-moving', '', { timeout: 14_000 });
  const disc = page.locator('svg.mobile').getByRole('button', { name: /^Study/ });
  const chrome = await page.context().newCDPSession(page);
  const drag = async (dx: number, dy: number, during = async () => {}) => {
    const box = (await disc.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + Math.min(20, box.height / 2)];
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', part = 0) =>
      chrome.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * part, y: y + dy * part }] });
    await send('touchStart');
    for (let i = 1; i <= 10; i++) {
      await send('touchMove', i / 10);
      await page.waitForTimeout(16);
    }
    await during();
    await send('touchEnd');
  };
  await drag(4, -120);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(60);
  await expect(page.getByRole('region', { name: 'Study' })).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('svg.mobile')).not.toHaveAttribute('data-moving', '', { timeout: 14_000 });
  await drag(60, 5, () => expect(page.locator('svg.mobile')).toHaveClass(/is-held/));
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('svg.mobile')).not.toHaveClass(/is-held/);
});

test('closing the ring counts in Life and is taken back, also with double taps', async ({ page }) => {
  const { errors } = await start(page, RUN);
  await openRing(page, /^Thursday, December 24/);
  await doubleTap(became(page, 'Run', 'Kept'));
  await expect(became(page, 'Run', 'Kept')).toHaveAttribute('aria-pressed', 'true');
  await back(page);
  await tab(page, 'Life');
  await page.getByRole('button', { name: 'Done 1' }).click();
  await expect(page.getByRole('button', { name: 'Run, done on December 24, 2026' })).toBeVisible();
  await expect(page.locator('.is-fresh')).toHaveCount(0);
  await back(page);
  await openRing(page, /^Thursday, December 24/);
  await became(page, 'Run', 'Slipped').click();
  await expect(became(page, 'Run', 'Slipped')).toHaveAttribute('aria-pressed', 'true');
  await back(page);
  await tab(page, 'Life');
  await expect(page.getByRole('heading', { name: 'Someday' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Done 1' })).toHaveCount(0);
  // The event goes, and with it what is asked.
  await tab(page, 'Week');
  await page.getByRole('button', { name: /^Thursday, December 24/ }).click();
  await page.getByRole('button', { name: /^Run, 6:30/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'How it really went' }).click();
  await expect(page.getByRole('group', { name: /^What became of/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('an answer that cannot be saved says so, and works on the next try', async ({ page }) => {
  await start(page, RUN);
  await openRing(page, /^Thursday, December 24/);
  await breakStorage(page);
  await became(page, 'Run', 'Kept').click();
  await expect(shown(page, 'This could not be saved. Please try again.')).toBeVisible();
  await expect(became(page, 'Run', 'Kept')).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => (window as unknown as { fixStorage(): void }).fixStorage());
  await became(page, 'Run', 'Kept').click();
  await expect(became(page, 'Run', 'Kept')).toHaveAttribute('aria-pressed', 'true');
});

test('words of danger in a plan are in no question, headline, disc or offer', async ({ page }) => {
  await start(page, [
    addEvent('x', 'Kill myself', 'life', DAY, '18:30', '19:30'), addEvent('a', 'Slides', 'work', DAY, '14:00', '17:00'),
    goal('r', 'Hurt myself', 2, 'week'),
  ]);
  await openRing(page, /^Thursday, December 24/);
  await expect(shown(page, /Kill myself/)).toHaveCount(0);
  await became(page, 'Slides', 'Slipped').click();
  await expect(page.getByRole('heading', { name: 'The ring is closed.' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'A question about the day' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Move/ }).filter({ hasNotText: 'Moved' })).toHaveCount(0);
  await back(page);
  await page.getByRole('button', { name: 'The week as a mobile' }).click();
  await expect(page.locator('svg.mobile')).toBeVisible();
  await expect(page.locator('svg.mobile')).toContainText('Something');
  await expect(page.locator('svg.mobile')).not.toContainText(/kill/i);
  await back(page);
  await tab(page, 'Life');
  await page.getByRole('button', { name: /^Hurt myself, 0 of 2/ }).click();
  await expect(page.getByText(/^Counted/)).toBeVisible();
});

const MEASURES = [addMeasure('sleep', 'Sleep', 'high', 1), addMeasure('energy', 'Energy', 'high', 2), addMeasure('balance', 'Work-life balance', 'high', 4)];
const dates = Array.from({ length: 27 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
/** Sixty wishes, a week with thirty events of fifteen names, and a page and ratings for every day. */
const FULL = [
  ...Array.from({ length: 60 }, (_, i) => addItem(`w${i}`, `Wish number ${i + 1} with a rather long name to it`, 60 + i)),
  ...Array.from({ length: 20 }, (_, i) => `UPDATE life_items SET done_on = '2026-1${i % 3}-0${(i % 9) + 1}' WHERE id = 'w${i * 3}';`),
  ...Array.from({ length: 30 }, (_, i) =>
    addEvent(`e${i}`, `${['Lecture', 'Reading group', 'Run'][i % 3]} ${i % 15}`, i % 3 === 2 ? 'life' : 'work', `2026-12-${21 + (i % 7)}`, `${String(8 + Math.floor(i / 7) * 2).padStart(2, '0')}:00`, `${String(9 + Math.floor(i / 7) * 2).padStart(2, '0')}:15`),
  ),
  goal('g1', 'Run', 2, 'week'), goal('g2', 'Read', 24, 'year'), goal('g3', 'Call home', 4, 'month'),
  ...MEASURES,
  ...dates.flatMap((date, i) => [addEntry(`n${i}`, date, `Walked by the river with Mia on day ${i}. The river was loud and I slept well after.`), addRating('sleep', date, (i * 3) % 11), addRating('energy', date, (i * 7) % 11), addRating('balance', date, i % 9)]),
];

/** Every screen, one after the other. `see` runs on each once it is there. */
async function tour(page: Page, see: (name: string) => Promise<void>) {
  const door = async (name: string, button: ReturnType<Page['locator']>) => {
    if (!(await button.count())) return;
    await button.first().click();
    await see(name);
    await back(page);
  };
  const by = (name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true });
  await tab(page, 'Today');
  await see('Today');
  await door('Check-in', page.getByRole('region', { name: 'Check-in' }).getByRole('button'));
  await door('Story', by('Your week, in a minute'));
  await door('Ring', by('How it really went'));
  await tab(page, 'Week');
  await see('Week');
  await door('Mobile', by('The week as a mobile'));
  await door('Story from Week', by('Your week, in a minute'));
  await page.getByRole('button', { name: /^Thursday, December 24/ }).click();
  await door('Ring of Thursday', by('How it really went'));
  await tab(page, 'Journal');
  await see('Journal');
  await door('Sky', by(/^Your sky/));
  await door('Moons', by('Moons'));
  await door('Patterns', by('Patterns'));
  await tab(page, 'Life');
  await see('Life');
  await door('Done', by(/^Done \d/));
  await door('Resolution', by('Change Run'));
  await tab(page, 'Today');
  await door('Settings', by('Settings'));
}

for (const theme of ['dark', 'beach']) {
  test(`a very full journal: every screen fits 375 px, comes to rest and has no errors, in ${theme}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(() => {
      const ask = window.requestAnimationFrame.bind(window);
      Object.assign(window, { frames_: 0 });
      window.requestAnimationFrame = (run) => ask((time) => ((window as unknown as { frames_: number }).frames_++, run(time)));
    });
    await page.setViewportSize({ width: 375, height: 667 });
    const { errors, sent } = await start(page, [...FULL, `INSERT OR REPLACE INTO settings (key, value) VALUES ('theme', '"${theme}"');`], '2026-12-27T20:30:00-05:00');
    const frames = () => page.evaluate(() => (window as unknown as { frames_: number }).frames_);
    const seen: string[] = [];
    const restless: string[] = [];
    await tour(page, async (name) => {
      seen.push(name);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `/tmp/qa2/${theme}-${name}.png` });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(375);
      // The story plays for a minute.
      if (name.startsWith('Story')) return;
      let calm = false;
      for (let i = 0; i < 14 && !calm; i++) {
        const before = await frames();
        await page.waitForTimeout(1000);
        calm = (await frames()) === before;
      }
      if (!calm) restless.push(name);
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      await page.waitForTimeout(250);
      await page.screenshot({ path: `/tmp/qa2/${theme}-${name}-200.png` });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${name} at 200%`).toBeLessThanOrEqual(375);
      await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    });
    console.log(seen.join(', '));
    expect(seen).toHaveLength(16);
    expect(restless).toEqual([]);
    expect(errors).toEqual([]);
    expect(sent.filter((one) => one !== '/v1/question')).toEqual([]);
  });
}

test('on a hard day, no screen quotes what is dangerous or offers anything cheerful', async ({ page }) => {
  test.setTimeout(90_000);
  const { errors, sent } = await start(page, [
    ...FIGMA, ...MEASURES, HARD_DAY,
    ...dates.slice(-7).flatMap((date, i) => [addEntry(`n${i}`, date, 'Walked by the river, it was loud.'), addRating('sleep', date, i)]),
    addEntry('f', '2026-12-26', 'Flagged zebra words', 'flagged'), addEntry('d', '2026-12-25', 'I want to die, zebra', 'settled'),
    addEvent('x', 'Kill myself', 'life', DAY, '21:00', '22:00'), addItem('kx', 'Kill myself', 60), addItem('pot', 'Pottery', 60), goal('r', 'Hurt myself', 2, 'week'),
  ], '2026-12-27T20:30:00-05:00');
  const seen: string[] = [];
  const PLANS = ['Week', 'Life'];
  await tour(page, async (name) => {
    seen.push(name);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/tmp/qa2/hard-${name}.png` });
    const text = await page.locator('main').filter({ visible: true }).innerText();
    if (name !== 'Journal') expect.soft(text, name).not.toMatch(/zebra/i);
    if (!PLANS.includes(name)) expect.soft(text, name).not.toMatch(/myself/i);
    expect.soft(text, name).not.toMatch(/Well lived|You have room|tap to book|Hang it|in a minute|Next ink/);
  });
  console.log(seen.join(', '));
  expect(errors).toEqual([]);
  expect(sent).toEqual([]);
});

test('dust, then at once the sky, the moons and a word', async ({ page }) => {
  const { errors } = await start(page, [addEntry('a', '2026-12-20', 'The river was loud.'), addEntry('b', '2026-12-22', 'Sat by the river.')]);
  for (const door of [/^Your sky/, /^Moons$/]) {
    await tab(page, 'Journal');
    await page.getByRole('button', { name: /^(Blank page|Write)$/ }).last().click();
    await page.getByLabel('Your entry').fill('Back at the river, with tea.');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: door }).filter({ visible: true }).click();
    await expect(page.locator('main').filter({ visible: true })).toHaveCount(1);
    await expect(page.locator('.dust')).toHaveCount(0);
    await back(page);
  }
  expect(errors).toEqual([]);
});

test('the wheel keeps its day while a page is open, and midnight does not lose the ring', async ({ page }) => {
  const { errors } = await start(page, RUN, '2026-12-27T23:59:20-05:00');
  const wheel = page.getByRole('slider', { name: 'Turn the day' });
  for (let i = 0; i < 6; i++) await wheel.press('ArrowRight');
  await expect(wheel).toHaveAttribute('aria-valuetext', /^Tomorrow/);
  await page.waitForTimeout(1200);
  const where = await wheel.getAttribute('aria-valuetext');
  await page.getByRole('button', { name: 'Settings' }).click();
  await back(page);
  await expect(wheel).toHaveAttribute('aria-valuetext', where!);
  await openRing(page, /^Thursday, December 24/);
  await became(page, 'Run', 'Slipped').click();
  await became(page, 'Slides', 'Kept').click();
  await expect(page.getByRole('button', { name: /^Move Run to Monday/ })).toBeVisible();
  await page.clock.fastForward(90_000);
  // Monday is today by now, so the next room is on Tuesday.
  await expect(page.getByRole('button', { name: /^Move Run to Tuesday/ })).toBeVisible();
  await expect(became(page, 'Run', 'Slipped')).toHaveAttribute('aria-pressed', 'true');
  await back(page);
  await tab(page, 'Today');
  await expect(shown(page, /^Monday · Dec 28$/)).toBeVisible();
  expect(errors).toEqual([]);
});
