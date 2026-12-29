import { faultsOf, isHeavy, plainQuestion, type Asked, type Page } from '../core/ask.ts';
import { formatDate } from '../core/dates.ts';
import { readPlans } from '../core/planWords.ts';
import type { InsightApi } from '../platform/api.ts';
import { fitting, subjectOf } from './prepared.ts';
import { isSample } from './sample.ts';

/** Stands in for the server and its AI. Nothing leaves the device. */
export function pretendApi(): InsightApi {
  const think = () => new Promise((resolve) => setTimeout(resolve, 500));
  return {
    async question(request) {
      await think();
      return { kind: 'question', ...(choose(request.entries, request.avoid) ?? plainQuestion(request.entries, request.avoid)) };
    },
    async plan({ text, today }) {
      await think();
      return { items: readPlans(text, today) };
    },
    async forget() {},
    async finishForgetting() {},
  };
}

/**
 * The next prepared question that was not asked before, and is about something else than the last two.
 * Null if none is left. A page of somebody's own is asked about first, and then it is the turn of a prepared one again.
 */
export function choose(pages: Page[], earlier: string[]): Asked | null {
  const [newest] = pages;
  // Nothing is brought up beside a hard page. The plain question stays with it.
  if (!newest || isHeavy(newest)) return null;
  const named = new RegExp(`\\b${formatDate(newest.date, { month: 'long', day: 'numeric' })}\\b`);
  if (!isSample(newest.text) && !named.test(earlier[0] ?? '')) return null;
  const all = fitting(pages);
  const recent = earlier.slice(0, 2).map((text) => subjectOf(text));
  const fresh = all.filter(({ text }) => !earlier.includes(text));
  // Each day starts at another place in the list.
  const start = Math.round(Date.parse(newest.date) / 86_400_000 + earlier.length) % Math.max(1, fresh.length);
  const turned = [...fresh.slice(start), ...fresh.slice(0, start)];
  const good = ({ text, from }: Asked) => faultsOf(text, from.map((n) => pages[n]!), earlier).length === 0;
  const best = turned.find((one) => !recent.includes(one.subject) && good(one)) ?? turned.find(good);
  return best ? { text: best.text, from: best.from } : null;
}
