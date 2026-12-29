import { expect, test, type Page } from '@playwright/test';
import { askedFor, fakeServer, setUp, shown, stored, write } from './helpers.ts';
import { addEntry, ask, change } from './saved.ts';

const RUN = `INSERT INTO life_items (id, type, title, target_count, target_period, created_at) VALUES ('r', 'resolution', 'Run', 2, 'week', '2026-12-01T12:00:00.000Z');
  INSERT INTO events (id, title, kind, date, start_time, end_time, time_zone, all_day, repeat_days, life_item_id)
  VALUES ('e', 'Run', 'life', '2026-12-26', '07:00', '07:45', 'America/Detroit', 0, '[]', 'r');`;
const BOWL = `INSERT INTO life_items (id, type, title, estimate_minutes, created_at) VALUES ('b', 'bucket', 'Throw a pottery bowl', 60, '2026-12-01T12:00:00.000Z');
  INSERT INTO events (id, title, kind, date, start_time, end_time, time_zone, all_day, repeat_days, life_item_id)
  VALUES ('p', 'Throw a pottery bowl', 'life', '2026-12-29', '13:00', '14:00', 'America/Detroit', 0, '[]', 'b');`;

async function begin(page: Page, sql: string, at: string) {
  await fakeServer(page);
  await setUp(page);
  await page.clock.setFixedTime(new Date(at));
  await change(page, sql);
}
const asked = (page: Page) => page.getByRole('region', { name: 'Did it happen?' });

test('what was written that day is shown, and counts only after a tap, for its own week', async ({ page }) => {
  await begin(page, RUN + addEntry('x', '2026-12-26', 'Ran past my old school. It is so small.'), '2026-12-29T10:00:00-05:00');
  await askedFor(page, 'Did it happen?');
  await expect(asked(page)).toContainText('Ran past my old school.');
  await expect(asked(page)).toContainText('Count Saturday’s run?');
  expect(await ask(page, 'SELECT COUNT(*) FROM life_progress')).toBe(0);
  await asked(page).getByRole('button', { name: 'Count it' }).click();
  await expect(shown(page, 'Run: counted for last week')).toBeVisible();
  expect(await ask(page, 'SELECT SUM(amount) FROM life_progress')).toBe(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await asked(page).getByRole('button', { name: 'Not that one' }).click();
  await expect(asked(page)).toHaveCount(0);
  expect(await ask(page, 'SELECT SUM(amount) FROM life_progress')).toBe(0);
});

test('a plan in the journal, or a page kept out for care, leaves the ordinary question', async ({ page }) => {
  await begin(
    page,
    RUN + addEntry('x', '2026-12-26', 'If I ran tomorrow I would sleep.') + addEntry('y', '2026-12-26', 'Ran along the river.', 'flagged'),
    '2026-12-29T10:00:00-05:00',
  );
  await askedFor(page, 'Did it happen?');
  await expect(asked(page).getByRole('button', { name: 'Yes' })).toBeVisible();
  await expect(asked(page)).not.toContainText('Ran along');
});

test('after a ticket, the question is about it, and the answer is kept in Done', async ({ page }) => {
  await begin(page, BOWL, '2026-12-29T15:00:00-05:00');
  const question = page.getByRole('button', { name: 'You planned to throw a pottery bowl today. What came of it?' });
  // It just ended, so that is asked first.
  await askedFor(page, 'Question of the day');
  await question.click();
  await write(page, 'Crooked. I threw a pottery bowl today, and I kept it.');
  await expect(shown(page, 'Entry saved')).toBeVisible();
  await page.clock.runFor(3000);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  // It was set aside, and waits in the quiet line.
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: 'Did it happen?' }).click();
  await expect(asked(page)).toContainText('Is “Throw a pottery bowl” done?');
  await asked(page).getByRole('button', { name: 'Mark as done' }).click();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await page.getByRole('button', { name: 'Done 1' }).click();
  await page.getByRole('button', { name: /^Throw a pottery bowl, done/ }).click();
  await expect(page.getByRole('region', { name: 'What you wrote' })).toContainText('Crooked.');
  await expect(page.getByRole('region', { name: 'That day' })).toHaveCount(0);
});

test('"No" takes the question about it away again', async ({ page }) => {
  await begin(page, BOWL, '2026-12-29T15:00:00-05:00');
  const question = page.getByRole('button', { name: /^You planned to throw/ });
  await asked(page).getByRole('button', { name: 'No', exact: true }).click();
  await expect(shown(page, /^Question number/)).toBeVisible();
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await askedFor(page, 'Question of the day');
  await expect(question).toBeVisible();
  // Another question takes its place for good.
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Another question' }).click();
  await expect(shown(page, /^Question number/)).toBeVisible();
  await stored(page);
  await page.reload();
  await askedFor(page, 'Question of the day');
  await expect(shown(page, /^Question number/)).toBeVisible();
});

test('on a hard day neither is asked', async ({ page }) => {
  await begin(page, RUN + BOWL + addEntry('x', '2026-12-26', 'Ran past my old school.') + `INSERT INTO settings (key, value) VALUES ('supportDate', '"2026-12-29"');`, '2026-12-29T15:00:00-05:00');
  await expect(page.getByRole('link', { name: 'call 988' })).toBeVisible();
  await page.getByRole('button', { name: 'Life', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Life' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Run, 0 of 2/ })).toBeVisible();
  await expect(asked(page)).toHaveCount(0);
  await expect(shown(page, 'What came of it?')).toHaveCount(0);
});
