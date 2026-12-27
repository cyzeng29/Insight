import { ApiError, type InsightApi } from '../platform/api.ts';
import type { Db } from '../platform/db.ts';
import { pretendApi } from './pretendApi.ts';
import { isMadeUp } from './start.ts';

/** The pretend AI answers made-up entries only. The lab has no server, so for real writing there is no AI. */
export function labApi(db: Db): InsightApi {
  const pretend = pretendApi();
  const check = async () => {
    if (!(await isMadeUp(db))) throw new ApiError('ai_unavailable');
  };
  return {
    ...pretend,
    async question(request) {
      await check();
      return pretend.question(request);
    },
    async plan(request) {
      await check();
      return pretend.plan(request);
    },
  };
}
