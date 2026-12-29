import { isLight, themeColors, type Color } from './colors.ts';

/** The colors of the theme, and that of a written page: paper, or ink on a light theme. */
export function pageColors(): { at: (name: string) => Color; page: Color } {
  const at = themeColors();
  return { at, page: at(isLight() ? 'ink' : 'paper') };
}

/** A canvas of so many units, sharp on this screen, with 0, 0 in the middle. */
export function penFor(canvas: HTMLCanvasElement, width: number, height = width): CanvasRenderingContext2D {
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(3, devicePixelRatio);
  const [wide, high] = [Math.round((canvas.clientWidth || box.width) * ratio), Math.round((canvas.clientHeight || box.height) * ratio)];
  if (canvas.width !== wide || canvas.height !== high) [canvas.width, canvas.height] = [wide, high];
  const pen = canvas.getContext('2d')!;
  pen.setTransform(wide / width, 0, 0, high / height, wide / 2, high / 2);
  pen.clearRect(-width / 2, -height / 2, width, height);
  return pen;
}
