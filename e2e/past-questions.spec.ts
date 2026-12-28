import { expect, test, type Page } from '@playwright/test';
import { fakeServer, setUp, shown, write } from './helpers.ts';
import { ask } from './saved.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true });

/** Answers today's question, and comes back two days later. */
async function twoDaysLater(page: Page, answer = 'I like the building part.') {
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Journal').click();
  await expect(shown(page, 'Question number 1?')).toBeVisible();
  // Nothing was asked before today.
  await expect(button(page, 'Past questions')).toHaveCount(0);
  await button(page, 'Write').click();
  await write(page, answer);
  await expect(shown(page, answer).first()).toBeVisible();
  // The question for the next day is fetched quietly after saving. Leaving before it is there would lose it.
  await expect.poll(() => ask(page, 'SELECT COUNT(*) FROM questions')).toBe(2);
  await page.clock.setSystemTime(new Date('2026-12-29T20:00:00-05:00'));
  await page.reload();
}

test('an old question can be answered again, and the entry shows both answers', async ({ page }) => {
  await twoDaysLater(page);
  await button(page, 'Past questions').click();
  await expect(page.getByRole('heading', { name: 'Past questions' })).toBeVisible();
  const card = page.locator('li[data-on]');
  await expect(card).toContainText('Asked December 27, 2026');
  await expect(card).toContainText('Question number 1?');
  await expect(card).toContainText('I like the building part.');
  await card.getByRole('button', { name: 'Answer again' }).click();
  await expect(shown(page, 'I like the building part.')).toHaveCount(0);
  await page.getByText('What you wrote on December 27, 2026').click();
  await expect(shown(page, 'I like the building part.')).toBeVisible();
  await write(page, 'Now I also like the people.');
  await expect(shown(page, 'Then · December 27, 2026')).toBeVisible();
  await expect(shown(page, 'Now · December 29, 2026')).toBeVisible();
  // The old page shows the same two, and is unchanged.
  await page.getByRole('button', { name: /^Then/ }).click();
  await expect(page.getByRole('button', { name: /^Now · December 29, 2026 Now I also like/ })).toBeVisible();
  await expect(shown(page, 'I like the building part.')).toBeVisible();
  await button(page, 'Back').click();
  await button(page, 'Back').click();
  await expect(card).toContainText('2 answers');
  await expect(card).toContainText('Now I also like the people.');
});

test('the cards turn with the buttons and the keys', async ({ page }) => {
  await twoDaysLater(page);
  await button(page, 'Journal').click();
  // Two questions more that stay without an answer. The one for the day between was never answered either.
  for (const left of [2, 1]) await page.getByRole('button', { name: `Ask me something else (${left} left)` }).click();
  // The last one has to be here before the cards are opened. On a slow machine that takes a moment.
  await expect(page.getByRole('button', { name: /^(Ask me something else|Thinking…)/ })).toHaveCount(0);
  await button(page, 'Past questions').click();
  await expect(shown(page, '1 of 4')).toBeVisible();
  await expect(button(page, 'Previous question')).toBeDisabled();
  await button(page, 'Next question').click();
  await expect(shown(page, '2 of 4')).toBeVisible();
  await expect(page.locator('li[data-on]')).toContainText('Not answered yet');
  await button(page, 'Next question').press('ArrowRight');
  await expect(shown(page, '3 of 4')).toBeVisible();
  await button(page, 'Next question').press('Home');
  await expect(shown(page, '1 of 4')).toBeVisible();
  // Pressed on a card, the keys go on with the card that comes to the front.
  const answer = page.locator('li[data-on]').getByRole('button');
  await answer.press('ArrowRight');
  await expect(shown(page, '2 of 4')).toBeVisible();
  await expect(answer).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(shown(page, '3 of 4')).toBeVisible();
  await expect(page.getByPlaceholder('Search')).toHaveCount(0);
});

test('on a hard day nothing old is offered', async ({ page }) => {
  await twoDaysLater(page);
  await button(page, 'Journal').click();
  await expect(button(page, 'Past questions')).toBeVisible();
  await button(page, 'Blank page').click();
  await write(page, 'I want to die');
  await button(page, 'Close').click();
  await expect(button(page, 'Past questions')).toHaveCount(0);
  // The card for today makes room as well.
  await button(page, 'Today').click();
  await expect(button(page, 'Past questions')).toHaveCount(0);
});
