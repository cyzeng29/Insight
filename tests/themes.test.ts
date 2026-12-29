import { readdirSync, readFileSync } from 'node:fs';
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

/** Quiet buttons and fields: a little of the text's color on any box. */
test.each(THEMES)('%s quiet buttons and fields are readable', (theme) => {
  const palette = colors(theme);
  const [all, light] = [...glass.matchAll(/--soft: color-mix\(in srgb, var\(--text\) (\d+)%/g)].map((m) => Number(m[1]) / 100);
  const weak = Object.values(surfaces(theme)).filter((ground) => !(contrast(palette.text!, over(palette.text!, ground, isLight(theme) ? light! : all!)) >= 4.5));
  expect(weak).toEqual([]);
});

test.each(THEMES)('%s buttons are readable where the light falls on them', (theme) => {
  const palette = colors(theme);
  const light = Number(glass.match(/white (\d+)%, var\(--fill/)![1]) / 100;
  for (const kind of ['work', 'life']) expect(contrast(palette[`on-${kind}`]!, over('#ffffff', palette[kind]!, light))).toBeGreaterThanOrEqual(4.5);
});
/** An event in the Week: a part of its color on white, under its own light. See week.css. */
test.each(['light', 'beach'])('%s events have the color of their side, and readable text', (theme) => {
  const palette = colors(theme);
  const week = readFileSync('app/src/ui/lab/week.css', 'utf8');
  const ink = Number(week.match(/--event-ink: (\d+)%/)![1]) / 100;
  const [low, , high] = [...glass.match(/--tint-light: linear.*/)![0].matchAll(/\/ ([\d.]+)\)/g)].map((m) => Number(m[1])).sort();
  const grounds = ['work', 'life'].map((kind) => over(palette[kind]!, '#ffffff', ink));
  for (const ground of grounds) {
    for (const light of [low!, high!]) expect(contrast(palette.text!, over('#ffffff', ground, light))).toBeGreaterThanOrEqual(4.5);
    // The line below the title, in its own softer color.
    expect(contrast(over(palette.text!, palette.muted!, 0.7), ground)).toBeGreaterThanOrEqual(4.5);
  }
});

/** Small parts of life or work on a page: an idea in the Week, an open stub, the chip of a plan. */
test.each(THEMES)('%s text is readable on soft areas of work and life', (theme) => {
  const palette = colors(theme);
  const weak = Object.entries(surfaces(theme)).flatMap(([where, page]) => {
    const base = isLight(theme) ? '#ffffff' : page;
    return [
      // An idea lies on the page itself.
      ...(where.includes('glass') ? [] : [['life', over(palette.life!, base, 0.14)]]),
      ['text', over(palette.life!, base, 0.2)],
      ['text', over(palette.work!, base, 0.2)],
      ['text', over(palette.work!, isLight(theme) ? '#ffffff' : palette.bg!, isLight(theme) ? 0.46 : 0.36)],
    ].map(([ink, ground]) => ({ ink, where, ratio: Number(contrast(palette[ink!]!, ground!).toFixed(2)) })).filter(({ ratio }) => ratio < 4.5);
  });
  expect(weak).toEqual([]);
});

/** A form: a light of work or life lies over the whole page, and pills of it on the glass. See event-form.css. */
test.each(THEMES)('%s forms are readable in the color of work and life', (theme) => {
  const palette = colors(theme);
  const sheen = isLight(theme) ? '#ffffff' : palette.text!;
  for (const kind of ['work', 'life']) {
    const tone = palette[kind]!;
    const page = over(tone, palette.bg!, 0.15);
    for (const ground of [page, ...['lit', 'dim', 'low'].map((one) => over(sheen, page, part(one, theme)))]) {
      const soft = (below: string) => over(palette.text!, below, 0.88);
      const marked = over(tone, ground, 0.13);
      const pairs = [[soft(ground), ground], [soft(marked), marked], [palette.text!, marked], [over(tone, palette.text!, 0.74), ground], [over(palette.alert!, palette.text!, 0.52), ground]];
      expect(pairs.map(([ink, below]) => Number(contrast(ink!, below!).toFixed(2))).filter((ratio) => ratio < 4.5), `${kind} on ${ground}`).toEqual([]);
    }
  }
});

/** The darkest places that text was measured on in screenshots: in the shade of the ring, and where two lights meet. */
test.each([['light', '#dacce4'], ['light', '#e4cad7'], ['beach', '#a0cfc2']])('%s text is readable on its darkest page, %s', (theme, page) => {
  const palette = colors(theme);
  expect(['text', 'muted', 'work', 'life', 'alert'].filter((ink) => !(contrast(palette[ink]!, page) >= 4.5))).toEqual([]);
});

test.each(THEMES)('%s has text at 7:1 when the phone asks for more contrast', (theme) => {
  const palette = colors(theme);
  const sheen = isLight(theme) ? '#ffffff' : palette.text!;
  const pages = [palette.bg!, ...['lit', 'dim', 'low'].map((one) => over(sheen, palette.bg!, part(one, theme)))];
  const weak = ['muted', 'work', 'life', 'alert'].flatMap((ink) => pages.map((page) => ({ ink, page, ratio: contrast(palette[`${ink}-more`]!, page) })).filter(({ ratio }) => !(ratio >= 7)));
  expect(weak).toEqual([]);
  for (const kind of ['work', 'life']) expect(contrast(palette[`on-${kind}`]!, palette[`${kind}-more`]!)).toBeGreaterThanOrEqual(7);
});

/** What is left of red, green and blue light in an eye without one of its cones (Machado and others, 2009). */
const EYES: Record<string, number[][]> = {
  'all cones': [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'no red': [[0.152, 1.053, -0.205], [0.115, 0.786, 0.099], [-0.004, -0.048, 1.052]],
  'no green': [[0.367, 0.861, -0.228], [0.28, 0.673, 0.047], [-0.012, 0.043, 0.969]],
  'no blue': [[1.256, -0.077, -0.179], [-0.078, 0.931, 0.148], [0.005, 0.691, 0.304]],
};
const times = (matrix: number[][], [x, y, z]: number[]) => matrix.map(([a, b, c]) => a! * x! + b! * y! + c! * z!);
/** How different two colors look to that eye, in OKLab. 2 can just be seen side by side. */
function apart(a: string, b: string, eye: number[][]): number {
  const [one, two] = [a, b].map((hex) => {
    const light = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const seen = times(eye, light).map((c) => Math.min(1, Math.max(0, c)));
    const cones = times([[0.4122, 0.5363, 0.0514], [0.2119, 0.6807, 0.1074], [0.0883, 0.2817, 0.63]], seen).map(Math.cbrt);
    return times([[0.2105, 0.7936, -0.0041], [1.978, -2.4286, 0.4506], [0.0259, 0.7828, -0.8087]], cones);
  });
  return 100 * Math.hypot(...one!.map((n, i) => n - two![i]!));
}

test.each(THEMES)('%s work and life can be told apart, also without one kind of cone', (theme) => {
  const palette = colors(theme);
  const near = Object.entries(EYES).map(([eye, matrix]) => ({ eye, apart: apart(palette.work!, palette.life!, matrix) })).filter((one) => !(one.apart >= 7.5));
  expect(near).toEqual([]);
});

test.each(['light', 'beach'])('%s shows what is chosen, on white glass', (theme) => {
  const lens = Number(glass.match(/--lens: color-mix\(in srgb, var\(--text\) (\d+)%/)![1]) / 100;
  expect(contrast(over(colors(theme).text!, '#ffffff', lens), '#ffffff')).toBeGreaterThanOrEqual(1.2);
});

test('colors live in themes.css', () => {
  const names = (theme: string) => Object.keys(colors(theme)).filter((name) => name !== 'leaf').sort();
  for (const theme of THEMES) expect(names(theme)).toEqual(names('dark'));
  /** Black and white of masks and light, and the dark screen of "Face down". */
  const known: Record<string, string[]> = {
    'voice.css': ['#050505', '#d9d2c5', '#b5ad9f', '#8f8779'],
  };
  const stray = readdirSync('app/src/ui/lab').filter((file) => file.endsWith('.css')).flatMap((file) => {
    const own = readFileSync(`app/src/ui/lab/${file}`, 'utf8').match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    return own.filter((color) => !/^#0000?$|^#0{6}$/.test(color) && !known[file]?.includes(color)).map((color) => `${file} ${color}`);
  });
  const others = [readFileSync('app/src/ui/base.css', 'utf8').match(/#[0-9a-f]{3,8}\b/gi) ?? []].flat();
  expect([...stray, ...others]).toEqual([]);
});
