import { describe, expect, test } from 'vitest';
import type { Occurrence } from '../app/src/core/schedule.ts';
import {
  angleAt, blocksOf, dayOf, ease, glideAt, leapOf, letGo, letGoDays, momentAt, onRing, periodAt, PERIOD_ZOOM, pinchZoom, placeNames, pointAt, pointerAngle, polar,
  restingZoom, ringAt, speedOf, timeAt, turnAt, windowStart, wrap, type View,
} from '../app/src/core/wheel.ts';
import {
  aroundRing, cellUnder, gapAt, grooveAt, grooveUnder, levelOf, memoryOf, mondayOf, placeInWeek, RECORD, recordTotals, SEASON, seasonAngle, seasonEdges,
  seasonOf, spokeOf, weekOf,
} from '../app/src/core/record.ts';
import { splitLine } from '../app/src/core/words.ts';

const NOW = 9 * 60 + 41;
const rest: View = { time: NOW, zoom: 0, home: NOW };
const event = (title: string, date: string, start: number, end: number, over: Partial<Occurrence> = {}): Occurrence => ({
  eventId: title, title, kind: 'work', date, allDay: false, start, end, openEnded: false, repeats: false, ...over,
});
const day = (date: string) => Number(date.slice(-2)) - 27;

describe('the ring', () => {
  test('untouched, it is the dial: midnight at the top and noon at the bottom', () => {
    expect(ringAt(0)).toEqual({ radius: 118, width: 26, inner: 105, outer: 131, y: 0 });
    expect(wrap(angleAt(rest, 0))).toBeCloseTo(0);
    expect(Math.abs(wrap(angleAt(rest, 720)))).toBeCloseTo(Math.PI);
    expect(windowStart(rest, NOW)).toBe(0);
  });
  test('grows all the way, and its middle slides down', () => {
    const rings = [0, 0.2, 0.4, 0.6, 0.8, 1].map(ringAt);
    for (let i = 1; i < rings.length; i++) {
      expect(rings[i]!.radius).toBeGreaterThan(rings[i - 1]!.radius);
      expect(rings[i]!.y).toBeGreaterThan(rings[i - 1]!.y);
    }
  });
  test('close up, about three hours fit on a phone', () => {
    const minutes = (2 * Math.asin(196 / ringAt(1).outer) * 1440) / (2 * Math.PI);
    expect(minutes).toBeGreaterThan(150);
    expect(minutes).toBeLessThan(200);
  });
  test('the pointer moves to the top by the time a period is in sight', () => {
    expect(pointerAngle(rest)).toBeGreaterThan(2);
    expect(pointerAngle({ ...rest, zoom: PERIOD_ZOOM })).toBe(0);
  });
  test('a place on the ring and the time there belong together, at every zoom', () => {
    for (const zoom of [0, 0.3, 0.6, 1]) {
      const view = { time: 1000, zoom, home: NOW };
      const ring = ringAt(zoom);
      const { x, y } = pointAt(ring, angleAt(view, 1030), ring.radius);
      expect(polar(ring, x, y).distance).toBeCloseTo(ring.radius);
      expect(timeAt(view, NOW, polar(ring, x, y).angle)).toBeCloseTo(1030);
      expect(onRing(zoom, x, y)).toBe(true);
    }
  });
  test('the middle and the corners are not the ring', () => {
    expect(onRing(0, 0, 0)).toBe(false);
    expect(onRing(0, 60, 40)).toBe(false);
    expect(onRing(0, 170, 140)).toBe(false);
    expect(onRing(1, 0, -100)).toBe(false);
    expect(onRing(1, 0, 130)).toBe(false);
  });
});

