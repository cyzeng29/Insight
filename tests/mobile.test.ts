import { describe, expect, test } from 'vitest';
import {
  answerLine, buildMobile, centerOf, clash, energy, gather, groupWeek, leanOf, levelShare, mobileLine, startsOf, stepMobile, still, STEP, unrest,
  type Group, type Mobile, type Motion,
} from '../app/src/core/mobile.ts';
import { weekTotals, type Kind, type PlannedEvent } from '../app/src/core/schedule.ts';
import { occurrences } from '../app/src/core/schedule.ts';

const MONDAY = '2026-12-21';
const ROOM = { width: 353, height: 400 };
const measure = (text: string) => text.length * 6.2;
const event = (title: string, kind: Kind, date: string, startTime: string, endTime: string | null, more: Partial<PlannedEvent> = {}): PlannedEvent => ({
  id: `${title}-${date}`, title, kind, date, startTime, endTime, allDay: false, repeatDays: [], repeatUntil: null, sourceText: null, lifeItemId: null, skips: [], ...more,
});
const group = (kind: Kind, hours: number, title = `${kind} ${hours}`): Group => ({ key: `${kind}:${title}`, kind, title, minutes: hours * 60, events: [], others: 0 });
const many = (kind: Kind, hours: number[]) => hours.map((n, i) => group(kind, n, `${kind} thing number ${i}`));

function overlaps(mobile: Mobile, angles: ArrayLike<number> = mobile.rest, air = 0): string[] {
  const starts = startsOf(mobile.hook, mobile.links, angles);
  const discs = mobile.links.flatMap((link, i) => (link.disc ? [{ disc: link.disc, at: centerOf(link, starts[i]!, angles[i]!) }] : []));
  return discs.flatMap((a, i) => discs.slice(i + 1).filter((b) => (clash(a.disc, a.at, b.disc, b.at, air)?.deep ?? 0) > 0.6).map((b) => `${a.disc.key} and ${b.disc.key}`));
}
const run = (mobile: Mobile, motion: Motion, seconds: number, each?: (step: number) => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    stepMobile(mobile, motion);
    each?.(i);
  }
};

describe('what hangs', () => {
  const events = [
    event('Lecture', 'work', MONDAY, '09:00', '10:30', { repeatDays: ['mon', 'wed'] }),
    event(' lecture ', 'work', '2026-12-25', '09:00', '10:00'),
    event('Party', 'life', '2026-12-26', '22:00', '01:00'),
    event('Coffee', 'life', '2026-12-23', '15:00', null),
    event('Holiday', 'life', '2026-12-25', '00:00', null, { allDay: true, startTime: null }),
  ];
  const all = occurrences(events, MONDAY, '2026-12-27');

  test('groups by title, and counts what the balance on Week counts', () => {
    const groups = groupWeek(all, MONDAY);
    expect(groups.map(({ title, minutes, events: { length } }) => [title, minutes, length])).toEqual([['Lecture', 240, 3], ['Party', 180, 1]]);
    const totals = weekTotals(events, MONDAY);
    expect(groups.reduce((sum, one) => sum + one.minutes, 0)).toBe(totals.work + totals.life);
    expect(totals.uncounted).toBe(1);
  });

  test('small ones gather, and nothing is lost', () => {
    const groups = many('work', [9, 7, 5, 3, 2, 1, 1]);
    const shown = gather(groups);
    expect(shown.map(({ minutes, others }) => [minutes / 60, others])).toEqual([[9, 0], [7, 0], [5, 0], [7, 4]]);
    expect(gather(groups.slice(0, 4))).toHaveLength(4);
  });

  test('the headline follows the goal of the user', () => {
    expect(leanOf(34, 6, 30)).toBe('work');
    expect(leanOf(34, 6, 15)).toBe('level');
    expect(leanOf(5, 5, 30)).toBe('life');
    expect(leanOf(5, 5, 0)).toBe('level');
    expect(leanOf(0, 0, 30)).toBe('empty');
    expect(mobileLine('work', 0)).toEqual({ lead: 'This week is leaning', accent: 'toward work.' });
    expect(mobileLine('level', -1)).toEqual({ lead: 'Last week', accent: 'hung level.' });
  });

  test('says truly what an idea would change', () => {
    expect(answerLine(120, 34 * 60, 6 * 60)).toBe('Two hours takes life from 15% to 19% of your week.');
    expect(answerLine(45, 60, 60)).toBe('45 minutes takes life from 50% to 64% of your week.');
    expect(answerLine(60, 0, 300)).toBe('An hour would leave life at about 100% of your week.');
    expect(answerLine(90, 0, 0)).toBe('1.5 hours would be the first thing on it.');
  });
});

