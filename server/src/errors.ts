import type { ErrorCode } from '../../shared/contracts.ts';

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  unknown_install: 401,
  not_found: 404,
  daily_limit: 429,
  busy: 429,
  bad_ai_reply: 502,
  ai_unavailable: 503,
};

export class Failure extends Error {
  readonly code: ErrorCode;
  readonly retryAfter: number | undefined;

  constructor(code: ErrorCode, retryAfter?: number) {
    super(code);
    this.code = code;
    this.retryAfter = retryAfter;
  }

  toResponse(): Response {
    const headers: Record<string, string> = this.retryAfter ? { 'Retry-After': String(this.retryAfter) } : {};
    return Response.json(
      { error: { code: this.code, retryAfter: this.retryAfter } },
      { status: STATUS[this.code], headers },
    );
  }
}
