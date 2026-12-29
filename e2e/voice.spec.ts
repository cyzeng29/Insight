import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openWriting, planItem, setUp, shown, stored } from './helpers.ts';

/** A pretend recognizer of the browser. The test speaks with `say` and breaks it with `fail`. */
async function fakeBrowser(page: Page) {
  await page.addInitScript(() => {
    const at = window as unknown as Record<string, unknown>;
    class Fake {
      onstart?: () => void;
      onend?: () => void;
      onerror?: (event: { error: string }) => void;
      onresult?: (event: { results: unknown[] }) => void;
      done: unknown[] = [];
      start() {
        at.heard = this;
        at.starts = Number(at.starts ?? 0) + 1;
        // Only a start inside a tap counts as one.
        at.inTap = navigator.userActivation.isActive;
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
    }
    at.SpeechRecognition = at.webkitSpeechRecognition = Fake;
  });
}
const say = (page: Page, text: string, isFinal = false) =>
  page.evaluate(
    ([words, final]) => {
      const { heard } = window as unknown as { heard: { done: unknown[]; onresult(event: object): void } };
      const one = Object.assign([{ transcript: words }], { isFinal: final });
      heard.onresult({ results: [...heard.done, one] });
      if (final) heard.done.push(one);
    },
    [text, isFinal] as const,
  );
const fail = (page: Page, error: string) =>
  page.evaluate((what) => {
    const { heard } = window as unknown as { heard: { onerror(event: object): void; onend(): void } };
    heard.onerror({ error: what });
    heard.onend();
  }, error);
const starts = (page: Page) => page.evaluate(() => (window as { starts?: number }).starts ?? 0);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true });

test('the microphone in the dock listens straight away, and a stop reads the plan', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Plan').click();
  await expect(button(page, 'Stop')).toBeFocused();
  expect(await page.evaluate(() => (window as { inTap?: boolean }).inTap)).toBe(true);
  await expect(shown(page, 'Your browser may send the sound to its maker.')).toBeVisible();
  const field = page.getByLabel('Your plans');
  await say(page, 'dentist');
  await expect(field).toHaveValue('Dentist');
  await say(page, 'dentist Thursday');
  await expect(field).toHaveValue('Dentist Thursday');
  await say(page, 'dentist Thursday.', true);
  await say(page, 'standup');
  await button(page, 'Stop').click();
  // The last guess was never confirmed, and still counts.
  await expect(field).toHaveValue('Dentist Thursday. Standup');
  await expect(shown(page, 'I found no plans in that.')).toBeVisible();
  await expect(button(page, 'Talk')).toBeVisible();
});

test('one spoken sentence is one event, added with one tap', async ({ page }) => {
  await fakeBrowser(page);
  const server = await fakeServer(page);
  const said = 'Can I have today? I want at 5 p.m. no matter what event there is. I want to schedule a 30 minute run from 5 p.m. to 5:30.';
  server.plan = {
    items: [planItem({ title: 'Run', kind: 'life', sourceText: 'schedule a 30 minute run from 5 p.m. to 5:30', date: '2026-12-27', weekday: 'sun', startTime: '17:00', endTime: '17:30' })],
  };
  await setUp(page);
  await button(page, 'Plan').click();
  await say(page, said, true);
  await button(page, 'Stop').click();
  const run = page.getByRole('region', { name: 'Run' });
  await expect(run).toContainText(/Today\s*5 to 5:30 PM\s*Life/);
  await expect(run).not.toContainText('guess');
  await expect(shown(page, said)).toBeVisible();
  await button(page, 'Add').click();
  // Back on Today, where he started.
  await expect(page.getByRole('region', { name: 'Your day' })).toContainText('Run in 7 h');
});

test('with AI off the dock does not listen', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page, { ai: false });
  await button(page, 'Plan').click();
  await expect(button(page, 'Open Settings')).toBeVisible();
  expect(await starts(page)).toBe(0);
});

