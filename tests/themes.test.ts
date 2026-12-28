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

const glass = readFileSync('app/src/ui/lab/glass.css', 'utf8');
const isLight = (theme: string) => theme === 'light' || theme === 'beach';
/** A number from the glass: that of the light themes, or that of all. */
function part(name: string, theme: string): number {
  const [all, light] = [...glass.matchAll(new RegExp(`--${name}: ([\\d.]+)%;`, 'g'))].map((m) => Number(m[1]) / 100);
  return isLight(theme) ? light! : all!;
}
const over = (top: string, below: string, alpha: number): string =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * alpha + parseInt(below.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;

/** The page where each light is strongest, and every part of a sheet of glass on it. */
function surfaces(theme: string): Record<string, string> {
  const palette = colors(theme);
  const glow = isLight(theme) ? 1 : Number(glass.match(/var\(--glow-a\) (\d+)%/)![1]) / 100;
  const pages = { bg: palette.bg!, ...Object.fromEntries(['glow-a', 'glow-b', 'glow-c'].map((one) => [one, over(palette[one]!, palette.bg!, glow)])) };
  const sheen = isLight(theme) ? '#ffffff' : palette.text!;
  return Object.fromEntries(
    Object.entries(pages).flatMap(([name, page]) => [[name, page], ...['lit', 'dim', 'low'].map((one) => [`${one} glass on ${name}`, over(sheen, page, part(one, theme))])]),
  );
}

test.each(THEMES)('%s text is readable on glass, wherever the light falls', (theme) => {
  const palette = colors(theme);
  const weak = Object.entries(surfaces(theme)).flatMap(([where, color]) =>
    ['text', 'muted', 'work', 'life', 'alert'].map((ink) => ({ ink, where, ratio: Number(contrast(palette[ink]!, color).toFixed(2)) })).filter(({ ratio }) => ratio < 4.5),
  );
  expect(weak).toEqual([]);
});

test.each(THEMES)('%s buttons are readable where the light falls on them', (theme) => {
  const palette = colors(theme);
  const light = Number(glass.match(/white (\d+)%, var\(--fill/)![1]) / 100;
  for (const kind of ['work', 'life']) expect(contrast(palette[`on-${kind}`]!, over('#ffffff', palette[kind]!, light))).toBeGreaterThanOrEqual(4.5);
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
/** An event in the Week: a part of its color over the page, under its own light. See week.css. */
test.each(['light', 'beach'])('%s events have the color of their side, and readable text', (theme) => {
  const palette = colors(theme);
  const week = readFileSync('app/src/ui/lab/week.css', 'utf8');
  const ink = Number(week.match(/--event-ink: (\d+)%/)![1]) / 100;
  const [low, , high] = [...week.match(/--event-light: .*/)![0].matchAll(/\/ ([\d.]+)\)/g)].map((m) => Number(m[1])).sort();
  const grounds = ['work', 'life'].map((kind) => over(palette[kind]!, palette.bg!, ink));
  for (const ground of grounds) {
    for (const light of [low!, high!]) expect(contrast(palette.text!, over('#ffffff', ground, light))).toBeGreaterThanOrEqual(4.5);
    // The line below the title, in its own softer color.
    expect(contrast(over(palette.text!, palette.muted!, 0.7), ground)).toBeGreaterThanOrEqual(4.5);
  }
});
