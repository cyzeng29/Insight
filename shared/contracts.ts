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
  z.object({
    kind: z.literal('question'),
    text: z.string().trim().min(1).max(400),
    /** The entries it is about, by their place in the request. Without it, all of them. */
    from: z.array(z.number().int().min(0).max(MAX_SOURCES - 1)).min(1).max(MAX_SOURCES).optional(),
  }),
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

/** Monday first. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const Weekday = z.enum(WEEKDAYS);
export type Weekday = z.infer<typeof Weekday>;

export const PlanRequest = z.object({
  text: z.string().trim().min(1).max(1000),
  today: isoDate,
  timeZone: z.string().max(60),
});
export type PlanRequest = z.infer<typeof PlanRequest>;

/** Dates and times stay loose here. The phone checks them and asks about any that make no sense. */
export const PlanItem = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(['work', 'life']),
  sourceText: z.string().max(1000),
  date: z.string().nullable(),
  weekday: Weekday.nullable(),
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  allDay: z.boolean(),
  repeatDays: z.array(Weekday).max(7),
  repeatUntil: z.string().nullable(),
  resolution: z
    .object({
      title: z.string().trim().min(1).max(120),
      targetCount: z.number().int().min(1).max(1000),
      targetPeriod: z.enum(['week', 'month', 'year']),
    })
    .nullable(),
  unclear: z.array(z.enum(['date', 'startTime', 'endTime'])),
});
export type PlanItem = z.infer<typeof PlanItem>;

export const PlanReply = z.object({ items: z.array(PlanItem).max(12) });
export type PlanReply = z.infer<typeof PlanReply>;