test('words go in at the cursor, typing goes on, and the draft survives', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  const field = page.getByLabel('Your entry');
  await field.fill('One. Three.');
  for (let i = 0; i < 7; i++) await field.press('ArrowLeft');
  await button(page, 'Talk').click();
  await say(page, 'and two');
  await expect(field).toHaveValue('One. And two Three.');
  await field.press('End');
  await field.pressSequentially(' Four');
  await say(page, 'and two and a half');
  await expect(field).toHaveValue('One. And two and a half Three. Four');
  // The page is closed in the middle of a sentence.
  await page.clock.runFor(800);
  await stored(page);
  await page.reload();
  await button(page, 'Journal').click();
  await expect(page.getByRole('region', { name: 'Unfinished' })).toContainText('One. And two and a half Three. Four');
});

test('the words so far are saved as soon as the app goes to the background', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Talk').click();
  await page.evaluate(() => {
    // The last words never come.
    (window as unknown as { heard: { stop(): void } }).heard.stop = () => {};
  });
  await say(page, 'half a sentence');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await stored(page);
  await page.reload();
  await button(page, 'Journal').click();
  await expect(page.getByRole('region', { name: 'Unfinished' })).toContainText('Half a sentence');
});

test('leaving the page ends the listening, and saving adds nothing later', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Talk').click();
  await say(page, 'a short day');
  await button(page, 'Save').click();
  await expect(shown(page, 'Entry saved')).toBeVisible();
  await say(page, 'a short day that should not come back');
  await page.clock.runFor(1500);
  await expect(page.getByRole('region', { name: 'Unfinished' })).toBeHidden();
  await expect(shown(page, 'A short day').first()).toBeVisible();
  await expect(shown(page, 'should not come back')).toHaveCount(0);
  // And with Back
  await button(page, 'Plan').click();
  await say(page, 'gym');
  await button(page, 'Back').click();
  await page.clock.runFor(1000);
  await button(page, 'Plan').click();
  await expect(page.getByLabel('Your plans')).toHaveValue('Gym');
  expect(await starts(page)).toBe(3);
});

for (const [error, words] of [
  ['not-allowed', 'The microphone is off for this page.'],
  ['audio-capture', 'No microphone was found.'],
  ['network', 'Speech needs a connection'],
  ['odd', 'The microphone stopped. What you said is kept.'],
] as const) {
  test(`says plainly what to do: ${error}`, async ({ page }) => {
    await fakeBrowser(page);
    await fakeServer(page);
    await setUp(page);
    await button(page, 'Plan').click();
    await fail(page, error);
    await expect(shown(page, words)).toBeVisible();
    // Typing goes on where talking did not work.
    await expect(page.getByLabel('Your plans')).toBeFocused();
    await expect(button(page, 'Talk')).toBeVisible();
  });
}

test('a microphone that never starts says so, and typing and another try are possible', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await page.evaluate(() => {
    // It opens, and nothing follows.
    const at = window as unknown as { SpeechRecognition: { prototype: { start(): void } }; starts?: number };
    at.SpeechRecognition.prototype.start = () => void (at.starts = (at.starts ?? 0) + 1);
  });
  await button(page, 'Plan').click();
  await expect(shown(page, /^(Starting the microphone…|Allow the microphone if you are asked\.)$/)).toBeVisible();
  await page.clock.runFor(8100);
  await expect(shown(page, /^(The microphone did not start|Not started yet)/)).toBeVisible();
  await page.getByLabel('Your plans').fill('Gym');
  await button(page, 'Try again').click();
  await expect.poll(() => starts(page)).toBe(2);
  await page.clock.fastForward(8100);
  await page.clock.fastForward(53_000);
  await expect(shown(page, 'The microphone did not start. You can type instead.')).toBeVisible();
  await expect(page.getByLabel('Your plans')).toHaveValue('Gym');
});

test('without a way to listen there is no button, only what to do', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, name, { value: undefined });
  });
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Journal').click();
  await expect(button(page, 'Write')).toBeVisible();
  await expect(button(page, 'Talk')).toHaveCount(0);
  await button(page, 'Write').click();
  await expect(shown(page, 'This browser cannot turn speech into text.')).toBeVisible();
  await expect(button(page, 'Talk')).toHaveCount(0);
  await expect(button(page, 'Face down')).toHaveCount(0);
});

