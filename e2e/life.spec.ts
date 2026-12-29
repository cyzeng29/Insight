import { expect, test, type Page } from '@playwright/test';
import { askedFor, doubleTap, fakeServer, planItem, setUp, stored } from './helpers.ts';
import { addEntry, ask, change } from './saved.ts';

async function addToLife(page: Page, title: string, type: 'Add to Someday' | 'Add a resolution' = 'Add to Someday') {
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: type, exact: true }).click();
  await page.getByLabel('What').fill(title);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Added to (Someday|Resolutions): /)).toBeVisible();
}
/** A free time is only offered once it is known how long something takes. */
async function addAnHour(page: Page, title: string) {
  await addToLife(page, title);
  await change(page, "UPDATE life_items SET estimate_minutes = 60 WHERE type = 'bucket';");
  await page.getByRole('button', { name: 'Life', exact: true }).click();
}
/** One of the wishes, as a ticket or planned. */
const wish = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const planButton = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^Plan ${title}, `) });
const strip = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}, \\d+ of`) });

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
  await expect(wish(page, 'Pottery class')).toContainText('Planned for tomorrow at 5:30 PM');

  // On Sunday and Monday, Today tells the story of the week instead.
  await page.clock.setFixedTime(new Date('2026-12-29T11:05:00-05:00'));
  await stored(page);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Looking back' })).toHaveCount(0);
  await (await askedFor(page, 'Did it happen?')).getByRole('button', { name: 'Yes' }).click();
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
  // Today asks one thing at a time, and an idea comes last.
  await askedFor(page, 'Looking back');
  await expect(idea).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-29T09:41:00-05:00'));
  await stored(page);
  await page.reload();
  await askedFor(page, 'An idea for your free time');
  await expect(idea).toContainText('Museum');
  await page.getByRole('button', { name: 'Not this week' }).click();
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await idea.getByRole('button', { name: 'Plan Museum, Tuesday at 5:30 PM' }).click();
  await doubleTap(page.getByRole('button', { name: 'Plan it' }));
  await expect(page.getByText('Planned for today at 5:30 PM')).toBeVisible();
  await expect(idea).toHaveCount(0);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Museum, 5:30 PM/ })).toHaveCount(1);
});

test('a tap on the strip of a resolution adds one, and minus takes it off', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Run', 'Add a resolution');
  const less = page.getByRole('button', { name: 'One less, Run' });
  await expect(strip(page, 'Run')).toHaveAccessibleName('Run, 0 of 2 this week. Add one');
  await expect(less).toBeDisabled();
  await strip(page, 'Run').click();
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
  // Quick taps all count.
  await doubleTap(strip(page, 'Run'));
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 3 of 2/);
  await less.click();
  await less.click();
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
  expect(await ask(page, 'SELECT SUM(amount) FROM life_progress')).toBe(1);
  await strip(page, 'Run').focus();
  await page.keyboard.press('Enter');
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 2 of 2/);
  // The number can also be corrected on its page.
  await page.getByRole('button', { name: 'Change Run' }).click();
  await page.getByRole('group', { name: 'Done this week' }).getByRole('button', { name: 'One less' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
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
  // Week showed where it is.
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  const asked = page.getByRole('region', { name: 'Did it happen?' });
  await asked.getByRole('button', { name: 'Yes' }).click();
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 1 of 2/);
  // The way back must be for the answer, not for the event that was added before it.
  await expect(page.getByText('Run: counted')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(strip(page, 'Run')).toHaveAccessibleName(/^Run, 0 of 2/);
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
  // Week showed where it is.
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await wish(page, 'Planned for Tuesday at 1 PM').getByRole('button', { name: 'Museum', exact: true }).click();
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
  await expect(page.getByText('In Life: Run twice a week')).toBeVisible();
  await page.getByRole('button', { name: 'Details' }).click();
  await page.getByLabel('Resolution', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Give it a name first.')).toBeVisible();
  await page.getByLabel('Resolution', { exact: true }).fill('Jog');
  await page.getByLabel('How many times').fill('3');
  await page.getByRole('radio', { name: 'Month' }).check();
  await expect(page.getByText('In Life: Jog three times a month')).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(strip(page, 'Jog')).toHaveAccessibleName('Jog, 0 of 3 this month. Add one');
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
  await askedFor(page, 'An idea for your free time');
});

test('a plan is asked about for three days, and then no more', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addAnHour(page, 'Pottery class');
  await planButton(page, 'Pottery class').click();
  await page.getByRole('button', { name: 'Plan it' }).click();
  await expect(wish(page, 'Pottery class')).toContainText('Planned for today');
  await stored(page);
  const asked = page.getByRole('region', { name: 'Did it happen?' });
  await page.clock.setFixedTime(new Date('2026-12-30T11:05:00-05:00'));
  await page.reload();
  await askedFor(page, 'Did it happen?');
  await page.clock.setFixedTime(new Date('2026-12-31T11:05:00-05:00'));
  await page.reload();
  await askedFor(page, 'An idea for your free time').catch(() => expect(page.getByText('That’s all for now.')).toBeVisible());
  await expect(asked).toHaveCount(0);
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Life' })).toBeVisible();
  await expect(asked).toHaveCount(0);
});

test('something without a length is asked how long, and then has times', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'See the northern lights');
  await expect(planButton(page, 'See the northern lights')).toHaveCount(0);
  await page.getByRole('button', { name: 'Plan See the northern lights', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'See the northern lights' });
  await sheet.getByRole('radio', { name: '3 h' }).check();
  // So much fits only at the weekend.
  await expect(sheet.getByRole('radio', { name: /^(Today|Tomorrow|Monday|Saturday)/ })).toHaveCount(2);
  await sheet.getByRole('radio', { name: '30 min' }).check();
  await sheet.getByRole('radio', { name: /^Today/ }).check();
  await sheet.getByRole('button', { name: 'Plan it' }).click();
  await expect(page.getByText('Planned for today at 10 AM').first()).toBeVisible();
  await page.locator('.toast').getByRole('button', { name: 'See it' }).click();
  await expect(page.getByRole('button', { name: /^See the northern lights, 10:00 AM to 10:30 AM/ })).toBeVisible();
});

test('without any free time, a day can be picked', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Cross the Alps');
  await change(page, 'UPDATE life_items SET estimate_minutes = 720;');
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Plan Cross the Alps', exact: true }).click();
  await expect(page.getByText('There is no free time for it in the next seven days.')).toBeVisible();
  await page.getByRole('button', { name: 'Pick a day' }).click();
  await expect(page.getByLabel('What')).toHaveValue('Cross the Alps');
});

test('how long something takes is chosen, and a time for it is as long', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  await addToLife(page, 'Museum');
  await page.getByRole('button', { name: 'Museum', exact: true }).click();
  await page.getByRole('radio', { name: '2 h', exact: true }).check();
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
  await page.getByRole('radio', { name: 'Month' }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(strip(page, 'Swim')).toHaveAccessibleName(/^Swim, 0 of 3/);
});
