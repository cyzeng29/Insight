import { formatDate } from './dates.ts';
import type { DayPlan } from './schedule.ts';

/** The sentence at the top of a screen. The accent is set in slanted, colored letters. */
export interface Headline {
  lead: string;
  accent: string;
}

const NUMBERS = ['nothing', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const number = (n: number) => NUMBERS[n] ?? String(n);
/** "once", "twice", "three times". */
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${number(n)} times`);
const things = (n: number) => (n === 0 ? 'nothing' : `${number(n)} ${n === 1 ? 'thing' : 'things'}`);

export function todayLine({ allDay, blocks }: DayPlan): Headline {
  const count = (kind: string) => [...allDay, ...blocks].filter((one) => one.kind === kind).length;
  const [work, life, phone] = [count('work'), count('life'), count('phone')];
  if (work + life + phone === 0) return { lead: 'Nothing planned,', accent: 'the day is yours.' };
  const parts = [
    (work > 0 || phone === 0) && `${things(work)} for work`,
    phone > 0 && `${work > 0 ? number(phone) : things(phone)} in your calendar`,
  ].filter(Boolean);
  const lead = `${parts.join(', ')},`;
  return { lead: lead[0]!.toUpperCase() + lead.slice(1), accent: life > 0 ? `${number(life)} for you.` : 'none for you yet.' };
}

export function weekLine(plans: Map<string, DayPlan>, today: string): Headline {
  const days = [...plans].map(([date, { blocks }]) => ({ date, minutes: blocks.reduce((sum, one) => sum + one.end - one.start, 0) }));
  const busy = days.filter((day) => day.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  const [first, second] = busy;
  if (!first) {
    const anything = [...plans.values()].some((plan) => plan.allDay.length > 0);
    return { lead: anything ? 'An easy week,' : 'A clear week,', accent: 'so far.' };
  }
  if (second?.minutes === first.minutes) return { lead: 'An even', accent: 'week.' };
  const lead = `${formatDate(first.date, { weekday: 'long' })} ${first.date < today ? 'was' : 'is'} the`;
  return { lead, accent: second ? 'heavy one.' : 'only busy one.' };
}
