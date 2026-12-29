import { expect, type Locator, type Page, type Route } from '@playwright/test';

export const SERVER = 'http://localhost:8787';

/** A pretend Insight+ server. No real AI is involved in these tests. */
export async function fakeServer(page: Page) {
  const state = {
    asked: [] as { entries: { date: string; text: string }[]; avoid: string[] }[],
    planned: [] as { text: string; today: string }[],
    plan: { items: [] } as { items: unknown[] },
    forgotten: 0,
    question: (n: number): { status: number; body: unknown } => ({ status: 200, body: { kind: 'question', text: `Question number ${n}?` } }),
  };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  await page.route(`${SERVER}/**`, async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const send = (status: number, body?: unknown) =>
      route.fulfill({ status, headers: cors, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
    if (request.method() === 'OPTIONS') return send(204);
    if (path === '/v1/installs') return send(201, { token: 'test' });
    if (path === '/v1/installs/current') {
      state.forgotten++;
      return send(204);
    }
    if (path === '/v1/question') {
      state.asked.push(request.postDataJSON());
      const reply = state.question(state.asked.length);
      return send(reply.status, reply.body);
    }
    if (path === '/v1/plan') {
      state.planned.push(request.postDataJSON());
      return send(200, state.plan);
    }
    return send(404, { error: { code: 'not_found' } });
  });
  return state;
}

/** Every test starts on Sunday, December 27, 2026 at 9:41 in the morning, in Detroit. */
export const NOW = new Date('2026-12-27T09:41:00-05:00');

export const planItem = (over: Record<string, unknown>) => ({
  title: 'Item', kind: 'work', sourceText: '', date: null, weekday: null, startTime: null, endTime: null, allDay: false,
  repeatDays: [], repeatUntil: null, resolution: null, unclear: [], ...over,
});

/** A test browser has no microphone to listen with, so its own recognition always says no. Pretend ones stay. */
const noMicrophone = (page: Page) =>
  page.addInitScript(() => {
    const at = window as unknown as Record<string, unknown>;
    // A test can also have taken it away.
    if (!/native code/.test(String(at.webkitSpeechRecognition))) return;
    at.SpeechRecognition = at.webkitSpeechRecognition = class {
      onerror?: (event: { error: string }) => void;
      onend?: () => void;
      start() {
        this.onerror?.({ error: 'not-allowed' });
        this.onend?.();
      }
      stop() {}
    };
  });

export async function setUp(page: Page, { mind = 'whether to change majors', ai = true } = {}) {
  await page.clock.install({ time: NOW });
  await noMicrophone(page);
  await page.goto('/');
  await page.getByLabel('What should I call you?').fill('Colin');
  await page.getByLabel('What has been on your mind?').fill(mind);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: ai ? 'Yes, use AI' : 'No, keep AI off' }).click();
  // On a hard day, the support card stands there instead of the greeting.
  await expect(page.getByRole('heading', { name: /Colin|^Today$/ })).toBeVisible();
  await still(page);
}

export async function write(page: Page, text: string) {
  await page.getByLabel('Your entry').fill(text);
  await page.getByRole('button', { name: 'Save' }).click();
}

export async function openWriting(page: Page) {
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: /^(Blank page|Write)$/ }).last().click();
}

/** Waits until everything saved so far is in the browser's storage, by queueing behind it. */
export const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('insight');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const turn = open.result.transaction('files', 'readwrite');
          turn.oncomplete = () => (open.result.close(), resolve());
          turn.onerror = () => reject(turn.error);
          turn.objectStore('files').get('db');
        };
      }),
  );

/** Today asks one thing at a time. This sets things aside until this one is asked. */
export async function askedFor(page: Page, name: string) {
  const one = page.locator('.asks').getByRole('region', { name });
  await expect(page.locator('.asks')).toBeVisible();
  await expect(async () => {
    await still(page);
    if (await one.isVisible()) return;
    await page.locator('.asks').getByRole('button', { name: /^Not (now|this week)$/ }).click({ timeout: 500 });
    await expect(one).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 8000 });
  return one;
}

/** Text on the screen in front. Covered pages stay in the document, out of sight. */
export const shown = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true });

/** Waits until the screen has glided in and stands where it stays. */
export const still = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('.leaving') && document.getAnimations().every((one) => one.playState !== 'running' || one.effect?.getTiming().iterations === Infinity));

/** Two taps with nothing in between, as with a nervous finger while the phone is still saving. */
export const doubleTap = (button: Locator) =>
  button.evaluate((element: HTMLElement) => {
    element.click();
    element.click();
  });

/** Every later save fails, until `page.evaluate(() => window.fixStorage())`. */
export const breakStorage = (page: Page) =>
  page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new Error('The disk is full');
    };
    Object.assign(window, { fixStorage: () => (IDBObjectStore.prototype.put = put) });
  });
