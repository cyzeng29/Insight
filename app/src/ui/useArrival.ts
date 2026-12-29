import { useEffect, useRef } from 'react';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Something that was just saved comes down to its place, once its screen is there. */
export function letLand(one: Element | null | undefined): void {
  if (!one || calm()) return;
  one.animate(
    [
      { opacity: 0, transform: 'translateY(-1.25rem) scale(1.05)', boxShadow: '0 1.25rem 2rem -0.5rem rgb(0 0 0 / 0.35)' },
      { opacity: 1, offset: 0.45 },
      { opacity: 1, transform: 'none', boxShadow: '0 0 0 0 rgb(0 0 0 / 0)' },
    ],
    { duration: 520, delay: 120, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)', fill: 'backwards' },
  );
}

/** Brings the place into view and lets it land there, once for each list of ids. Nothing is found while it still loads. */
export function useArrival(ids: string[], place: string | undefined): void {
  const done = useRef<string[]>(undefined);
  useEffect(() => {
    if (!place || done.current === ids) return;
    done.current = ids;
    const one = document.querySelector(place);
    const { top, bottom } = one?.getBoundingClientRect() ?? {};
    if (top !== undefined && (top < 80 || bottom! > innerHeight - 120)) one!.scrollIntoView({ block: 'center', behavior: 'instant' });
    letLand(one);
  }, [ids, place]);
}
