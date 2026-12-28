import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LifeItem, Target } from '../app/src/core/life.ts';
import { cairnStones, leanOn, objectFor, objectsLine, SHELF, shelfBooks, TRACK, trackCount, trackLaps, trackLength } from '../app/src/core/objects.ts';
import { fitTitle, guilloche, passportLine, passportPages, PLACE, SHAPES, stampLook, stampWords, widthOf } from '../app/src/core/passport.ts';
import { beforeLine, comesOff, pull, sinceLine } from '../app/src/core/ticket.ts';

const TODAY = '2026-12-28';
const item = (over: Partial<LifeItem> = {}): LifeItem => ({
  id: 'a', type: 'bucket', title: 'Pottery', estimateMinutes: null, target: null, since: '2026-03-01', doneOn: null,
  hiddenUntil: null, progress: 0, history: [], plannedFor: null, plannedDates: [], ...over,
});
const goal = (count: number, period: Target['period'], over: Partial<LifeItem> = {}) =>
  item({ type: 'resolution', title: 'Run', target: { count, period }, history: period === 'week' ? [2, 0, 1, 3, 0, 2, 2, 1] : [], ...over });

describe('the passport', () => {
  it('gives an item the same stamp every time, and different ones to different items', () => {
    expect(stampLook('a')).toEqual(stampLook('a'));
    const looks = Array.from({ length: 60 }, (_, i) => stampLook(`item ${i}`));
    expect(new Set(looks.map(({ shape }) => shape)).size).toBe(5);
    expect(new Set(looks.map(({ ink }) => ink)).size).toBe(4);
  });

  it('keeps every stamp, turned as it is, inside its place', () => {
    for (let i = 0; i < 200; i++) {
      const { shape, turn, x, y } = stampLook(`item ${i}`);
      const [w, h, angle] = [SHAPES[shape].width, SHAPES[shape].height, (Math.abs(turn) * Math.PI) / 180];
      const round = shape === 'circle';
      const wide = round ? w : w * Math.cos(angle) + h * Math.sin(angle);
      const high = round ? h : h * Math.cos(angle) + w * Math.sin(angle);
      expect(wide / 2 + Math.abs(x)).toBeLessThan(PLACE.width / 2 + 1);
      expect(high / 2 + Math.abs(y)).toBeLessThan(PLACE.height / 2 + 1);
    }
  });

  it('fits titles of any length', () => {
    expect(fitTitle('Kyoto', 100, 52)).toEqual({ size: 21, lines: ['Kyoto'] });
    for (const title of ['W'.repeat(120), 'Learn to sail a very small boat across the lake with Theo and Maya next summer', '学习如何制作传统的日本陶瓷碗并在家里使用它们', 'a b c']) {
      for (const { line, text } of Object.values(SHAPES)) {
        const { size, lines } = fitTitle(title, line, text);
        expect(lines.length * size * 1.16).toBeLessThanOrEqual(text);
        for (const one of lines) expect(widthOf(one) * size).toBeLessThanOrEqual(line + 0.01);
      }
    }
    expect(fitTitle('W'.repeat(120), 100, 52).lines[0]).toMatch(/…$/);
  });

  it('leaves everybody in their place when one is done, and leaves words of danger out', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => item({ id }));
    const ids = (list: LifeItem[]) => passportPages(list).map((page) => page.map((place) => place.item.id));
    expect(ids(items)).toEqual([['a', 'b', 'c'], ['d']]);
    expect(ids(items.map((one) => (one.id === 'b' ? { ...one, doneOn: TODAY } : one)))).toEqual(ids(items));
    expect(ids([item({ id: 'x', title: 'Kill myself' }), item({ id: 'y' }), goal(2, 'week')])).toEqual([['y'], []]);
    expect(passportPages([])).toEqual([[], []]);
    expect(passportPages(Array.from({ length: 7 }, (_, i) => item({ id: String(i) }))).length).toBe(4);
  });

  it('says what is there', () => {
    const done = item({ id: 'b', doneOn: '2026-04-09' });
    expect(passportLine(passportPages([item(), done]), false)).toEqual({ lead: 'One stamped.', accent: 'One waiting.' });
    expect(passportLine(passportPages([done]), false).accent).toBe('Room for more.');
    expect(passportLine(passportPages([item(), done]), true)).toEqual({ lead: 'Your', accent: 'passport.' });
    expect(stampWords(done, 'circle')).toEqual({ above: 'Apr 9', below: '2026' });
    expect(stampWords(done, 'box').below).toBe('Apr 9, 2026');
    expect(stampWords(item({ plannedFor: '2027-01-01' }), 'box').below).toBe('Fri, Jan 1');
    expect(stampWords(item({ estimateMinutes: 120 }), 'box').below).toBe('about 2 hrs');
    expect(guilloche(176, 420)).not.toContain('NaN');
  });
});

