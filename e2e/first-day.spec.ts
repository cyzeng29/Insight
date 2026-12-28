import { expect, test } from '@playwright/test';
import { addEvent } from './hung.ts';
import { fakeServer, setUp } from './helpers.ts';
import { addEntry, change } from './saved.ts';

/** The tests start on a Sunday, when a week can be told. */
test('on the first day no empty pictures are offered, and the next day they are', async ({ page }) => {
  await fakeServer(page);
  await setUp(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const doors = ['Moons', 'Patterns', 'Your sky, all entries as moons'];
  await expect(page.locator('.day-card-title')).toBeVisible();
  await expect(button('Your week, in a minute')).toHaveCount(0);
  await button('Journal').click();
  await expect(page.locator('div.sky-link')).toBeVisible();
  for (const name of doors) await expect(button(name)).toHaveCount(0);
  await button('Life').click();
  await expect(page.getByRole('button', { name: /^Add the first one/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Done/ })).toHaveCount(0);
  await button('Week').click();
  await expect(button('Add something')).toBeVisible();
  for (const name of ['Your week, in a minute', 'The week as a mobile', 'See the balance', 'Borrow a day']) await expect(button(name)).toHaveCount(0);

  await change(page, [addEntry('y', '2026-12-26', 'Walked home the long way.'), addEvent('e', 'Lunch', 'life', '2026-12-26', '12:00', '13:00')].join('\n'));
  await expect(button('Your week, in a minute')).toBeVisible();
  await button('Journal').click();
  for (const name of doors) await expect(button(name)).toBeVisible();
  await button('Week').click();
  for (const name of ['Your week, in a minute', 'The week as a mobile', 'See the balance']) await expect(button(name)).toBeVisible();
});
