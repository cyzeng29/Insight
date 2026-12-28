import { expect, test } from 'vitest';
import { addDays } from '../app/src/core/dates.ts';
import type { LifeItem } from '../app/src/core/life.ts';
import type { Occurrence } from '../app/src/core/schedule.ts';
import { freeTimes, offers, suggest } from '../app/src/core/suggest.ts';

const today = '2026-12-30'; // a Wednesday
const item = (over: Partial<LifeItem> = {}): LifeItem => ({
  id: 'pottery', type: 'bucket', title: 'Pottery', estimateMinutes: 60, target: null, doneOn: null, plannedFor: null, hiddenUntil: null, since: '2026-12-01', history: [],
  progress: 0, plannedDates: [], ...over,
});
const busy = (date: string, start: number, end: number): Occurrence => ({
  eventId: `${date}-${start}`, title: 'Busy', kind: 'work', date, allDay: false, start, end, openEnded: false, repeats: false,
});
const fullDays = (count: number) => Array.from({ length: count }, (_, i) => busy(addDays(today, i), 0, 1440));

test('offers the early evening on a free weekday', () => {
  expect(suggest([item()], [], today, 600)).toMatchObject({ item: { id: 'pottery' }, date: today, start: 1050, end: 1110 });
});

test('needs the time it takes plus half an hour', () => {
  const only = (minutes: number) => [busy(today, 0, 1000), busy(today, 1000 + minutes, 1440), ...fullDays(7).slice(1)];
  expect(suggest([item()], only(89), today, 600)).toBeNull();
  expect(suggest([item()], only(90), today, 600)).toMatchObject({ date: today, start: 1015, end: 1075 });
});

test('stays between 8 AM and 10 PM, and after now', () => {
  expect(suggest([item()], fullDays(7).slice(1), today, 1300)).toBeNull();
  expect(suggest([item()], [busy(today, 480, 1320), ...fullDays(7).slice(1)], today, 0)).toBeNull();
});

test('looks seven days ahead and no further', () => {
  expect(suggest([item()], fullDays(6), today, 600)?.date).toBe(addDays(today, 6));
  expect(suggest([item()], fullDays(7), today, 600)).toBeNull();
});

test.each([
  ['done', { doneOn: today }],
  ['already planned', { plannedFor: '2027-01-02', plannedDates: ['2027-01-02'] }],
  ['hidden for now', { hiddenUntil: addDays(today, 1) }],
])('leaves out items that are %s', (_name, over) => {
  expect(suggest([item(over)], [], today, 600)).toBeNull();
});

test('an item that was hidden comes back', () => {
  expect(suggest([item({ hiddenUntil: today })], [], today, 600)).not.toBeNull();
});

test('a resolution is offered until its target is met or planned', () => {
  const run = (over: Partial<LifeItem>) => item({ id: 'run', type: 'resolution', target: { count: 2, period: 'week' }, ...over });
  expect(suggest([run({ progress: 1 })], [], today, 600)?.date).toBe(today);
  // This week is covered, so the offer moves to next week.
  expect(suggest([run({ progress: 1, plannedDates: ['2027-01-01'] })], [], today, 600)?.date).toBe('2027-01-04');
  expect(suggest([run({ progress: 2 })], [], today, 600)?.date).toBe('2027-01-04');
});

test('gives other free times, one a day, the nearest first', () => {
  const times = freeTimes(item(), [busy(addDays(today, 1), 0, 1440)], today, 600);
  expect(times.map(({ date }) => date)).toEqual([0, 2, 3, 4].map((n) => addDays(today, n)));
  expect(times[0]).toEqual(suggest([item()], [], today, 600));
});

test('never overlaps anything, over many made-up weeks', () => {
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  for (let round = 0; round < 500; round++) {
    const planned = Array.from({ length: random(30) }, () => {
      const start = random(1440);
      return busy(addDays(today, random(9) - 1), start, start + 10 + random(400));
    });
    const estimateMinutes = 15 + random(240);
    const now = random(1440);
    const offer = suggest([item({ estimateMinutes })], planned, today, now);
    if (!offer) continue;
    expect(offer.end - offer.start).toBe(estimateMinutes);
    expect(offer.start).toBeGreaterThanOrEqual(480);
    expect(offer.end).toBeLessThanOrEqual(1320);
    if (offer.date === today) expect(offer.start).toBeGreaterThanOrEqual(now);
    for (const one of planned) {
      const shift = one.date === offer.date ? 0 : one.date === addDays(offer.date, -1) ? -1440 : null;
      if (shift !== null) expect(one.end + shift <= offer.start || one.start + shift >= offer.end).toBe(true);
    }
  }
});

const SATURDAY = '2027-01-02';
test('large things are offered by day at the weekend, and never in the evening', () => {
  const half = item({ id: 'half', title: 'Run a half marathon', estimateMinutes: 180 });
  expect(freeTimes(half, [], today, 600).map(({ date, start }) => [date, start])).toEqual([[SATURDAY, 600], ['2027-01-03', 600]]);
  // Saturday is taken until late, so there is no good time on it.
  expect(suggest([half], [busy(SATURDAY, 0, 960)], today, 600)?.date).toBe('2027-01-03');
  // Something else from Life is planned that day.
  expect(suggest([half], [{ ...busy(SATURDAY, 960, 1000), lifeItemId: 'pottery' }], today, 600)?.date).toBe('2027-01-03');
  expect(suggest([item({ estimateMinutes: 90 })], [], today, 600)).toMatchObject({ date: today, start: 1050 });
});

test('without knowing how long it takes, or when it takes most of a day, there is no time', () => {
  expect(suggest([item({ estimateMinutes: null }), item({ id: 'b', estimateMinutes: 480 })], [], today, 600)).toBeNull();
  // A resolution is something to do often, and an hour is a fair guess.
  expect(suggest([item({ type: 'resolution', target: { count: 2, period: 'week' }, estimateMinutes: null })], [], today, 600)).toMatchObject({ date: today });
});

test('no two ideas start with the same day', () => {
  const many = [
    ...Array.from({ length: 5 }, (_, i) => item({ id: `short ${i}` })),
    ...Array.from({ length: 3 }, (_, i) => item({ id: `large ${i}`, estimateMinutes: 180 })),
  ];
  const firsts = [...offers(many, [], today, 600).values()].flatMap(([idea]) => (idea ? [idea] : []));
  expect(new Set(firsts.map(({ date }) => date)).size).toBe(firsts.length);
  // The weekend goes to the large ones, and the third has to wait.
  expect(firsts.filter((idea) => idea.item.id.startsWith('large')).map(({ date }) => date).sort()).toEqual([SATURDAY, '2027-01-03']);
});

test('what had a time of its own is offered at about that time', () => {
  const dinner = item({ estimateMinutes: 120 });
  expect(suggest([dinner], [], today, 0, 19 * 60)).toMatchObject({ date: today, start: 19 * 60 });
  expect(suggest([dinner], [busy(today, 16 * 60, 1440)], today, 0, 19 * 60)).toMatchObject({ date: addDays(today, 1), start: 19 * 60 });
});
