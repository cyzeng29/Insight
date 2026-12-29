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
/** oklch(from color L C h), as in dial.css. */
function tinted([r, g, b]: Rgb, light: number, chroma: number): Rgb {
  const [red, green, blue] = [r, g, b].map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  const [l, m, s] = [
    Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue),
    Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue),
    Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue),
  ];
  const hue = Math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
  const [x, y] = [chroma * Math.cos(hue), chroma * Math.sin(hue)];
  const [p, q, t] = [(light + 0.3963377774 * x + 0.2158037573 * y) ** 3, (light - 0.1055613458 * x - 0.0638541728 * y) ** 3, (light - 0.0894841775 * x - 1.291485548 * y) ** 3];
  return [4.0767416621 * p - 3.3077115913 * q + 0.2309699292 * t, -1.2684380046 * p + 2.6097574011 * q - 0.3413193965 * t, -0.0041960863 * p - 0.7034186147 * q + 1.707614701 * t]
    .map((n) => 255 * (n <= 0.0031308 ? 12.92 * n : 1.055 * n ** (1 / 2.4) - 0.055)) as Rgb;
}

test.each(['light', 'beach'])('%s: "Free" and its times can be read on the band of free time', (theme) => {
  const { life, text } = palette(theme) as { life: Rgb; text: Rgb };
  const block = readFileSync('app/src/ui/lab/dial.css', 'utf8').split(`[data-theme='${theme}'] .wheel`)[1]!.split('}')[0]!;
  const band = (name: string) => {
    const [, light, chroma] = block.match(new RegExp(`--dial-${name}: oklch\\(from var\\(--life\\) ([\\d.]+) ([\\d.]+) h\\)`))!;
    return tinted(life, Number(light), Number(chroma));
  };
  expect(contrast(life, band('pocket'))).toBeGreaterThanOrEqual(4.5);
  expect(contrast(text, band('chosen'))).toBeGreaterThanOrEqual(4.5);
});

const paint = readFileSync('app/src/ui/wheelPaint.ts', 'utf8');
test.each(['light', 'beach'])('%s: the half hours on the scale can be read', (theme) => {
  const { muted, bg } = palette(theme) as { muted: Rgb; bg: Rgb };
  const alpha = Number(paint.match(/: ([\d.]+) \* smooth\(zoom, 0\.8, 1\);/)?.[1] ?? 1);
  expect(contrast(over(muted, bg, alpha), bg)).toBeGreaterThanOrEqual(4.5);
});