describe('the day that the ring shows', () => {
  test('goes on into tomorrow and yesterday, without a jump', () => {
    for (const now of [0, NOW, 1439]) {
      let before = windowStart({ time: now, zoom: 0, home: now }, now);
      expect(before).toBe(0);
      for (let time = now + 1; time < now + 3000; time++) {
        const start = windowStart({ time, zoom: 0, home: now }, now);
        expect(start - before).toBeGreaterThanOrEqual(0);
        expect(start - before).toBeLessThanOrEqual(2.01);
        before = start;
      }
      expect(before).toBeGreaterThan(1440);
      expect(windowStart({ time: now - 1440, zoom: 0, home: now }, now)).toBeLessThan(-360);
    }
  });
  test('always holds the time under the pointer, and is centered close up', () => {
    for (let time = -4000; time < 4000; time += 37) {
      for (const zoom of [0, 0.1, 0.5, 1]) {
        const start = windowStart({ time, zoom, home: NOW }, NOW);
        expect(time).toBeGreaterThanOrEqual(start);
        expect(time).toBeLessThanOrEqual(start + 1440);
        if (zoom >= 0.5) expect(start).toBeCloseTo(time - 720);
      }
    }
  });
  test('a tap finds the time on the day in sight', () => {
    expect(timeAt(rest, NOW, angleAt(rest, 23 * 60))).toBeCloseTo(23 * 60);
    const tomorrow = { ...rest, time: 1500 };
    expect(timeAt(tomorrow, NOW, angleAt(tomorrow, 1440 + 5 * 60))).toBeCloseTo(1440 + 5 * 60);
  });
});

describe('motion', () => {
  test('a slow release settles on the nearest quarter, or five minutes close up', () => {
    expect(letGo(1002, 0, 0, NOW).to).toBe(1005);
    expect(letGo(1002, 0, 1, NOW).to).toBe(1000);
    expect(letGo(-7.6, 0, 0, NOW).to).toBe(-15);
  });
  test('stops at the present when it is near', () => {
    expect(letGo(NOW - 5, 0, 0, NOW).to).toBe(NOW);
    expect(letGo(NOW - 5, 0, 1, NOW).to).not.toBe(NOW);
  });
  test('a throw goes farther, in its own direction, but not without end', () => {
    expect(letGo(600, 1, 0, 0).to).toBeGreaterThan(900);
    expect(letGo(600, -1, 0, 0).to).toBeLessThan(300);
    expect(letGo(600, 1000, 0, 0).to).toBeLessThanOrEqual(600 + 1.5 * 1440 + 15);
  });
  test('slows down all the way and ends exactly on its step', () => {
    const glide = letGo(600, 1, 0, 0);
    let [before, speed] = [glide.from, Infinity];
    for (let at = 16; at < 5000; at += 16) {
      const { time, done } = glideAt(glide, at);
      if (done) {
        expect(time).toBe(glide.to);
        return;
      }
      expect(time - before).toBeLessThan(speed);
      [speed, before] = [time - before, time];
    }
    throw new Error('It never stopped');
  });
  test('a glide begins about as fast as the finger was', () => {
    const glide = letGo(600, 1, 0, 0);
    expect(glideAt(glide, 1).time - 600).toBeGreaterThan(0.95);
    expect(glideAt(glide, 1).time - 600).toBeLessThan(1.05);
  });
  test('even a hard throw is over in two seconds', () => {
    const glide = letGo(600, 6, 0, 0);
    expect(Math.abs(glide.to - glide.from)).toBeGreaterThan(1000);
    expect(glideAt(glide, 2000)).toEqual({ time: glide.to, done: true });
    // What is left out at the end cannot be seen.
    expect(Math.abs(glideAt(glide, 1900).time - glide.to)).toBeLessThan(10);
  });
  test('a finger that rested before letting go does not throw', () => {
    const samples = [0, 10, 20, 30].map((at) => ({ at, time: at * 2 }));
    expect(speedOf(samples, 32)).toBeCloseTo(2);
    expect(speedOf(samples, 300)).toBe(0);
    expect(speedOf([], 0)).toBe(0);
  });
  test('a throw is not lost on a busy phone that says rarely where the finger is', () => {
    const samples = [0, 65, 130, 195].map((at) => ({ at, time: at * 0.5 }));
    expect(speedOf(samples, 255)).toBeCloseTo(0.5);
    expect(speedOf(samples, 290)).toBe(0);
    // A finger that rested, and moved a hair as it lifted, does not throw.
    expect(speedOf([{ at: 0, time: 100 }, { at: 400, time: 101 }], 410)).toBeLessThan(0.01);
  });
  test('a pinch zooms both ways and stays within its ends', () => {
    expect(pinchZoom(0, 2)).toBeGreaterThan(0.5);
    expect(pinchZoom(1, 0.5)).toBeLessThan(0.5);
    expect(pinchZoom(0, 0.5)).toBe(0);
    expect(pinchZoom(1, 3)).toBe(1);
    expect([0.1, 0.4, 0.75, 0.95].map(restingZoom)).toEqual([0, PERIOD_ZOOM, 0.75, 1]);
  });
  test('an animated turn starts at 0 and ends at 1', () => {
    expect([ease(0), ease(0.5), ease(1)]).toEqual([0, 0.5, 1]);
  });
});

