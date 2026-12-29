import type { z } from 'zod';
import {
  ErrorReply,
  InstallReply,
  PlanReply,
  QuestionReply,
  type ErrorCode,
  type PlanRequest,
  type QuestionRequest,
} from '../../../shared/contracts.ts';

export type ApiErrorCode = ErrorCode | 'offline';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly retryAfter: number | undefined;

  constructor(code: ApiErrorCode, retryAfter?: number) {
    super(code);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** AI permission is off, so nothing was sent. */
export class AiOff extends ApiError {
  constructor() {
    super('ai_unavailable');
  }
}

/** Keeps one text: the token in use, then any the server still has to delete, with spaces between them. */
export interface TokenStore {
  get(): Promise<string | null>;
  set(token: string | null): Promise<void>;
}

export interface InsightApi {
  question(request: QuestionRequest): Promise<QuestionReply>;
  /** Chooses pages for a question, by their place in the list. Only the lab's made-up AI does. The app chooses for a real one. */
  pages?(entries: QuestionRequest['entries']): Promise<number[] | null>;
  plan(request: PlanRequest): Promise<PlanReply>;
  /** Stops using the server's record of this phone, and deletes it. */
  forget(): Promise<void>;
  /** Deletes records that `forget` could not delete, such as without a connection. */
  finishForgetting(): Promise<void>;
}

interface Options {
  baseUrl: string;
  tokens: TokenStore;
  /** Whether the user lets AI read their words. Asked before every request that holds any. Without it, none is sent. */
  allowed?: () => Promise<boolean>;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
}

const TIMEOUT_MS = 30_000;
const LONGEST_WAIT_S = 20;

export function createApi({
  baseUrl,
  tokens,
  allowed = async () => false,
  fetch: fetcher = (...args) => fetch(...args),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Options): InsightApi {
  async function send(method: string, path: string, token: string | null, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetcher(baseUrl + path, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ApiError('offline');
    }
    const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
    if (response.ok) return data;
    const failure = ErrorReply.safeParse(data);
    if (!failure.success) throw new ApiError('ai_unavailable');
    throw new ApiError(failure.data.error.code, failure.data.error.retryAfter);
  }

  /** Changes to the stored tokens happen one after another, so that none is lost. */
  let turn: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = turn.then(work);
    turn = result.catch(() => {});
    return result;
  }
  async function stored() {
    const [current = '', ...forgotten] = ((await tokens.get()) ?? '').split(' ');
    return { current, forgotten };
  }
  const store = (current: string, forgotten: string[]) => tokens.set([current, ...forgotten].join(' ') || null);

  async function checkPermission(): Promise<void> {
    if (!(await allowed())) throw new AiOff();
  }

  /** The token to use. Registers this phone if there is none, or if the server refused the one we have. */
  const getToken = (refused?: string): Promise<string> =>
    inTurn(async () => {
      const { current, forgotten } = await stored();
      if (current && current !== refused) return current;
      await checkPermission();
      const { token } = read(InstallReply, await send('POST', '/v1/installs', null));
      await store(token, forgotten);
      return token;
    });

  async function ask<T>(path: string, body: unknown, reply: z.ZodType<T>): Promise<T> {
    let token = await getToken();
    let registered = false;
    let waited = false;
    for (;;) {
      await checkPermission();
      try {
        return read(reply, await send('POST', path, token, body));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === 'unknown_install' && !registered) {
          registered = true;
          token = await getToken(token);
        } else if (error.code === 'busy' && !waited && (error.retryAfter ?? 5) <= LONGEST_WAIT_S) {
          waited = true;
          await wait((error.retryAfter ?? 5) * 1000);
        } else {
          throw error;
        }
      }
    }
  }

  async function finishForgetting(): Promise<void> {
    for (const token of (await inTurn(stored)).forgotten) {
      try {
        await send('DELETE', '/v1/installs/current', token);
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'unknown_install') throw error;
      }
      await inTurn(async () => {
        const { current, forgotten } = await stored();
        await store(current, forgotten.filter((one) => one !== token));
      });
    }
  }

  return {
    question: (request) => ask('/v1/question', request, QuestionReply),
    plan: (request) => ask('/v1/plan', request, PlanReply),
    async forget() {
      await inTurn(async () => {
        const { current, forgotten } = await stored();
        if (current) await store('', [...forgotten, current]);
      });
      await finishForgetting();
    },
    finishForgetting,
  };
}

function read<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new ApiError('ai_unavailable');
  return result.data;
}
