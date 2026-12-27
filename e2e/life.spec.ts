import { expect, test, type Page } from '@playwright/test';
import { fakeServer, planItem, setUp, stored } from './helpers.ts';

async function addToLife(page: Page, title: string, change: () => Promise<void> = async () => {}) {
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Life' }).click();
  await page.getByLabel('What').fill(title);
  await change();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added to Life')).toBeVisible();
}
const idea = (page: Page) => page.getByRole('region', { name: 'An idea for your free time' });

test('a wish gets a time, then is asked about, then is done', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Pottery class');
  await expect(page.getByRole('button', { name: 'Pottery class Someday' })).toBeVisible();
  await expect(idea(page)).toContainText('Pottery class, 10:00 AM to 11:00 AM?');
  await idea(page).getByRole('button', { name: 'Add it' }).click();
  await expect(page.getByRole('button', { name: 'Pottery class Dec 27' })).toBeVisible();
  await expect(idea(page)).toHaveCount(0);

  await page.clock.setFixedTime(new Date('2026-12-27T11:05:00-05:00'));
  await stored(page);
  await page.reload();
  await page.getByRole('region', { name: 'Did it happen?' }).getByRole('button', { name: 'Yes' }).click();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pottery class Done Dec 27' })).toBeVisible();
});

test('"Not this week" hides an idea, and Undo brings it back', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Museum');
  await idea(page).getByRole('button', { name: 'Not this week' }).click();
  await expect(idea(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(idea(page)).toContainText('Museum');
});

test('progress on a resolution can be added and undone', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Run', () => page.getByRole('radio', { name: 'Keep doing it' }).check());
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
  await page.getByRole('button', { name: 'Count Run once' }).click();
  await expect(page.getByText('1 of 2 this week')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
});

test('an item can be changed, planned by hand and deleted', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Musem');
  await page.getByRole('button', { name: 'Musem Someday' }).click();
  await page.getByLabel('What').fill('Museum');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Museum Someday' }).click();
  await page.getByRole('button', { name: 'Pick a time for it' }).click();
  await page.getByLabel('Day', { exact: true }).fill('2026-12-29');
  await page.getByLabel('From').fill('13:00');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Museum Dec 29' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(page.getByText('Keep things you want to do here')).toBeVisible();
});

test('"start running again" becomes a resolution, shown before it is saved', async ({ page }) => {
  const server = await fakeServer(page);
  server.plan = {
    items: [planItem({ title: 'Go for a run', kind: 'life', sourceText: 'start running again', resolution: { title: 'Run', targetCount: 2, targetPeriod: 'week' } })],
  };
  await setUp(page);
  await page.getByRole('button', { name: 'Plan' }).click();
  await page.getByLabel('Your plans').fill('I want to start running again');
  await page.getByRole('button', { name: 'Read my plans' }).click();
  await expect(page.getByText('Goes to Life as a resolution: Run, 2 times a week.')).toBeVisible();
  await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
});

for (const width of [375, 440]) {
  test(`Life fits at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    await addToLife(page, 'Run', () => page.getByRole('radio', { name: 'Keep doing it' }).check());
    await addToLife(page, 'A week of walking in the mountains');
    for (const size of ['200%', '100%']) {
      await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), size).toBeLessThanOrEqual(width);
    }
  });
}
