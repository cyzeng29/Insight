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

export interface TokenStore {
  get(): Promise<string | null>;
  set(token: string | null): Promise<void>;
}

export interface InsightApi {
  question(request: QuestionRequest): Promise<QuestionReply>;
  plan(request: PlanRequest): Promise<PlanReply>;
  /** Deletes the server's record of this phone. */
  forget(): Promise<void>;
}

interface Options {
  baseUrl: string;
  tokens: TokenStore;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
}

const TIMEOUT_MS = 30_000;
const LONGEST_WAIT_S = 20;

export function createApi({
  baseUrl,
  tokens,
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

  async function register(): Promise<string> {
    const { token } = read(InstallReply, await send('POST', '/v1/installs', null));
    await tokens.set(token);
    return token;
  }

  async function ask<T>(path: string, body: unknown, reply: z.ZodType<T>): Promise<T> {
    let token = (await tokens.get()) ?? (await register());
    let registered = false;
    let waited = false;
    for (;;) {
      try {
        return read(reply, await send('POST', path, token, body));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === 'unknown_install' && !registered) {
          registered = true;
          token = await register();
        } else if (error.code === 'busy' && !waited && (error.retryAfter ?? 5) <= LONGEST_WAIT_S) {
          waited = true;
          await wait((error.retryAfter ?? 5) * 1000);
        } else {
          throw error;
        }
      }
    }
  }

  return {
    question: (request) => ask('/v1/question', request, QuestionReply),
    plan: (request) => ask('/v1/plan', request, PlanReply),
    async forget() {
      const token = await tokens.get();
      if (!token) return;
      try {
        await send('DELETE', '/v1/installs/current', token);
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'unknown_install') throw error;
      }
      await tokens.set(null);
    },
  };
}

function read<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new ApiError('ai_unavailable');
  return result.data;
}
