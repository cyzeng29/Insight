const EASE = 'cubic-bezier(0.3, 0.9, 0.3, 1)';

/** Takes a card out of a screen: it fades, `remove` takes it away, and what was below glides up into its place. */
export async function closeGap(card: HTMLElement, remove: () => Promise<void>): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return remove();
  const below: Element[] = [];
  for (let one = card.nextElementSibling; one; one = one.nextElementSibling) below.push(one);
  const before = below[0]?.getBoundingClientRect().top;
  const fading = card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.98)' }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
  await fading.finished.catch(() => {});
  await remove();
  // It stayed, as after a mistake.
  if (card.isConnected) return fading.cancel();
  const by = (before ?? 0) - (below[0]?.getBoundingClientRect().top ?? 0);
  if (by > 0) for (const one of below) one.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 380, easing: EASE });
}
