import { useEffect, useRef } from 'react';

/** The button that was pressed last. An iPhone does not focus buttons, so the browser cannot tell. */
let pressed: HTMLElement | null = null;
document.addEventListener('click', ({ target }) => (pressed = target instanceof Element ? target.closest('button') : null), true);
// After a touch, base.css hides the outline of a button that is given the focus.
document.addEventListener('pointerdown', () => (document.documentElement.dataset.touch = ''), true);
document.addEventListener('keydown', ({ key }) => key === 'Tab' && delete document.documentElement.dataset.touch, true);

/**
 * Gives VoiceOver and the keyboard a place to start whenever a screen comes to the front:
 * the button that led away from it, or else its heading. `ready` is when the screen has its content.
 */
export function useLanding(ready = true): void {
  const left = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!ready) return;
    // A field that opens with the keyboard already has the focus.
    if (!inView(document.activeElement?.closest('main'))) land(origin(left.current));
    // The button may go once the screen has loaded again, such as the one for an entry that was just deleted.
    const [button, before] = [left.current, pressed];
    const watch = new MutationObserver(() => {
      if (button?.isConnected && pressed === before) return;
      watch.disconnect();
      if (pressed === before && document.activeElement === document.body) land(null);
    });
    if (button?.isConnected) watch.observe(document.body, { childList: true, subtree: true });
    // A screen that gets covered keeps its state, but its effects end.
    return () => {
      watch.disconnect();
      left.current = pressed;
    };
  }, [ready]);
}

/** A tab in the dock is only a way to the screen it was just pressed for. */
const origin = (left: HTMLElement | null) => {
  const tab = '.dock button:not(.dock-main)';
  return left && !left.matches(tab) && !(inView(pressed) && pressed!.matches(tab)) ? left : pressed;
};

/** False for what is covered, leaving or gone. */
const inView = (element?: Element | null) => !!element?.getClientRects().length && !element.closest('[inert]');

function land(button: HTMLElement | null): void {
  const place = inView(button) ? button : [...document.querySelectorAll<HTMLElement>('main h1')].find(inView);
  if (place && place !== button) place.tabIndex = -1;
  place?.focus({ preventScroll: true });
}