describe('how it hangs', () => {
  test('is level at the goal, and tips to the heavy side', () => {
    const tip = (work: number, life: number, goal: number) => buildMobile([group('work', work), group('life', life)], goal, ROOM, measure).rest[0]!;
    expect(tip(7, 3, 30)).toBeCloseTo(0);
    expect(tip(5, 5, 0)).toBeCloseTo(0);
    expect(tip(34, 6, 30)).toBeLessThan(-0.2);
    expect(tip(40, 6, 30)).toBeLessThan(tip(34, 6, 30));
    expect(tip(5, 5, 30)).toBeGreaterThan(0.2);
    expect(tip(34, 8, 30)).toBeGreaterThan(tip(34, 6, 30));
  });

  test('the weights on both ends of a level arm turn it equally hard', () => {
    const { links, rest } = buildMobile([group('work', 7), group('life', 3)], 30, ROOM, measure);
    const { ends, weights } = links[0]!;
    expect(rest[0]).toBeCloseTo(0);
    expect(-ends[0]!.x * weights[0]!).toBeCloseTo(ends[1]!.x * weights[1]!);
    expect(-ends[0]!.x / (ends[1]!.x - ends[0]!.x)).toBeCloseTo(levelShare(30));
  });

  const weeks: [string, Group[]][] = [
    ['nothing', []],
    ['one', [group('work', 1)]],
    ['one of life', [group('life', 12)]],
    ['three of one side', many('work', [14, 12, 8])],
    ['the week of the design', [...many('work', [14, 12, 8]), ...many('life', [3, 3])]],
    ['an idea', [...many('work', [14, 12, 8]), ...many('life', [3, 3]), { ...group('life', 2, 'Pottery class'), idea: true }]],
    ['an idea on an empty side', [...many('work', [14, 12, 8]), { ...group('life', 2, 'Pottery class'), idea: true }]],
    ['fifteen', [...many('work', [12, 9, 6, 4, 3, 2, 1, 0.5]), ...many('life', [5, 4, 3, 2, 1, 1, 0.5]), { ...group('life', 3, 'See the northern lights'), idea: true }]],
    ['fifteen of the same size', [...many('work', Array(8).fill(4)), ...many('life', Array(7).fill(4))]],
    ['very uneven', [...many('work', [60, 0.25, 0.25]), ...many('life', [0.25])]],
  ];
  for (const goal of [0, 5, 30, 60, 100]) {
    for (const width of [335, 353]) {
      test.each(weeks)(`%s, with a goal of ${goal}% on ${width}: nothing touches, and all of it is in the picture`, (_, groups) => {
        const mobile = buildMobile(groups, goal, { ...ROOM, width }, measure);
        expect(overlaps(mobile, mobile.rest, 4)).toEqual([]);
        const starts = startsOf(mobile.hook, mobile.links, mobile.rest);
        mobile.links.forEach((link, i) => {
          if (!link.disc) return;
          const { x, y } = centerOf(link, starts[i]!, mobile.rest[i]!);
          const reach = Math.max(link.disc.r, link.disc.half);
          expect(x - reach).toBeGreaterThanOrEqual(0);
          expect(x + reach).toBeLessThanOrEqual(width);
          expect(y - link.disc.r).toBeGreaterThanOrEqual(0);
          expect(y + link.disc.r).toBeLessThanOrEqual(ROOM.height);
        });
      });
    }
  }

  test('more hours never make a smaller disc', () => {
    const { links } = buildMobile([...many('work', [14, 12, 8, 1]), ...many('life', [3, 2, 1])], 30, ROOM, measure);
    const discs = links.flatMap(({ disc }) => disc ?? []).sort((a, b) => a.minutes - b.minutes);
    discs.slice(1).forEach((disc, i) => expect(disc.r).toBeGreaterThanOrEqual(discs[i]!.r));
  });
});

