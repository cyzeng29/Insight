import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { THEMES } from '../app/src/core/settings.ts';

const css = readFileSync('app/src/ui/themes.css', 'utf8');

function colors(theme: string): Record<string, string> {
  const block = css.split(`[data-theme='${theme}']`)[1]?.split('}')[0] ?? '';
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

const PAIRS = [
  ...['text', 'muted', 'work', 'life', 'alert'].flatMap((ink) => [[ink, 'bg'], [ink, 'card']]),
  ['ink', 'paper'],
  ['ink-muted', 'paper'],
  ['on-work', 'work'],
  ['on-life', 'life'],
] as [string, string][];

test.each(THEMES)('%s text is readable on every background', (theme) => {
  const palette = colors(theme);
  const weak = PAIRS.map(([a, b]) => ({ pair: `${a} on ${b}`, ratio: contrast(palette[a]!, palette[b]!) })).filter((p) => !(p.ratio >= 4.5));
  expect(weak).toEqual([]);
});

test.each(THEMES)('%s colors of measures stand out on every background', (theme) => {
  const palette = colors(theme);
  const measures = [1, 2, 3, 4, 5, 6].map((slot) => palette[`m${slot}`]!);
  expect(measures.flatMap((one) => [contrast(one, palette.bg!), contrast(one, palette.card!)]).filter((ratio) => !(ratio >= 3))).toEqual([]);
  expect(new Set(measures).size).toBe(6);
});

/** The liquid in the bar of a resolution: half its color over the page, under light from the top. See life.css. */
test.each(THEMES)('%s text is readable on every bar', (theme) => {
  const palette = colors(theme);
  const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a: string, b: string, part: number) => `#${parts(a).map((c, i) => Math.round(c * part + parts(b)[i]! * (1 - part)).toString(16).padStart(2, '0')).join('')}`;
  const weak = [1, 2, 3, 4, 5, 6].flatMap((slot) => {
    const color = palette[`m${slot}`]!;
    const liquid = mix(color, palette.bg!, 0.5);
    // The words begin where a third of the light is gone.
    return [liquid, mix('#ffffff', liquid, 0.06)].map((ground) => ({ slot, ratio: contrast(palette.text!, ground) }));
  }).filter(({ ratio }) => !(ratio >= 4.5));
  expect(weak).toEqual([]);
});
