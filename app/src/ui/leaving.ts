/** How the next screen comes in: from a side, from below or above, or in place. */
export type Way = 'left' | 'right' | 'up' | 'down' | 'fade';

let leaving: HTMLElement | undefined;

/** The styles of the app once more, for the copy. Made once. */
let styles: CSSStyleSheet | undefined;
function sameStyles(): CSSStyleSheet {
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
  leaving = undefined;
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
  if (getComputedStyle(screen).position !== 'fixed') {
    // In the frame of the lab, the phone is not in the corner of the window.
    const phone = document.documentElement.hasAttribute('data-frame') ? document.body.getBoundingClientRect() : { left: 0, top: 0 };
    const { left, top, width } = screen.getBoundingClientRect();
    Object.assign(copy.style, { position: 'absolute', left: `${left - phone.left}px`, top: `${top - phone.top}px`, width: `${width}px`, margin: 0 });
    // A bar that stays at the top would forget in the copy how far that was.
    const bar = screen.querySelector<HTMLElement>(':scope > .bar');
    const moved = bar && bar.offsetTop - parseFloat(getComputedStyle(screen).paddingTop);
    if (moved) Object.assign(copy.querySelector<HTMLElement>(':scope > .bar')!.style, { position: 'relative', top: `${moved}px` });
  }
  for (const dialog of copy.querySelectorAll('dialog')) dialog.remove();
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
  document.body.append(veil);
  const strips = copy.querySelectorAll('.strip');
  screen.querySelectorAll('.strip').forEach((strip, i) => (strips[i]!.scrollLeft = strip.scrollLeft));
  const done = () => veil.remove();
  veil.addEventListener('animationend', done);
  setTimeout(done, 600);
  leaving = veil;
  return true;
}
