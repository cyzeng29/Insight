import { readFileSync } from 'node:fs';
import { beforeEach, expect, test } from 'vitest';
import { exportData, importData } from '../app/src/core/backup.ts';
import { MOST_MEASURES, Ratings } from '../app/src/core/ratings.ts';
import type { Db } from '../app/src/platform/db.ts';
import { clockAt, freshDb } from './helpers.ts';

/** True defects in round 1 of the lab, found by QA. Each test fails until its defect is fixed. */

const clock = clockAt('2026-12-27T21:00:00');
let db: Db;
let ratings: Ratings;
beforeEach(async () => {
  db = await freshDb();
  ratings = new Ratings(db, clock);
});

test('a backup keeps what the usual measures were changed into, on a phone that opened Today first', async () => {
  await ratings.measures();
  await ratings.change('stress', { name: 'Back pain', low: 'None', high: 'Severe', better: 'low' });
  await ratings.hide('people');
  await ratings.rate('stress', '2026-12-26', 9);
  const file = await exportData(db, clock);

  const other = await freshDb();
  const there = new Ratings(other, clock);
  // The card on Today asks for them before anybody can import.
  await there.measures();
  await importData(other, file);
  const all = await there.measures({ hidden: true });
  // Otherwise the 9 for pain is now a 9 for stress.
  expect(all.find(({ id }) => id === 'stress')).toMatchObject({ name: 'Back pain' });
  expect(all.find(({ id }) => id === 'people')).toMatchObject({ hidden: true });
});

test('after an import there are at most six to rate, each with its own color', async () => {
  for (const { id } of await ratings.measures()) await ratings.remove(id);
  for (let i = 0; i < MOST_MEASURES; i++) await db.run(
    `INSERT INTO measures VALUES (?, ?, '', '', 'high', ?, 0, '2026-12-01T12:00:00.000Z')`, [`own-${i}`, `Own ${i}`, i + 1],
  );
  const file = await exportData(db, clock);
  const other = await freshDb();
  const there = new Ratings(other, clock);
  await there.measures();
  await importData(other, file);
  const shown = await there.measures();
  expect(shown.length).toBeLessThanOrEqual(MOST_MEASURES);
  expect(new Set(shown.map(({ slot }) => slot)).size).toBe(shown.length);
});

test('measures that were all removed stay removed', async () => {
  for (const { id } of await ratings.measures()) await ratings.remove(id);
  expect(await ratings.measures()).toEqual([]);
});

/* Text that the wheel draws. Its colors are mixed in wheelPaint.ts. */

const css = readFileSync('app/src/ui/themes.css', 'utf8');
type Rgb = [number, number, number];
function palette(theme: string): Record<string, Rgb> {
  const block = css.split(`[data-theme='${theme}']`)[1]!.split('}')[0]!;
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*#([0-9a-f]{6})/g)].map((m) => [m[1], [0, 2, 4].map((i) => parseInt(m[2]!.slice(i, i + 2), 16)) as Rgb]),
  );
}
const over = (ink: Rgb, paper: Rgb, alpha: number) => ink.map((n, i) => n * alpha + paper[i]! * (1 - alpha)) as Rgb;
function contrast(a: Rgb, b: Rgb): number {
  const light = (color: Rgb) => {
    const [r, g, bl] = color.map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
const paint = readFileSync('app/src/ui/wheelPaint.ts', 'utf8');

test.each(['light', 'beach'])('%s: "Free" and its times can be read on the band of free time', (theme) => {
  const { life, bg } = palette(theme) as { life: Rgb; bg: Rgb };
  const share = Number(paint.match(/free: 'color-mix\(in srgb, var\(--life\) (\d+)%/)![1]) / 100;
  expect(contrast(life, over(life, bg, share))).toBeGreaterThanOrEqual(4.5);
});

test.each(['light', 'beach'])('%s: the half hours on the scale can be read', (theme) => {
  const { muted, bg } = palette(theme) as { muted: Rgb; bg: Rgb };
  const alpha = Number(paint.match(/: ([\d.]+) \* smooth\(zoom, 0\.8, 1\);/)?.[1] ?? 1);
  expect(contrast(over(muted, bg, alpha), bg)).toBeGreaterThanOrEqual(4.5);
});