describe('what is on it', () => {
  const blocks = blocksOf(
    [
      event('Run', '2026-12-28', 420, 465, { kind: 'life' }),
      event('Study', '2026-12-27', 900, 1050),
      event('Dentist', '2026-12-27', 960, 1020),
      event('Trip', '2026-12-27', 0, 1440, { allDay: true }),
      event('Party', '2026-12-27', 1380, 1500),
    ],
    day,
  );
  test('events of other days have their own times, and long nights stay whole', () => {
    expect(blocks.map(({ event: { title }, start, end }) => [title, start, end])).toEqual([
      ['Study', 900, 1050], ['Dentist', 960, 1020], ['Party', 1380, 1500], ['Run', 1860, 1905],
    ]);
  });
  test('events at the same time get lanes beside each other', () => {
    expect(blocks.map(({ lane, lanes }) => [lane, lanes])).toEqual([[0, 2], [1, 2], [0, 1], [0, 1]]);
  });
  test('says what is happening then', () => {
    expect(momentAt(blocks, 910, NOW).text).toBe('Study until 5:30');
    expect(momentAt(blocks, 970, NOW).text).toBe('Dentist until 5:00');
    expect(momentAt(blocks, 1450, NOW).text).toBe('Party until 1:00');
    expect(momentAt(blocks, 700, NOW)).toMatchObject({ text: 'Free until 3:00', open: true });
    expect(momentAt(blocks, 1440 + 1200, NOW)).toMatchObject({ text: 'Free the rest of the day', open: true });
    expect(momentAt(blocks, 2 * 1440 + 600, NOW)).toMatchObject({ text: 'Nothing planned', open: true });
    expect(momentAt(blocks, 300, NOW)).toMatchObject({ text: 'Nothing planned', open: false });
  });
  test('knows days and periods on both sides of midnight', () => {
    expect([-1, 0, 1439, 1440].map(dayOf)).toEqual([-1, 0, 0, 1]);
    expect([540, 800, 1140, 1400, 1500, -60].map(periodAt)).toEqual(['Morning', 'Afternoon', 'Evening', 'Night', 'Night', 'Night']);
  });
});

test('names never touch each other or the edge, at any turn', () => {
  const widthOf = (text: string) => text.length * 6;
  const shorten = (text: string, room: number) => (widthOf(text) <= room ? text : `${text.slice(0, Math.max(0, Math.floor(room / 6) - 1))}…`);
  for (let turn = 0; turn < 360; turn += 3) {
    const names = ['Standup', 'Lecture', 'Conversation group downtown', 'Run'].map((text, i) => ({
      key: text, text, color: 'work', angle: wrap(((turn + i * 25) * Math.PI) / 180),
    }));
    const placed = placeNames(names, ringAt(0), 192, 1, 2, widthOf, shorten);
    expect(placed.length).toBeGreaterThan(0);
    for (const one of placed) {
      expect(one.left).toBeGreaterThanOrEqual(-193);
      expect(one.left + one.width).toBeLessThanOrEqual(193);
      for (const other of placed) {
        if (one === other || Math.abs(one.y - other.y) >= 15) continue;
        expect(one.left > other.left + other.width || other.left > one.left + one.width).toBe(true);
      }
    }
  }
});