/** The dictation of claude.ai. `answer` is what the viewer says to the question. */
async function fakeClaude(page: Page, answer = 'yes') {
  await page.addInitScript((said) => {
    const at = window as unknown as Record<string, unknown>;
    const on: Record<string, (event: object) => void> = {};
    at.tell = (name: string, event: object) => on[name]!(event);
    const keep = (name: string) => (handler: (event: object) => void) => ((on[name] = handler), () => {});
    const dictation = {
      start: () => {
        at.starts = Number(at.starts ?? 0) + 1;
        return said === 'yes' ? Promise.resolve() : Promise.reject({ code: said });
      },
      stop: async () => on.final!({ text: 'last words' }),
      onPartial: keep('partial'),
      onFinal: keep('final'),
      onState: keep('state'),
    };
    at.claude = { use: async (name: string) => (name === 'dictation' ? dictation : null) };
  }, answer);
}

test('on claude.ai its own dictation is used, and the last words are waited for', async ({ page }) => {
  await fakeClaude(page);
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Journal').click();
  await button(page, 'Talk').click();
  await expect(shown(page, 'Claude turns this into text.')).toBeVisible();
  await page.evaluate(() => (window as unknown as { tell(name: string, event: object): void }).tell('partial', { text: 'good eve' }));
  await expect(page.getByLabel('Your entry')).toHaveValue('Good eve');
  await button(page, 'Stop').click();
  await expect(page.getByLabel('Your entry')).toHaveValue('Last words');
});

test('on claude.ai a no is not asked about again', async ({ page }) => {
  await fakeClaude(page, 'not_granted');
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Plan').click();
  await expect(shown(page, 'The microphone is off for this page.')).toBeVisible();
  await expect(button(page, 'Talk')).toHaveCount(0);
  await button(page, 'Back').click();
  await button(page, 'Plan').click();
  await expect(page.getByLabel('Your plans')).toBeFocused();
  expect(await starts(page)).toBe(1);
});

test('a question on claude.ai that was only closed can come again', async ({ page }) => {
  await fakeClaude(page, 'dismissed');
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Plan').click();
  await expect(shown(page, 'Press Talk and choose Allow.')).toBeVisible();
  await button(page, 'Talk').click();
  await expect.poll(() => starts(page)).toBe(2);
});

// Face down

const tilt = (page: Page, beta: number) =>
  page.evaluate((angle) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: angle, gamma: 0, alpha: 0 })), beta);
async function turn(page: Page, beta: number) {
  await tilt(page, beta);
  await page.clock.runFor(400);
  await tilt(page, beta);
}

test('Face down: a dark screen that a key ends, with the words on the page', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Face down').click();
  const dark = page.getByRole('dialog', { name: 'Face down' });
  await expect(dark.getByText('Listening')).toBeVisible();
  await say(page, 'I can hear the rain');
  await page.keyboard.press('Space');
  await expect(dark).toBeHidden();
  await expect(page.getByLabel('Your entry')).toHaveValue('I can hear the rain');
  await expect(button(page, 'Talk')).toBeVisible();
  // Nothing is saved without the user.
  await expect(button(page, 'Save')).toBeEnabled();
});

test('Face down: turning the phone back ends it', async ({ page }) => {
  // Like an iPhone, some browsers ask first.
  await page.addInitScript(() => Object.assign(DeviceOrientationEvent, { requestPermission: async () => 'granted' }));
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Face down').click();
  const dark = page.getByRole('dialog', { name: 'Face down' });
  await expect(dark.getByText('Listening')).toBeVisible();
  await turn(page, 20);
  await expect(dark.getByText('Turn it back or tap to finish')).toBeVisible();
  await turn(page, 178);
  await say(page, 'on its face', true);
  // On its side is not yet back.
  await turn(page, 120);
  await expect(dark).toBeVisible();
  await turn(page, 30);
  await expect(dark).toBeHidden();
  await expect(page.getByLabel('Your entry')).toHaveValue('On its face');
});

test('Face down: losing the microphone keeps the words and says so', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Face down').click();
  await say(page, 'half a thought');
  await fail(page, 'odd');
  await expect(page.getByRole('dialog', { name: 'Face down' })).toBeHidden();
  await expect(page.getByLabel('Your entry')).toHaveValue('Half a thought');
  await expect(shown(page, 'The microphone stopped. What you said is kept.')).toBeVisible();
});

