export type Color = [number, number, number];

/** The colors of the theme that is on, from its CSS variables. */
export function themeColors(): (name: string) => Color {
  const css = getComputedStyle(document.documentElement);
  const known = new Map<string, Color>();
  return (name) => {
    let color = known.get(name);
    if (!color) {
      const hex = css.getPropertyValue(`--${name}`).trim();
      known.set(name, (color = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Color));
    }
    return color;
  };
}
/** Tells a drawing when it has to be made again: there is another theme, or the phone asks for more contrast. */
export function onLook(changed: () => void): () => void {
  const theme = new MutationObserver(changed);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const contrast = matchMedia('(prefers-contrast: more)');
  contrast.addEventListener('change', changed);
  return () => {
    theme.disconnect();
    contrast.removeEventListener('change', changed);
  };
}
/** By the page itself: colors of the system change what color-scheme says. */
export const isLight = () => themeColors()('bg')[1] > 0.5;
export const mix = (a: Color, b: Color, part: number) => a.map((n, i) => n + (b[i]! - n) * part) as Color;
export const ink = ([r, g, b]: Color, alpha: number) => `rgb(${r * 255} ${g * 255} ${b * 255} / ${alpha})`;
