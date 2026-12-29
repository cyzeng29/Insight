import { readFileSync } from 'node:fs';
import { assume, checkPlan, type Draft } from '../app/src/core/plan.ts';
import { readPlans } from '../app/src/core/planWords.ts';
import { addDays } from '../app/src/core/dates.ts';
import { minutesOf, weekdayOf } from '../app/src/core/schedule.ts';

/** Reads the sentences in spoken-people.txt and spoken-exam.txt, and checks what the reader makes of each. */
const TODAY = '2026-03-11';
const NOW = 10 * 60;

export const sentences = (file: string) =>
  readFileSync(new URL(file, import.meta.url), 'utf8')
    .split('\n> ')
    .slice(1)
    .map((block) => block.trim().split('\n'))
    .map(([said, ...events]) => ({ said: said!, events: events.filter((one) => one !== 'none') }));

export const read = (text: string): Draft[] => assume(checkPlan(readPlans(text, TODAY), text, TODAY), TODAY, NOW);
export const brief = ({ input, placed }: Draft) =>
  `${input.title} | ${!placed ? 'Life' : input.repeatDays.length ? input.repeatDays.join(',') : `${input.date} ${input.date ? weekdayOf(input.date) : ''}`} | ${input.allDay ? 'any' : input.startTime}${input.endTime ? `-${input.endTime}` : ''}`;

const name = (title: string) => title.toLowerCase().replace(/w\//g, 'with').replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter((word) => !/^(?:a|an|the|my|to)$/.test(word)).join(' ');
const clock = (time: string) => time.padStart(5, '0').replace('24:00', '00:00');

function dates(day: string): string[] {
  if (day === 'open') return [''];
  if (day === 'today') return [TODAY];
  if (day === 'tomorrow') return [addDays(TODAY, 1)];
  const range = /^\+(\d+)(?:\.\.\+(\d+))?$/.exec(day);
  if (range) return Array.from({ length: Number(range[2] ?? range[1]) - Number(range[1]) + 1 }, (_, i) => addDays(TODAY, Number(range[1]) + i));
  if (/^\d/.test(day)) return [day];
  return [Array.from({ length: 7 }, (_, i) => addDays(TODAY, i + 1)).find((date) => weekdayOf(date) === day)!];
}
const inPart = (time: string | null, part: string) => {
  if (!time) return false;
  const [from, to] = { am: [5, 12], pm: [12, 18], eve: [17, 24] }[part]!;
  return minutesOf(time) >= from! * 60 && minutesOf(time) < to! * 60;
};

/** What is wrong with the drafts, or '' if they are what a sensible person would expect. */
export function wrong(said: string, events: string[]): string {
  const drafts = read(said);
  let left = [...drafts];
  const missing: string[] = [];
  for (const event of events) {
    const [titles, day, time] = event.split(' | ') as [string, string, string];
    const [when, length] = time.split(' ') as [string, string?];
    const [from, to] = when.split('-') as [string, string?];
    const named = left.filter(({ input }) => titles.split('/').some((one) => name(one) === name(input.title) || name(titles) === name(input.title)));
    const timely = named.filter(({ input }) => {
      if (/^\d/.test(from) ? !from.split('/').some((one) => clock(one) === input.startTime) : from !== 'any' && !inPart(input.startTime, from)) return false;
      if ((to ? clock(to) : null) !== input.endTime && !length) return false;
      return !length || (!!input.startTime && !!input.endTime ? minutesOf(input.endTime) - minutesOf(input.startTime) : 0) === Number(length);
    });
    const days = day === 'daily' ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] : day.split(',');
    const listed = day === 'daily' || /^[a-z]{3}(?:,|$)/.test(day);
    const repeats = listed && timely.find(({ input }) => days.join() === input.repeatDays.join());
    const every = /\bevery\b|days\b/.test(said) && days.length === 1 && listed;
    const single = repeats || every ? [] : days.map((one) => timely.find(({ input }) => input.repeatDays.length === 0 && one.split('/').flatMap(dates).includes(input.date ?? '')));
    if (repeats) left = left.filter((one) => one !== repeats);
    else if (single.length && single.every(Boolean)) left = left.filter((one) => !single.includes(one));
    else missing.push(event);
  }
  return missing.length || left.length ? `${said}\n   want ${events.join(' ; ') || 'none'}\n   got  ${drafts.map(brief).join(' ; ') || 'none'}` : '';
}
