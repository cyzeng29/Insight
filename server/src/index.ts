import type { D1Database } from '@cloudflare/workers-types';
import type { z } from 'zod';
import { PlanRequest, QuestionRequest } from '../../shared/contracts.ts';
import { Failure } from './errors.ts';
import { askGroq, type AiRequest } from './groq.ts';
import { createInstall, deleteInstall, requireInstall } from './installs.ts';
import { countUse, giveBack, LIMITS } from './limits.ts';
import { planPrompt } from './plan.ts';
import { questionPrompt } from './question.ts';

export interface Env {
  DB: D1Database;
  GROQ_API_KEY: string;
}

interface Tools {
  fetch: typeof fetch;
  now: () => Date;
}

const APP_ORIGINS = ['capacitor://localhost', 'http://localhost:5173'];
const MAX_BODY_CHARS = 20_000;

/** Facts about a request that are safe to log. Never put anything a person wrote in here. */
interface LogFacts {
  tokens?: number;
}

type Route = (request: Request, env: Env, tools: Tools, log: LogFacts) => Promise<Response>;

function aiRoute<In, Out>(
  kind: 'question' | 'plan',
  input: z.ZodType<In>,
  prompt: (body: In) => AiRequest<Out>,
): Route {
  return async (request, env, tools, log) => {
    const id = await requireInstall(env.DB, request);
    const body = await readBody(request, input);
    const now = tools.now();
    await countUse(env.DB, now, id, kind, LIMITS[kind]);
    try {
      await countUse(env.DB, now, 'all', 'ai', LIMITS.all);
    } catch (error) {
      await giveBack(env.DB, now, id, kind);
      throw error;
    }
    try {
      const { value, tokens } = await askGroq(prompt(body), env.GROQ_API_KEY, tools.fetch);
      log.tokens = tokens;
      return Response.json(value);
    } catch (error) {
      // A bad reply used up a real Groq request. Giving it back would let one phone use up everyone's day.
      if (!(error instanceof Failure && error.code === 'bad_ai_reply')) {
        await giveBack(env.DB, now, id, kind);
        await giveBack(env.DB, now, 'all', 'ai');
      }
      throw error;
    }
  };
}

const ROUTES: Record<string, Route> = {
  'POST /v1/installs': async (request, env, tools) => {
    const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const token = await createInstall(env.DB, tools.now(), address, env.GROQ_API_KEY);
    return Response.json({ token }, { status: 201 });
  },
  'DELETE /v1/installs/current': async (request, env) => {
    await deleteInstall(env.DB, await requireInstall(env.DB, request));
    return new Response(null, { status: 204 });
  },
  'POST /v1/question': aiRoute('question', QuestionRequest, questionPrompt),
  'POST /v1/plan': aiRoute('plan', PlanRequest, planPrompt),
};

async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  try {
    const decoder = new TextDecoder();
    let text = '';
    // Read in pieces, so that a huge body is dropped before it fills the server's memory.
    for await (const chunk of request.body!) {
      text += decoder.decode(chunk, { stream: true });
      if (text.length > MAX_BODY_CHARS) throw new Failure('invalid_request');
    }
    return schema.parse(JSON.parse(text));
  } catch {
    throw new Failure('invalid_request');
  }
}

export async function handle(
  request: Request,
  env: Env,
  tools: Tools = { fetch: (...args) => fetch(...args), now: () => new Date() },
): Promise<Response> {
  if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }), request);

  const started = Date.now();
  const name = `${request.method} ${new URL(request.url).pathname}`;
  const route = Object.hasOwn(ROUTES, name) ? ROUTES[name] : undefined;
  const log: LogFacts = {};
  let response: Response;
  try {
    if (!route) throw new Failure('not_found');
    response = await route(request, env, tools, log);
  } catch (error) {
    // Unexpected errors are not logged in detail, because their message could hold someone's text.
    response = (error instanceof Failure ? error : new Failure('ai_unavailable')).toResponse();
  }
  console.log(
    JSON.stringify({
      time: tools.now().toISOString(),
      route: route ? name : 'unknown',
      status: response.status,
      ms: Date.now() - started,
      ...log,
    }),
  );
  return withCors(response, request);
}

function withCors(response: Response, request: Request): Response {
  const origin = request.headers.get('Origin');
  response.headers.set('Vary', 'Origin');
  if (origin && APP_ORIGINS.includes(origin)) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Methods', 'POST, DELETE');
    response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.headers.set('Access-Control-Max-Age', '86400');
  }
  return response;
}

export default { fetch: (request: Request, env: Env) => handle(request, env) };