describe('resolutions as things', () => {
  it('chooses what suits a goal', () => {
    expect(objectFor(goal(2, 'week'))).toBe('track');
    expect(objectFor(goal(24, 'year'))).toBe('shelf');
    expect(objectFor(goal(2, 'month', { title: 'Read a book' }))).toBe('shelf');
    expect(objectFor(goal(4, 'month'))).toBe('cairn');
    expect(objectFor(goal(200, 'year'))).toBe('cairn');
  });

  it.each([1, 2, 7, 40])('goes once round the track in eight weeks, %i a week', (count) => {
    const laps = trackLaps(goal(count, 'week'), TODAY);
    expect(laps.length).toBe(count > 7 ? 8 : 8 * count);
    laps.slice(1).forEach((lap, i) => expect(lap.from).toBeGreaterThan(laps[i]!.from + laps[i]!.length));
    expect(laps[0]!.length).toBeGreaterThan(5);
    expect(laps.at(-1)!.from + laps.at(-1)!.length).toBeLessThan(trackLength());
    expect(laps.filter((lap) => lap.thisWeek).length).toBe(count > 7 ? 1 : count);
  });

  it('fills what was done, and does not count the weeks before the goal', () => {
    expect(trackLaps(goal(2, 'week'), TODAY).map(({ full }) => full)).toEqual([1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0]);
    expect(trackCount(goal(2, 'week'), TODAY)).toEqual({ done: 10, of: 16, weeks: 8, extra: 1 });
    const young = goal(2, 'week', { since: '2026-12-22', history: [0, 0, 0, 0, 0, 0, 1, 0] });
    expect(trackCount(young, TODAY)).toEqual({ done: 1, of: 4, weeks: 2, extra: 0 });
    expect(trackLaps(young, TODAY).filter(({ before }) => before).length).toBe(12);
    expect(TRACK.height).toBeLessThan(TRACK.width);
  });

  it.each([0, 1, 2, 9, 24, 36])('keeps %i of 24 books on the shelf, side by side', (progress) => {
    const books = shelfBooks(goal(24, 'year', { progress }));
    expect(books.length).toBe(Math.max(24, progress));
    expect(books.filter(({ done }) => done).length).toBe(progress);
    books.forEach((book, i) => {
      expect(book.x + book.width).toBeLessThanOrEqual(SHELF.width);
      const next = books[i + 1];
      if (next?.row === book.row) expect(next.x).toBeGreaterThanOrEqual(book.x + book.width);
      if (book.lean) expect(i).toBe(progress - 1);
    });
  });

  it('leans a book until it touches the one beside it', () => {
    const rad = (n: number) => (n * Math.PI) / 180;
    expect(Math.sin(rad(leanOn(16, 80, 100))) * 80).toBeCloseTo(16);
    expect(Math.tan(rad(leanOn(16, 100, 80))) * 80).toBeCloseTo(16);
  });

  it('piles stones, and lets one stand for several when there are many', () => {
    const { stones, each } = cairnStones(goal(10, 'month', { progress: 3 }));
    expect([stones.length, each, stones.filter(({ full }) => full === 1).length]).toEqual([10, 1, 3]);
    const many = cairnStones(goal(200, 'year', { progress: 10 }));
    expect(many.each).toBe(7);
    expect(many.stones.length).toBeLessThanOrEqual(30);
    expect(many.stones.slice(0, 3).map(({ full }) => full)).toEqual([1, 10 / 7 - 1, 0]);
    for (const { x, width } of many.stones) expect(x - width / 2).toBeGreaterThanOrEqual(-2);
  });

  it('counts out loud only what has a word of its own', () => {
    const run = goal(2, 'week');
    const read = goal(24, 'year', { title: 'Read', progress: 1 });
    expect(objectsLine([run, read])).toEqual({ lead: 'Eleven runs.', accent: 'One book.' });
    expect(objectsLine([goal(4, 'month', { title: 'Yoga', progress: 2 })])).toEqual({ lead: 'Things you', accent: 'keep doing.' });
    expect(objectsLine([])).toEqual({ lead: 'Things you', accent: 'keep doing.' });
  });
});

describe('a ticket', () => {
  it('tears from the side that is pulled, and all the way after a while', () => {
    expect(pull(0, 0, 0.9)).toEqual({ torn: 0, hinge: 'start', turn: 0 });
    expect(pull(40, 0, 0.1).hinge).toBe('end');
    expect(pull(200, 0, 0.5).torn).toBe(1);
    expect(pull(-50, 0, 0.5).torn).toBe(0);
    expect(comesOff(pull(20, 0, 0.5), 0)).toBe(false);
    expect(comesOff(pull(60, 0, 0.5), 0)).toBe(true);
    expect(comesOff(pull(30, 0, 0.5), 1.2)).toBe(true);
  });

  it('says how long it was on the list and what comes after', () => {
    const now = new Date('2026-12-28T10:00:00');
    expect(sinceLine('2026-03-04', now)).toBe('On your list since March');
    expect(sinceLine('2026-12-04', now)).toBe('On your list since Dec 4');
    const idea = { item: item(), date: TODAY, start: 600, end: 660 };
    const run = { eventId: 'e', title: 'Run', kind: 'life' as const, date: TODAY, allDay: false, start: 1080, end: 1120, openEnded: false, repeats: false };
    expect(beforeLine(idea, [{ ...run, title: 'Late', start: 1200 }, run, { ...run, title: 'Early', start: 500 }])).toBe('Before Run at 6 PM');
    expect(beforeLine(idea, [])).toBe('Nothing after it');
  });
});

it.each(['--ink-1', '--ink-2', '--ink-3', '--ink-4'])('%s can be read on the paper of every theme', (ink) => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const color = new RegExp(`${ink}: (#\\w{6})`).exec(read('../app/src/ui/lab/life.css'))![1]!;
  const papers = [...read('../app/src/ui/themes.css').matchAll(/--paper: (#\w{6})/g)].map((found) => found[1]!);
  expect(papers.length).toBe(6);
  for (const paper of papers) expect((light(paper) + 0.05) / (light(color) + 0.05)).toBeGreaterThanOrEqual(4.5);
});