describe('how it moves', () => {
  const groups = [...many('work', [14, 12, 8, 3]), ...many('life', [3, 3, 1])];

  test('finds the place where the weights hold each other, and stays there', () => {
    const mobile = buildMobile(groups, 30, ROOM, measure);
    const motion = still(mobile.links.map(() => 0));
    run(mobile, motion, 14);
    mobile.rest.forEach((angle, i) => expect(motion.angle[i]!).toBeCloseTo(angle, 1));
    expect(unrest(mobile, motion).speed).toBeLessThan(0.5);
  });

  test('loses its energy', () => {
    const mobile = buildMobile(groups, 30, ROOM, measure);
    const motion = still(mobile.links.map((_, i) => mobile.rest[i]! + (i % 2 ? 0.4 : -0.3)));
    const left: number[] = [];
    let most = 0;
    run(mobile, motion, 10, (step) => {
      most = Math.max(most, energy(mobile, motion));
      if (step % 240 === 239) left.push(most), (most = 0);
    });
    left.slice(1).forEach((now, i) => expect(now).toBeLessThan(left[i]!));
    expect(left.at(-1)!).toBeLessThan(left[0]! * 0.02);
  });

  test('nothing overlaps, however hard it is shaken', () => {
    const mobile = buildMobile(groups, 30, ROOM, measure);
    const motion = still(mobile.rest);
    const discs = mobile.links.flatMap((link, i) => (link.disc ? [i] : []));
    const bad = new Set<string>();
    for (const link of discs) {
      for (let i = 0; i < 240; i++) {
        stepMobile(mobile, motion, { link, to: { x: 176 + 170 * Math.sin(i / 14), y: 190 + 150 * Math.cos(i / 9) } });
        for (const pair of overlaps(mobile, motion.angle)) bad.add(pair);
        expect([...motion.angle].every(Number.isFinite)).toBe(true);
      }
      run(mobile, motion, 1, () => !motion.loose && overlaps(mobile, motion.angle).forEach((pair) => bad.add(pair)));
    }
    expect([...bad]).toEqual([]);
    // And in the end everything hangs where it did before.
    run(mobile, motion, 25);
    expect(unrest(mobile, motion).away).toBeLessThan(2);
  });

  test('a light disc comes with the finger sooner than a heavy one, and pulling one down tips the arm', () => {
    const mobile = buildMobile([group('work', 14), group('life', 6), group('life', 1)], 30, ROOM, measure);
    const pulled = (key: string, dx: number, dy: number) => {
      const link = mobile.links.findIndex(({ disc }) => disc?.key === key);
      const motion = still(mobile.rest);
      const from = centerOf(mobile.links[link]!, startsOf(mobile.hook, mobile.links, mobile.rest)[link]!, 0);
      for (let i = 0; i < 90; i++) stepMobile(mobile, motion, { link, to: { x: from.x + dx, y: from.y + dy } });
      const to = centerOf(mobile.links[link]!, startsOf(mobile.hook, mobile.links, motion.angle)[link]!, motion.angle[link]!);
      return { moved: Math.hypot(to.x - from.x, to.y - from.y), tip: motion.angle[0]! - mobile.rest[0]! };
    };
    expect(pulled('life:life 1', 0, 60).tip).toBeGreaterThan(0.05);
    expect(pulled('work:work 14', 0, 60).tip).toBeLessThan(-0.02);
    expect(pulled('work:work 14', 40, 0).moved).toBeGreaterThan(8);
  });
});
