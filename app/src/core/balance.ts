import type { Occurrence } from './schedule.ts';
import { sumOf } from './schedule.ts';

/** Work and life hours of a week, next to the share of life that the user aims for. */

/** Closer than this, in percent points, counts as level. */
const LEVEL = 2;

export const shareOf = (work: number, life: number): number => (work + life > 0 ? (100 * life) / (work + life) : 0);

export type Lean = 'under' | 'level' | 'over';
export function leanOf(work: number, life: number, goal: number): Lean {
  const off = shareOf(work, life) - goal;
  return Math.abs(off) <= LEVEL ? 'level' : off < 0 ? 'under' : 'over';
}

const halfHours = (minutes: number) => Math.ceil(minutes / 30) * 30;

/** Two ways to reach the goal: more life, or work that makes room for it. Null when it is reached. */
export function toGoal(work: number, life: number, goal: number): { add: number | null; swap: number } | null {
  if (goal <= 0 || work + life === 0 || leanOf(work, life, goal) !== 'under') return null;
  return {
    add: goal < 100 ? halfHours((goal * work) / (100 - goal) - life) : null,
    swap: Math.min(work, halfHours((goal / 100) * (work + life) - life)),
  };
}

export interface DayHours {
  date: string;
  work: number;
  life: number;
}
export const hoursByDay = (all: Occurrence[], dates: string[]): DayHours[] =>
  dates.map((date) => {
    const { work, life } = sumOf(all, [date]);
    return { date, work, life };
  });

/** How a day felt, from 0 to 10: the middle of its ratings, where a low number for stress counts as a high one. */
export function feltOf(values: { value: number; better: 'high' | 'low' }[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, { value, better }) => sum + (better === 'high' ? value : 10 - value), 0) / values.length;
}
