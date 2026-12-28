import { useEffect, useRef } from 'react';

/**
 * The glass at the top of the screen. The page fades into it below the status bar, and once the large title has
 * scrolled away, it is there in small. Only a picture: the title itself stays where it is.
 */
export function TopEdge({ screen }: { screen: unknown }) {
  const edge = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const glass = edge.current!;
    let ready = false;
    const look = () => {
      if (!ready) return;
      const heading = [...document.querySelectorAll<HTMLElement>('.view h1')].find((one) => one.getClientRects().length > 0);
      const scrolled = window.scrollY > 4;
      const small = scrolled && !!heading && heading.getBoundingClientRect().bottom < glass.getBoundingClientRect().bottom - 12;
      const { dataset } = document.documentElement;
      const next = small ? 'title' : scrolled ? 'some' : undefined;
      if (small && glass.dataset.title !== heading.textContent) glass.dataset.title = heading.textContent ?? '';
      if (dataset.scrolled === next) return;
      if (next) dataset.scrolled = next;
      else delete dataset.scrolled;
    };
    delete document.documentElement.dataset.scrolled;
    // Not before the screen has come in.
    const timer = setTimeout(() => ((ready = true), look()), 280);
    window.addEventListener('scroll', look, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', look);
    };
  }, [screen]);
  return <div ref={edge} className="top-edge" aria-hidden="true" />;
}
