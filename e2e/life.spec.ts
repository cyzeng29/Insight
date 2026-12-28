import { expect, test, type Page } from '@playwright/test';
import { doubleTap, fakeServer, planItem, setUp, stored } from './helpers.ts';
import { addEntry, change } from './saved.ts';

async function addToLife(page: Page, title: string, type: 'Add to Someday' | 'Add a resolution' = 'Add to Someday') {
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: type, exact: true }).click();
  await page.getByLabel('What').fill(title);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added to Life')).toBeVisible();
}
/** A free time is only offered once it is known how long something takes. */
async function addAnHour(page: Page, title: string) {
  await addToLife(page, title);
  await change(page, "UPDATE life_items SET estimate_minutes = 60 WHERE type = 'bucket';");
  await page.getByRole('button', { name: 'Life', exact: true }).click();
}
/** One of the wishes, below the ticket. */
const wish = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const planButton = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^Plan ${title}, `) });
const bar = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}, \\d+ of`) });

test('a wish gets a time, then is asked about, then is done', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addAnHour(page, 'Pottery class');
  // A tap asks for the time first.
  await page.getByRole('button', { name: 'Plan Pottery class, Sunday at 10 AM' }).click();
  const sheet = page.getByRole('dialog', { name: 'Pottery class' });
  await expect(sheet.getByRole('radio')).toHaveCount(4);
  await sheet.getByRole('radio', { name: /^Tomorrow/ }).check();
  await sheet.getByRole('button', { name: 'Plan it' }).click();
  await expect(page.getByText('Planned for Monday at 5:30 PM')).toBeVisible();
  await expect(wish(page, 'Pottery class')).toContainText('Planned Dec 28');

  // On Sunday and Monday, Today tells the story of the week instead.
  await page.clock.setFixedTime(new Date('2026-12-29T11:05:00-05:00'));
  await stored(page);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Looking back' })).toHaveCount(0);
  await page.getByRole('region', { name: 'Did it happen?' }).getByRole('button', { name: 'Yes' }).click();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Done 1' }).click();
  await expect(page.getByRole('button', { name: 'Pottery class, done on December 28, 2026' })).toBeVisible();
});

test('words of danger in the name of a wish bring support, and the wish is kept', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Someday' }).click();
  await page.getByLabel('What').fill('Kill myself');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'call 988' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(wish(page, 'Kill myself')).toBeVisible();
  await expect(planButton(page, 'Kill myself')).toHaveCount(0);
});

test('Today offers an idea. "Not this week" hides it, and Undo brings it back', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addAnHour(page, 'Museum');
  await change(page, addEntry('y', '2026-12-26', 'Walked home the long way.'));
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const idea = page.getByRole('region', { name: 'An idea for your free time' });
  // Today asks one thing at a time: on Sunday, that is the story of the week.
  await expect(page.getByRole('region', { name: 'Looking back' })).toBeVisible();
  await expect(idea).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-29T09:41:00-05:00'));
  await stored(page);
  await page.reload();
  await expect(idea).toContainText('Museum');
  await idea.getByRole('button', { name: 'Not this week' }).click();
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await idea.getByRole('button', { name: 'Plan Museum, Tuesday at 5:30 PM' }).click();
  await doubleTap(page.getByRole('button', { name: 'Plan it' }));
  await expect(page.getByText('Planned for today at 5:30 PM')).toBeVisible();
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Museum, 5:30 PM/ })).toHaveCount(1);
});

