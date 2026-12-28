import { expect, test, type Page } from '@playwright/test';
import { doubleTap, fakeServer, planItem, setUp, stored } from './helpers.ts';
import { addEntry, change } from './saved.ts';

async function addToLife(page: Page, title: string, change: () => Promise<void> = async () => {}) {
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Life' }).click();
  await page.getByLabel('What').fill(title);
  await change();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added to Life')).toBeVisible();
}
const ticket = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });

test('a wish gets a time, then is asked about, then is done', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Pottery class');
  await expect(ticket(page, 'Pottery class')).toContainText('tap to book');
  await ticket(page, 'Pottery class').getByRole('button', { name: 'Add Pottery class on Sunday at 10 AM' }).click();
  await expect(ticket(page, 'Pottery class')).toContainText('PlannedDec 27');

  // On Sunday and Monday, Today tells the story of the week instead.
  await page.clock.setFixedTime(new Date('2026-12-29T11:05:00-05:00'));
  await stored(page);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Looking back' })).toHaveCount(0);
  await page.getByRole('region', { name: 'Did it happen?' }).getByRole('button', { name: 'Yes' }).click();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(ticket(page, 'Pottery class')).toContainText('You did it on Dec 27');
});

test('words of danger in the name of a wish bring support, and the wish is kept', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Life' }).click();
  await page.getByLabel('What').fill('Kill myself');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'call 988' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(ticket(page, 'Kill myself')).toBeVisible();
});

test('Today offers an idea. "Not this week" hides it, and Undo brings it back', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Museum');
  await change(page, addEntry('y', '2026-12-26', 'Walked home the long way.'));
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const idea = page.getByRole('region', { name: 'An idea for your free time' });
  // Today asks one thing at a time: on Sunday, that is the story of the week.
  await expect(page.getByRole('region', { name: 'Looking back' })).toBeVisible();
  await expect(idea).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-29T09:41:00-05:00'));
  await stored(page);
  await page.reload();
  await expect(idea).toContainText('Museum, 5:30 PM to 6:30 PM?');
  await idea.getByRole('button', { name: 'Not this week' }).click();
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await doubleTap(idea.getByRole('button', { name: 'Add it' }));
  await expect(page.getByRole('heading', { name: 'one for you.' })).toBeVisible();
});

test('progress on a resolution can be added and undone', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Run', () => page.getByRole('radio', { name: 'Keep doing it' }).check());
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
  await doubleTap(page.getByRole('button', { name: 'Count Run once' }));
  await expect(page.getByText('1 of 2 this week')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
});

test('an answer to "Did it happen?" can be undone', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Run', () => page.getByRole('radio', { name: 'Keep doing it' }).check());
  await page.getByRole('button', { name: /^Run/ }).click();
  await page.getByRole('button', { name: 'Pick a time for it' }).click();
  await page.getByLabel('From').fill('07:00');
  await page.getByLabel('To (optional)').fill('08:00');
  await page.getByRole('button', { name: 'Save' }).click();
  const asked = page.getByRole('region', { name: 'Did it happen?' });
  await asked.getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByText('1 of 2 this week')).toBeVisible();
  // The way back must be for the answer, not for the event that was added before it.
  await expect(page.getByText('Run: counted')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
  await expect(asked).toBeVisible();
});

test('"Pick a time for it" keeps a change to the item', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Musem');
  await page.getByRole('button', { name: /Musem Added/ }).click();
  await page.getByLabel('What').fill('Museum');
  await page.getByRole('button', { name: 'Pick a time for it' }).click();
  await expect(page.getByRole('heading', { name: 'Add something' })).toBeVisible();
  await expect(page.getByLabel('What')).toHaveValue('Museum');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(ticket(page, 'Museum')).toBeVisible();
});

test('an item can be changed, planned by hand and deleted', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Musem');
  await page.getByRole('button', { name: /Musem Added/ }).click();
  await page.getByLabel('What').fill('Museum');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: /Museum Added/ }).click();
  await page.getByRole('button', { name: 'Pick a time for it' }).click();
  await page.getByLabel('Day', { exact: true }).fill('2026-12-29');
  await page.getByLabel('From').fill('13:00');
  await page.getByRole('button', { name: 'Save' }).click();
  await ticket(page, 'PlannedDec 29').getByRole('button').click();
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
  await expect(page.getByText('+ added to Life: Run twice a week')).toBeVisible();
  await page.getByRole('button', { name: 'Change something' }).click();
  await page.getByLabel('Resolution', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Place it in Life' }).click();
  await expect(page.getByText('Give it a name first.')).toBeVisible();
  await page.getByLabel('Resolution', { exact: true }).fill('Jog');
  await page.getByLabel('How many times').fill('3');
  await page.getByLabel('Every').selectOption('month');
  await expect(page.getByText('+ added to Life: Jog three times a month')).toBeVisible();
  await page.getByRole('button', { name: 'Place it in Life' }).click();
  await expect(page.getByText('0 of 3 this month')).toBeVisible();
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

test('in the evening, an idea waits until the day is rated', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Museum');
  await page.clock.setFixedTime(new Date('2026-12-29T17:30:00-05:00'));
  await stored(page);
  await page.reload();
  const idea = page.getByRole('region', { name: 'An idea for your free time' });
  await expect(page.getByRole('button', { name: 'How was today?' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'How was today?' }).click();
  await page.getByRole('slider', { name: 'Sleep', exact: true }).press('6');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(idea).toBeVisible();
});

test('Today asks about a plan for three days, and Life goes on asking', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Pottery class');
  await ticket(page, 'Pottery class').getByRole('button', { name: 'Add Pottery class on Sunday at 10 AM' }).click();
  await expect(ticket(page, 'Pottery class')).toContainText('PlannedDec 27');
  await stored(page);
  const asked = page.getByRole('region', { name: 'Did it happen?' });
  await page.clock.setFixedTime(new Date('2026-12-30T11:05:00-05:00'));
  await page.reload();
  await expect(asked).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-31T11:05:00-05:00'));
  await page.reload();
  await expect(page.getByRole('region', { name: 'Check-in' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(asked).toHaveCount(0);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(asked).toBeVisible();
});
