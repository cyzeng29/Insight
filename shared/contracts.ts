import { z } from 'zod';

/** The shapes the phone and the server agree on. */

export const MAX_ENTRY_CHARS = 2000;
export const MAX_SOURCES = 4;
export const MAX_AVOID = 5;

export const isoDate = z.iso.date();

export const QuestionRequest = z.object({
  entries: z
    .array(z.object({ date: isoDate, text: z.string().trim().min(1).max(MAX_ENTRY_CHARS) }))
    .min(1)
    .max(MAX_SOURCES),
  avoid: z.array(z.string().max(400)).max(MAX_AVOID),
});
export type QuestionRequest = z.infer<typeof QuestionRequest>;

export const QuestionReply = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('question'), text: z.string().trim().min(1).max(400) }),
  z.object({ kind: z.literal('support') }),
]);
export type QuestionReply = z.infer<typeof QuestionReply>;

export const InstallReply = z.object({ token: z.string().min(1) });

export const ErrorCode = z.enum([
  'invalid_request',
  'unknown_install',
  'not_found',
  'daily_limit',
  'busy',
  'bad_ai_reply',
  'ai_unavailable',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ErrorReply = z.object({
  error: z.object({ code: ErrorCode, retryAfter: z.number().optional() }),
});