test('a tap on the bar of a resolution adds one, and Undo takes it back', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Run', 'Add a resolution');
  await expect(bar(page, 'Run')).toHaveAccessibleName('Run, 0 of 2 this week. Add one');
  await expect(bar(page, 'Run')).toContainText('Twice this week');
  await doubleTap(bar(page, 'Run'));
  await expect(bar(page, 'Run')).toContainText('1 more this week');
  await expect(page.getByText('Run: 1 this week')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(bar(page, 'Run')).toHaveAccessibleName(/^Run, 0 of 2/);
  await bar(page, 'Run').focus();
  await page.keyboard.press('Enter');
  await expect(bar(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
  // A number that is too high is corrected on its page.
  await page.getByRole('button', { name: 'Change Run' }).click();
  const done = page.getByRole('group', { name: 'Done this week' });
  await done.getByRole('button', { name: 'One more' }).click();
  await done.getByRole('button', { name: 'One more' }).click();
  await done.getByRole('button', { name: 'One less' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(bar(page, 'Run')).toHaveAccessibleName(/^Run, 2 of 2/);
  await expect(bar(page, 'Run')).toContainText('Done for this week');
  // More than was meant still counts.
  await bar(page, 'Run').click();
  await expect(bar(page, 'Run')).toHaveAccessibleName(/^Run, 3 of 2/);
});

test('an answer to "Did it happen?" can be undone', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Run', 'Add a resolution');
  await page.getByRole('button', { name: 'Change Run' }).click();
  await page.getByRole('button', { name: 'Pick a time' }).click();
  await page.getByLabel('From').fill('07:00');
  await page.getByLabel('To (optional)').fill('08:00');
  await page.getByRole('button', { name: 'Save' }).click();
  const asked = page.getByRole('region', { name: 'Did it happen?' });
  await asked.getByRole('button', { name: 'Yes' }).click();
  await expect(bar(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
  // The way back must be for the answer, not for the event that was added before it.
  await expect(page.getByText('Run: counted')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(bar(page, 'Run')).toHaveAccessibleName(/^Run, 0 of 2/);
  await expect(asked).toBeVisible();
});

test('"Pick a time" keeps a change to the item', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Musem');
  await page.getByRole('button', { name: 'Musem', exact: true }).click();
  await page.getByLabel('What').fill('Museum');
  await page.getByRole('button', { name: 'Pick a time' }).click();
  await expect(page.getByRole('heading', { name: 'Add something' })).toBeVisible();
  await expect(page.getByLabel('What')).toHaveValue('Museum');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Museum', exact: true })).toBeVisible();
});

test('an item can be changed, planned by hand and deleted', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Musem');
  await page.getByRole('button', { name: 'Musem', exact: true }).click();
  await page.getByLabel('What').fill('Museum');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Museum', exact: true }).click();
  await page.getByRole('button', { name: 'Pick a time' }).click();
  await page.getByLabel('Day', { exact: true }).fill('2026-12-29');
  await page.getByLabel('From').fill('13:00');
  await page.getByRole('button', { name: 'Save' }).click();
  await wish(page, 'Planned Dec 29').getByRole('button').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(page.getByRole('button', { name: /^Add the first one/ })).toHaveCount(2);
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
  await page.getByRole('button', { name: 'Add to Life' }).click();
  await expect(page.getByText('Give it a name first.')).toBeVisible();
  await page.getByLabel('Resolution', { exact: true }).fill('Jog');
  await page.getByLabel('How many times').fill('3');
  await page.getByLabel('Every').selectOption('month');
  await expect(page.getByText('+ added to Life: Jog three times a month')).toBeVisible();
  await page.getByRole('button', { name: 'Add to Life' }).click();
  await expect(bar(page, 'Jog')).toHaveAccessibleName('Jog, 0 of 3 this month. Add one');
});

for (const width of [375, 440]) {
  test(`Life fits at ${width}px, also with text twice as large`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await fakeServer(page);
    await setUp(page);
    await addToLife(page, 'Run', 'Add a resolution');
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
  await addAnHour(page, 'Museum');
  await page.clock.setFixedTime(new Date('2026-12-29T17:30:00-05:00'));
  await stored(page);
  await page.reload();
  const idea = page.getByRole('region', { name: 'An idea for your free time' });
  await expect(page.getByRole('button', { name: 'Rate today' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'Rate today' }).click();
  await page.getByRole('slider', { name: 'Sleep', exact: true }).press('6');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(idea).toBeVisible();
});

test('a plan is asked about for three days, and then no more', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addAnHour(page, 'Pottery class');
  await planButton(page, 'Pottery class').click();
  await page.getByRole('button', { name: 'Plan it' }).click();
  await expect(wish(page, 'Pottery class')).toContainText('Planned today');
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
  await expect(page.getByRole('heading', { name: 'Life' })).toBeVisible();
  await expect(asked).toHaveCount(0);
});

test('something without a length gets no time, and one can be picked', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'See the northern lights');
  await expect(page.locator('.ticket')).toHaveCount(0);
  await expect(planButton(page, 'See the northern lights')).toHaveCount(0);
  await page.getByRole('button', { name: 'Plan See the northern lights', exact: true }).click();
  await expect(page.getByLabel('What')).toHaveValue('See the northern lights');
});

test('how long something takes is chosen, and a time for it is as long', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Museum');
  await page.getByRole('button', { name: 'Museum', exact: true }).click();
  await page.getByLabel('Time it takes').selectOption('2 h');
  await page.getByRole('button', { name: 'Pick a time' }).click();
  await expect(page.getByLabel('From')).toHaveValue('10:00');
  await expect(page.getByLabel('To (optional)')).toHaveValue('12:00');
});

test('how often is a number with two buttons', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Add a resolution', exact: true }).click();
  await page.getByLabel('What').fill('Swim');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByLabel('Every').selectOption('month');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(bar(page, 'Swim')).toHaveAccessibleName(/^Swim, 0 of 3/);
});
