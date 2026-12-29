/** The screen changes a moment after its data. Looks before each frame is drawn, so that nothing jumps. */
async function gone(card: HTMLElement): Promise<void> {
  for (let i = 0; i < 30 && card.isConnected; i++) await new Promise((next) => requestAnimationFrame(next));
}
const EASE = 'cubic-bezier(0.3, 0.9, 0.3, 1)';

/** Takes a card out of a screen: it fades, `remove` takes it away, and what was below glides up into its place. VoiceOver and the keyboard go on there. */
export async function closeGap(card: HTMLElement, remove: () => Promise<void>): Promise<void> {
  const below: Element[] = [];
  for (let one = card.nextElementSibling; one; one = one.nextElementSibling) below.push(one);
  const goOn = () => {
    const heading = below[0]?.querySelector<HTMLElement>('h2');
    if (!heading || card.isConnected || document.activeElement !== document.body) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    await remove();
    await gone(card);
    return goOn();
  }
  const before = below[0]?.getBoundingClientRect().top;
  const fading = card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.98)' }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
  await fading.finished.catch(() => {});
  await remove();
  await gone(card);
  // It stayed, as after a mistake.
  if (card.isConnected) return fading.cancel();
  const by = (before ?? 0) - (below[0]?.getBoundingClientRect().top ?? 0);
  if (by > 0) for (const one of below) one.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 380, easing: EASE });
  goOn();
}