describe('the week as a record', () => {
  // December 27, 2026 is a Sunday.
  const weekday = 6;
  test('days have their week and their place in it', () => {
    expect([0, -6, -7, 1].map((one) => weekOf(one, weekday))).toEqual([0, 0, -1, 1]);
    expect([0, -6, -7, 1].map((one) => placeInWeek(one, weekday))).toEqual([6, 0, 6, 0]);
    expect(mondayOf(-1, weekday)).toBe(-13);
  });
  test('all rings come out from under the ring of the day', () => {
    const { radius, width } = grooveAt(3, 0, true);
    expect([radius, width]).toEqual([118, 26]);
    for (let place = 0; place < 7; place++) {
      const lane = grooveAt(place, 0, false);
      expect(lane.radius - lane.width / 2).toBeGreaterThanOrEqual(105 - 1e-9);
      expect(lane.radius + lane.width / 2).toBeLessThanOrEqual(131 + 1e-9);
    }
  });
  test('open, they do not touch, and a finger finds each of them', () => {
    for (let place = 0; place < 7; place++) {
      const { radius, width } = grooveAt(place, 1, place === 2);
      expect(grooveUnder(radius)).toBe(place);
      if (place > 0) expect(radius - width / 2).toBeGreaterThan(grooveAt(place - 1, 1, false).radius + width / 2 + 1);
    }
    expect([grooveUnder(0), grooveUnder(400)]).toEqual([0, 6]);
    expect(gapAt(RECORD.inner, 1)).toBeGreaterThan(gapAt(RECORD.outer, 1));
  });
  test('says what lines up on three days or more', () => {
    const week = ['21', '22', '23', '24'].map((one) => event('Standup', `2026-12-${one}`, 600, 620));
    expect(spokeOf(blocksOf([...week, event('Run', '2026-12-22', 420, 465)], day), -6)).toMatchObject({ title: 'Standup', at: 600 });
    expect(spokeOf(blocksOf(week.slice(2), day), -6)).toBeUndefined();
  });
  test('counts work and life like Week does', () => {
    const planned = [
      event('Study', '2026-12-27', 900, 1050),
      event('Party', '2026-12-26', 1380, 1500, { kind: 'life' }),
      event('Call', '2026-12-26', 600, 660, { openEnded: true }),
      event('Haircut', '2026-12-26', 600, 660, { kind: 'phone' }),
    ];
    expect(recordTotals(planned, ['2026-12-26', '2026-12-27'])).toEqual({ work: 150, life: 120 });
  });
  test('a pinch goes one step out, and rests on it', () => {
    expect(pinchZoom(0, 0.4, -1)).toBeLessThan(-0.7);
    expect(pinchZoom(-1, 0.1, -2, 0)).toBe(-2);
    expect([-0.6, -1, -1.7].map(restingZoom)).toEqual([-1, -1, -2]);
    expect([1, 0.6, 0, -1, -2].map(levelOf)).toEqual(['hours', 'hours', 'day', 'week', 'season']);
  });
});

