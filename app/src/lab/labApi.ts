import { ApiError, type InsightApi } from '../platform/api.ts';
import type { Db } from '../platform/db.ts';
import { choose, pretendApi } from './pretendApi.ts';
import { isMadeUp } from './start.ts';

/** The pretend AI asks about made-up entries only: the lab has no server. Plans are read on the phone, so that works for all. */
export function labApi(db: Db): InsightApi {
  const pretend = pretendApi();
  const check = async () => {
    if (!(await isMadeUp(db))) throw new ApiError('ai_unavailable');
  };
  return {
    ...pretend,
    async question(request) {
      await check();
      // The app names the last few only. Here no question may ever come back.
      return pretend.question({ ...request, avoid: await asked(db) });
    },
    async pages(entries) {
      await check();
      return choose(entries, await asked(db))?.from ?? null;
    },
  };
}

/** Every question so far, the newest first. */
const asked = async (db: Db): Promise<string[]> =>
  (await db.all<{ text: string }>('SELECT text FROM questions ORDER BY created_at DESC, rowid DESC')).map(({ text }) => text);
