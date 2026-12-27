import { describe, expect, test } from 'vitest';
import type { Occurrence } from '../app/src/core/schedule.ts';
import {
  angleAt, blocksOf, dayOf, ease, glideAt, letGo, momentAt, onRing, periodAt, PERIOD_ZOOM, pinchZoom, placeNames, pointAt, pointerAngle, polar,
  restingZoom, ringAt, speedOf, timeAt, windowStart, wrap, type View,
} from '../app/src/core/wheel.ts';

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
  test('a finger that rested before letting go does not throw', () => {
    const samples = [0, 10, 20, 30].map((at) => ({ at, time: at * 2 }));
    expect(speedOf(samples, 32)).toBeCloseTo(2);
    expect(speedOf(samples, 300)).toBe(0);
    expect(speedOf([], 0)).toBe(0);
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
