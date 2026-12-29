import { waveOn } from './waveEngine.ts';

/** How the next screen comes in: from a side, from below or above, or in place. */
export type Way = 'left' | 'right' | 'up' | 'down' | 'fade';

let leaving: HTMLElement | undefined;

/** The styles of the app once more, for the copy. Made once. */
let styles: CSSStyleSheet | undefined;
export function sameStyles(): CSSStyleSheet {
  if (styles) return styles;
  styles = new CSSStyleSheet();
  const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => !(rule instanceof CSSFontFaceRule));
  styles.replaceSync(rules.map((rule) => rule.cssText).join('\n'));
  return styles;
}

/**
 * Puts a still picture of the screen in front over the page, which moves off while the next screen comes in. It is a
 * plain copy in a closed shadow: nothing in it runs or listens, and nobody can find it by its text or its name. Returns false when nothing should move.
 */
export function leaveBehind(way: Way): boolean {
  leaving?.remove();
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  // A page that turns to dust leaves in its own way.
  if (document.querySelector('.dust-veil')) return false;
  const screen = [...document.querySelectorAll<HTMLElement>('main')].find((one) => one.getClientRects().length > 0);
  if (!screen) return true;

  const copy = screen.cloneNode(true) as HTMLElement;
  const veil = document.createElement('div');
  veil.className = 'leaving';
  veil.dataset.way = way;
  veil.inert = true;
  veil.setAttribute('aria-hidden', 'true');
  document.body.append(veil);
  leaving = veil;
  // Where 0, 0 is. That is not always the corner of the window.
  const corner = veil.getBoundingClientRect();
  if (getComputedStyle(screen).position !== 'fixed') {
    const { left, top, width } = screen.getBoundingClientRect();
    Object.assign(copy.style, { position: 'absolute', left: `${left - corner.left}px`, top: `${top - corner.top}px`, width: `${width}px`, margin: 0 });
    // A bar that stays at the top would forget in the copy how far that was.
    const bar = screen.querySelector<HTMLElement>(':scope > .bar');
    const moved = bar && bar.offsetTop - parseFloat(getComputedStyle(screen).paddingTop);
    if (moved) Object.assign(copy.querySelector<HTMLElement>(':scope > .bar')!.style, { position: 'relative', top: `${moved}px` });
  }
  for (const dialog of copy.querySelectorAll('dialog')) dialog.remove();
  for (const canvas of screen.querySelectorAll('canvas')) if (canvas.parentElement) waveOn(canvas.parentElement)?.redraw();
  const pictures = copy.querySelectorAll('canvas');
  screen.querySelectorAll('canvas').forEach((canvas, i) => {
    if (canvas.width && canvas.height && canvas.getClientRects().length) pictures[i]!.getContext('2d')?.drawImage(canvas, 0, 0);
  });

  const inside = document.createElement('div');
  inside.className = 'left-behind';
  // Rules for one theme look for it above the element.
  inside.dataset.theme = document.documentElement.dataset.theme;
  inside.append(copy);
  const shadow = veil.attachShadow({ mode: 'closed' });
  shadow.adoptedStyleSheets = [sameStyles()];
  shadow.append(inside);
  // What was scrolled sideways stays there in the copy too.
  const rows = '.day-strip, .slice-scroll, .rail-line';
  const strips = copy.querySelectorAll(rows);
  screen.querySelectorAll(rows).forEach((strip, i) => (strips[i]!.scrollLeft = strip.scrollLeft));
  const done = () => veil.remove();
  veil.addEventListener('animationend', done);
  setTimeout(done, 600);
  return true;
}
