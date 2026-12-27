import './frame.css';

/**
 * On a wide screen, shows the app at the size of an iPhone. There the page does not scroll, the phone in it does.
 * The app asks the window for the scroll position and its size, so the window answers for the phone.
 */
export function framePhone(): void {
  const page = document.documentElement;
  const phone = document.getElementById('root')!;
  const wide = matchMedia('(min-width: 600px) and (min-height: 480px)');
  const framed = () => 'frame' in page.dataset;

  const scrollPage = window.scrollTo.bind(window) as (...args: unknown[]) => void;
  const scrollPhone = phone.scrollTo.bind(phone) as (...args: unknown[]) => void;
  window.scrollTo = (...args: unknown[]) => (framed() ? scrollPhone : scrollPage)(...args);
  phone.addEventListener('scroll', () => framed() && window.dispatchEvent(new Event('scroll')), { passive: true });
  const answer = (name: 'scrollY' | 'innerWidth' | 'innerHeight', inPhone: () => number) => {
    const inPage = Object.getOwnPropertyDescriptor(window, name)?.get;
    if (inPage) Object.defineProperty(window, name, { get: () => (framed() ? inPhone() : inPage.call(window)), configurable: true });
  };
  answer('scrollY', () => phone.scrollTop);
  answer('innerWidth', () => phone.clientWidth);
  answer('innerHeight', () => phone.clientHeight);

  const fit = () => page.toggleAttribute('data-frame', wide.matches);
  fit();
  wide.addEventListener('change', fit);
}

/** The small line beside the phone. */
export function setNote(madeUp: boolean): void {
  document.documentElement.dataset.note = madeUp ? 'Insight+ Lab · made-up data' : 'Insight+ Lab';
}
