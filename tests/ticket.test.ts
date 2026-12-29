import { describe, expect, it } from 'vitest';
import type { LifeItem } from '../app/src/core/life.ts';
import { doneItems, fitTitle, PLACE, SHAPES, stampDate, stampLook, widthOf } from '../app/src/core/stamps.ts';
import { comesOff, pull, sinceLine, STEPS, TEAR } from '../app/src/core/ticket.ts';

const item = (over: Partial<LifeItem> = {}): LifeItem => ({
  id: 'a', type: 'bucket', title: 'Pottery', estimateMinutes: null, target: null, since: '2026-03-01', doneOn: null,
  hiddenUntil: null, progress: 0, history: [], plannedFor: null, plannedDates: [], ...over,
});
describe('stamps', () => {
  it('gives an item the same stamp every time, and different ones to different items', () => {
    expect(stampLook('a')).toEqual(stampLook('a'));
    const looks = Array.from({ length: 60 }, (_, i) => stampLook(`item ${i}`));
    expect(new Set(looks.map(({ shape }) => shape)).size).toBe(5);
    expect(new Set(looks.map(({ color }) => color)).size).toBe(6);
    for (const { width, height } of Object.values(SHAPES)) {
      expect(width).toBeLessThan(PLACE.width);
      expect(height).toBeLessThan(PLACE.height);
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

  it('are for what was done, the newest first, and never for words of danger', () => {
    const items = [item({ id: 'old', doneOn: '2026-04-09' }), item({ id: 'open' }), item({ id: 'new', doneOn: '2026-12-02' }), item({ id: 'x', title: 'Kill myself', doneOn: '2026-12-03' })];
    expect(doneItems(items).map(({ id }) => id)).toEqual(['new', 'old']);
    expect(stampDate('2026-04-09', 'circle')).toEqual({ above: 'Apr 9', below: '2026' });
    expect(stampDate('2026-04-09', 'box')).toEqual({ above: '', below: 'Apr 9, 2026' });
  });
});

describe('a ticket', () => {
  it('comes apart in any direction, bit by bit, and first on the side that is pulled', () => {
    expect(pull(0, 0, 0.9)).toMatchObject({ torn: 0, steps: 0, hinge: 'top', x: 0, y: 0, turn: 0 });
    expect(pull(40, 0, 0.1).hinge).toBe('bottom');
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.6, -0.8]] as const) {
      expect(pull(x * TEAR, y * TEAR, 0.5)).toMatchObject({ torn: 1, steps: STEPS });
      // It gives from the first pixel.
      const first = pull(x, y, 0.5);
      expect(Math.hypot(first.x, first.y)).toBeGreaterThan(0.1);
      let last = 0;
      for (let far = 0; far < 120; far++) {
        const { torn } = pull(x * far, y * far, 0.5);
        expect(torn).toBeGreaterThanOrEqual(last);
        last = torn;
      }
    }
    // The free end turns away, whichever part is pulled.
    expect(pull(60, 0, 0.9).turn).toBeLessThan(0);
    expect(pull(-60, 0, 0.9).turn).toBeGreaterThan(0);
    expect(comesOff(pull(20, 0, 0.5), 0)).toBe(false);
    expect(comesOff(pull(-50, 0, 0.5), 0)).toBe(true);
    expect(comesOff(pull(0, 25, 0.5), 1.2)).toBe(true);
  });

  it('says how long it was on the list', () => {
    const now = new Date('2026-12-28T10:00:00');
    expect(sinceLine('2026-03-04', now)).toBe('On your list since March');
    expect(sinceLine('2026-12-04', now)).toBe('Added Dec 4');
  });
});
