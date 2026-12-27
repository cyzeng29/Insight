import { z } from 'zod';
import { Failure } from './errors.ts';

const MODEL = 'openai/gpt-oss-20b';
const TIMEOUT_MS = 20_000;
/** Groq asks for a short wait at its per-minute limit and a long one at its daily limit. */
const LONGEST_SHORT_WAIT_S = 120;

const GroqReply = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});

export interface AiRequest<T> {
  name: string;
  system: string;
  user: string;
  /** Groq's strict mode needs every property required and no others allowed. */
  jsonSchema: Record<string, unknown>;
  reply: z.ZodType<T>;
  temperature: number;
  maxTokens: number;
}

export interface AiResult<T> {
  value: T;
  tokens: number;
}

export async function askGroq<T>(request: AiRequest<T>, apiKey: string, fetcher: typeof fetch): Promise<AiResult<T>> {
  let response: Response;
  let text: string;
  try {
    response = await fetcher('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        temperature: request.temperature,
        max_completion_tokens: request.maxTokens,
        reasoning_effort: 'low',
        response_format: {
          type: 'json_schema',
          json_schema: { name: request.name, strict: true, schema: request.jsonSchema },
        },
      }),
    });
    text = await response.text();
  } catch {
    throw new Failure('ai_unavailable');
  }

  if (response.status === 429) {
    const wait = Math.ceil(Number(response.headers.get('retry-after'))) || 30;
    throw new Failure(wait > LONGEST_SHORT_WAIT_S ? 'daily_limit' : 'busy', wait);
  }
  // Groq answers 400 when the model could not produce the requested shape.
  if (response.status === 400) throw new Failure('bad_ai_reply');
  if (!response.ok) throw new Failure('ai_unavailable');

  try {
    const data = GroqReply.parse(JSON.parse(text));
    return {
      value: request.reply.parse(JSON.parse(data.choices[0]!.message.content)),
      tokens: (data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0),
    };
  } catch {
    throw new Failure('bad_ai_reply');
  }
}