test('Talk, Face down and Talk again: every one adds a paragraph, and Undo takes back the last', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  const field = page.getByLabel('Your entry');
  const dark = page.getByRole('dialog', { name: 'Face down' });
  await field.fill('Typed first.');
  await button(page, 'Talk').click();
  await say(page, 'then I talked', true);
  await button(page, 'Stop').click();
  await button(page, 'Face down').click();
  await expect(dark.getByText('Listening')).toBeVisible();
  await say(page, 'then in the dark', true);
  await page.keyboard.press('Space');
  await expect(dark).toBeHidden();
  await button(page, 'Talk').click();
  await say(page, 'and once more', true);
  await button(page, 'Stop').click();
  const three = 'Typed first.\n\nThen I talked\n\nThen in the dark';
  await expect(field).toHaveValue(`${three}\n\nAnd once more`);
  await button(page, 'Undo').click();
  await expect(field).toHaveValue(three);
  await button(page, 'Put back').click();
  await expect(field).toHaveValue(`${three}\n\nAnd once more`);
  await button(page, 'Undo').click();
  // What is typed later stays, and the one before can go too.
  await field.press('End');
  await field.pressSequentially(' and typed');
  await button(page, 'Undo').click();
  await expect(field).toHaveValue('Typed first.\n\nThen I talked and typed');
});

test('Face down takes over from Talk without losing a word', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Talk').click();
  await say(page, 'half a');
  await button(page, 'Face down').click();
  const dark = page.getByRole('dialog', { name: 'Face down' });
  await expect(dark.getByText('Listening')).toBeVisible();
  await say(page, 'half a sentence', true);
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Your entry')).toHaveValue('Half a sentence');
  expect(await starts(page)).toBe(1);
});

test('after Talk went on in the dark, the next Talk still goes to the cursor', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  const field = page.getByLabel('Your entry');
  await button(page, 'Talk').click();
  await say(page, 'one three', true);
  await button(page, 'Face down').click();
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog', { name: 'Face down' })).toBeHidden();
  await field.click();
  await field.press('Control+Home');
  for (let i = 0; i < 3; i++) await field.press('ArrowRight');
  await button(page, 'Talk').click();
  await say(page, 'two', true);
  await expect(field).toHaveValue('One two three');
});

test('Face down waits for the last words of Talk', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  await button(page, 'Talk').click();
  // The last words take a moment, as with a real microphone.
  await page.evaluate(() => {
    const { heard } = window as unknown as { heard: { onend(): void; stop(): void } };
    (window as unknown as { old: object }).old = heard;
    heard.stop = () => {};
  });
  await say(page, 'the last wor');
  await button(page, 'Stop').click();
  await button(page, 'Face down').click();
  await say(page, 'the last words', true);
  await page.evaluate(() => (window as unknown as { old: { onend(): void } }).old.onend());
  await expect.poll(() => starts(page)).toBe(2);
  await expect(page.getByRole('dialog', { name: 'Face down' }).getByText('Listening')).toBeVisible();
  await say(page, 'in the dark', true);
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Your entry')).toHaveValue('The last words\n\nIn the dark');
});

test('an answer that is saved can be talked to again, from the Journal', async ({ page }) => {
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await button(page, 'Journal').click();
  await button(page, 'Write').click();
  await page.getByLabel('Your entry').fill('My answer.');
  await button(page, 'Save').click();
  await expect(shown(page, 'Entry saved')).toBeVisible();
  await button(page, 'Talk').click();
  await say(page, 'and one thing more', true);
  await expect(page.getByLabel('Your entry')).toHaveValue('My answer.\n\nAnd one thing more');
  await expect(button(page, 'Face down')).toBeVisible();
  await button(page, 'Save').click();
  await expect(shown(page, 'and one thing more').first()).toBeVisible();
});

test('the talk bar does not move the page, also with large text and less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 700 });
  await fakeBrowser(page);
  await fakeServer(page);
  await setUp(page);
  await openWriting(page);
  const box = () => page.locator('.notebook').filter({ visible: true }).boundingBox();
  const before = await box();
  await button(page, 'Talk').click();
  await expect(button(page, 'Stop')).toBeVisible();
  expect(await box()).toEqual(before);
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