describe('the season', () => {
  const rate = (date: string, value: number, measureId = 'sleep') => ({ date, value, measureId });
  const weeks = seasonOf([rate('2026-12-15', 9), rate('2026-12-20', 0), rate('2026-12-27', 5), rate('2026-12-16', 3, 'stress')], 'sleep', day, 6);
  test('has a ring for every week since the first rating, and says which days are missing', () => {
    expect(weeks.map(({ week }) => week)).toEqual([-1, 0]);
    expect(weeks[0]!.values).toEqual([undefined, 9, undefined, undefined, undefined, undefined, 0]);
    expect(weeks.at(-1)!.values[6]).toBe(5);
    expect(seasonOf([], 'sleep', day, 6)).toEqual([]);
  });
  test('never has more rings than fit', () => {
    const long = Array.from({ length: 200 }, (_, i) => ({ measureId: 'sleep', value: 10, date: String(-i) }));
    const all = seasonOf(long, 'sleep', Number, 6);
    expect(all).toHaveLength(SEASON.most);
    expect(Math.max(...seasonEdges(all, 84).flat())).toBeLessThanOrEqual(SEASON.outer + 1e-9);
  });
  test('rings grow outwards everywhere, thicker where the number was high', () => {
    const edges = seasonEdges(weeks, 84);
    const thick = (place: number) => edges[1]![place * 12 + 6]! - edges[0]![place * 12 + 6]!;
    expect(thick(1)).toBeGreaterThan(thick(6));
    expect(thick(6)).toBeGreaterThan(thick(3));
    for (let ring = 1; ring < edges.length; ring++) {
      edges[ring]!.forEach((edge, i) => expect(edge).toBeGreaterThan(edges[ring - 1]![i]!));
      expect(edges[ring]![84]).toBeCloseTo(edges[ring]![0]!);
    }
  });
  test('a value is exact in the middle of its day', () => {
    expect(aroundRing(weeks[0]!.values, 1.5 / 7)).toEqual({ value: 9, there: 1 });
    expect(aroundRing(weeks[0]!.values, 3.5 / 7).there).toBe(0);
  });
  test('a finger finds the ring and the day', () => {
    const edges = seasonEdges(weeks, 84);
    const angle = seasonAngle(-5 * 1440, 6);
    expect(cellUnder(edges, angle + 0.1, 14)).toEqual({ ring: 0, place: 1 });
    expect(cellUnder(edges, angle + 0.1 - 2 * Math.PI, 500)).toEqual({ ring: edges.length - 2, place: 1 });
  });
  test('comes to rest on a day, between the first one and today', () => {
    expect(letGoDays(NOW - 1000, 0, NOW, NOW - 14400).to).toBe(NOW - 1440);
    expect(letGoDays(NOW, 100, NOW, NOW - 14400).to).toBe(NOW);
    expect(letGoDays(NOW, -1000, NOW, NOW - 14400).to).toBe(NOW - 14400);
  });
});

test('a long way leaves out whole days, and still ends where it should', () => {
  for (const [from, to, round, most] of [[0, -60 * 1440 + 300, 1440, 2880], [500, 900, 1440, 2880], [0, 30 * 1440, 10080, 0], [-100, 9000, 10080, 0]] as const) {
    const leap = leapOf(from, to, round, most);
    expect(Math.abs(leap % round)).toBe(0);
    expect(Math.abs(to - from - leap)).toBeLessThanOrEqual(Math.max(most, round / 2));
    expect(turnAt(from, to, leap, 0, 0.5)).toBe(from);
    expect(turnAt(from, to, leap, 1, 0.5)).toBeCloseTo(to);
  }
});

test('the wheel stops on what was written', () => {
  expect(letGo(1351, 0, 0, NOW, [1354]).to).toBe(1354);
});

test('what a day left behind: pages at their hour, without those flagged for care', () => {
  const entry = (id: string, at: Date, date: string, aiCheck: 'settled' | 'flagged' = 'settled') => ({
    id, text: id, date, createdAt: at.toISOString(), updatedAt: at.toISOString(), questionId: null, tags: [], aiCheck,
  });
  const days = memoryOf(
    [
      entry('late', new Date(2026, 11, 26, 22, 34), '2026-12-26'),
      entry('early', new Date(2026, 11, 26, 7, 5), '2026-12-26'),
      entry('dark', new Date(2026, 11, 26, 23, 0), '2026-12-26', 'flagged'),
      // Written far away, where it was still another day.
      entry('away', new Date(2026, 11, 25, 3, 0), '2026-12-24'),
    ],
    [{ measureId: 'sleep', date: '2026-12-25', value: 4 }],
  );
  expect(days.get('2026-12-26')!.pages.map(({ id, at }) => [id, at])).toEqual([['early', 425], ['late', 1354]]);
  expect(days.get('2026-12-24')!.pages[0]!.at).toBeUndefined();
  expect(days.get('2026-12-25')!.values.get('sleep')).toBe(4);
  expect(days.get('2026-12-26')!.kept).toBe(true);
  expect(days.get('2026-12-24')!.kept).toBeUndefined();
});

test('a line in the middle breaks between what and when', () => {
  expect(splitLine('Call Grandma in 3 h 43 min')).toEqual(['Call Grandma', 'in 3 h 43 min']);
  expect(splitLine('Dinner in town until 8:30')).toEqual(['Dinner in town', 'until 8:30']);
  expect(splitLine('Nothing planned')).toEqual(['Nothing planned', '']);
});
