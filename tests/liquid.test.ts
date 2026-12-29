import { describe, expect, it } from 'vitest';
import { fills, flow, makeLiquid, MOST_BUBBLES, MOST_DROPS, NATURES, nudge, pour, type Inside, type Liquid } from '../app/src/core/liquid.ts';

const INSIDE: Inside = { height: 140, radius: 38 };
/** Runs it until it stands still. Returns the seconds. */
function rest(liquid: Liquid, slope = 0, look: () => void = () => {}): number {
  for (let i = 1; i < 60 * 30; i++) {
    if (!flow(liquid, 1 / 60, INSIDE, slope)) return i / 60;
    look();
  }
  return Infinity;
}

describe('the liquid of a resolution', () => {
  it('fills one glass by its part, and one chamber for each time of a week', () => {
    expect(fills(9, 24, 1)).toEqual([0.375]);
    expect(fills(30, 24, 1)).toEqual([1]);
    expect(fills(1.5, 3, 3)).toEqual([1, 0.5, 0]);
  });

  it.each(NATURES.map((nature, i) => [i + 1, nature] as const))('number %i comes to rest at its level, soon and without spilling', (_, nature) => {
    const liquid = makeLiquid([0.25], nature);
    pour(liquid, [0.5], INSIDE);
    expect(liquid.bubbles.length).toBeGreaterThan(0);
    nudge(liquid, 2, 0.4);
    const seconds = rest(liquid, 0, () => {
      const [one] = liquid.chambers;
      expect(one!.at).toBeGreaterThanOrEqual(0);
      expect(one!.at).toBeLessThanOrEqual(1);
      expect(Math.abs(one!.lean)).toBeLessThanOrEqual(0.6);
    });
    expect(seconds).toBeLessThan(7);
    expect(liquid.chambers[0]).toEqual({ at: 0.5, goal: 0.5, speed: 0, lean: 0, leaning: 0, stir: 0 });
    expect([liquid.bubbles, liquid.drops]).toEqual([[], []]);
  });

  it('lets drops jump when one is taken off, never more than can be drawn', () => {
    const liquid = makeLiquid([1, 1, 0], NATURES[0]!);
    pour(liquid, [1, 0, 0], INSIDE);
    expect(liquid.drops.length).toBeGreaterThan(0);
    expect(liquid.drops.every((drop) => drop.chamber === 1 && drop.rise > 0)).toBe(true);
    for (let i = 0; i < 9; i++) pour(liquid, i % 2 ? [1, 1, 0] : [0, 0, 1], INSIDE);
    expect(liquid.drops.length).toBeLessThanOrEqual(MOST_DROPS);
    expect(liquid.bubbles.length).toBeLessThanOrEqual(MOST_BUBBLES);
    expect(rest(liquid)).toBeLessThan(8);
  });

  it('stays level in a glass that is tipped', () => {
    const liquid = makeLiquid([0.5], NATURES[1]!);
    rest(liquid, 0.08);
    expect(liquid.chambers[0]!.lean).toBe(0.08);
  });
});
