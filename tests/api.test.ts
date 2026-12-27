import { beforeEach, expect, test } from 'vitest';
import { createApi, type InsightApi } from '../app/src/platform/api.ts';

type Reply = { status: number; body?: unknown } | Error;
let replies: Reply[];
let requests: { url: string; method: string; token: string | null }[];
let token: string | null;
let waits: number[];
let api: InsightApi;

beforeEach(() => {
  replies = [];
  requests = [];
  waits = [];
  token = 'saved';
  api = createApi({
    baseUrl: 'https://server.test',
    tokens: { get: async () => token, set: async (next) => void (token = next) },
    wait: async (ms) => void waits.push(ms),
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      requests.push({ url: String(url), method: init?.method ?? 'GET', token: headers.get('Authorization') });
      const reply = replies.shift();
      if (!reply) throw new Error('unexpected request');
      if (reply instanceof Error) throw reply;
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
    },
  });
});

const ask = () => api.question({ entries: [{ date: '2026-12-27', text: 'hi' }], avoid: [] });
const good = { status: 200, body: { kind: 'question', text: 'Why?' } };
const failure = (status: number, code: string, retryAfter?: number) => ({ status, body: { error: { code, retryAfter } } });

test('registers the phone before its first request', async () => {
  token = null;
  replies = [{ status: 201, body: { token: 'fresh' } }, good];
  expect(await ask()).toEqual({ kind: 'question', text: 'Why?' });
  expect(token).toBe('fresh');
  expect(requests.map((r) => r.token)).toEqual([null, 'Bearer fresh']);
});

test('registers again once when the server does not know the phone', async () => {
  replies = [failure(401, 'unknown_install'), { status: 201, body: { token: 'fresh' } }, good];
  expect(await ask()).toMatchObject({ kind: 'question' });
  replies = [failure(401, 'unknown_install'), { status: 201, body: { token: 'x' } }, failure(401, 'unknown_install')];
  await expect(ask()).rejects.toMatchObject({ code: 'unknown_install' });
});

test('waits and tries once more when the server is busy', async () => {
  replies = [failure(429, 'busy', 7), good];
  expect(await ask()).toMatchObject({ kind: 'question' });
  expect(waits).toEqual([7000]);
  replies = [failure(429, 'busy', 7), failure(429, 'busy', 7)];
  await expect(ask()).rejects.toMatchObject({ code: 'busy' });
});

test('does not retry when the day’s limit is used up', async () => {
  replies = [failure(429, 'daily_limit', 3600)];
  await expect(ask()).rejects.toMatchObject({ code: 'daily_limit' });
  expect(requests).toHaveLength(1);
});

test('reports no connection', async () => {
  replies = [new TypeError('Failed to fetch')];
  await expect(ask()).rejects.toMatchObject({ code: 'offline' });
});

test.each([
  { status: 200, body: { kind: 'question' } },
  { status: 500, body: 'oops' },
])('treats an unexpected reply as unavailable', async (reply) => {
  replies = [reply];
  await expect(ask()).rejects.toMatchObject({ code: 'ai_unavailable' });
});

test('forgets this phone', async () => {
  replies = [{ status: 204 }];
  await api.forget();
  expect(requests[0]).toMatchObject({ method: 'DELETE', token: 'Bearer saved' });
  expect(token).toBeNull();
  await api.forget();
  expect(requests).toHaveLength(1);
});
