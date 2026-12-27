import { useNav } from '../app.ts';
import { useLanding } from '../ui/focus.ts';

/** The wording below is a draft. It needs Colin's approval before anyone else gets the app. */
export function SupportCard() {
  return (
    <section className="paper" aria-label="Support">
      <p className="question">This sounds heavy. You don’t have to carry it alone.</p>
      <p>
        If you might hurt yourself or are in danger, please talk to someone now. In the US, you can{' '}
        <a href="tel:988">call 988</a> or <a href="sms:988">text 988</a>, free, day or night. Elsewhere,{' '}
        <a href="https://findahelpline.com" target="_blank" rel="noreferrer">
          find a line near you
        </a>
        .
      </p>
      <p>Is there someone you trust who you could call or sit with today?</p>
      <p className="muted small">Insight+ is a journal, not therapy. It has not contacted anyone.</p>
    </section>
  );
}

export function SupportPage() {
  const nav = useNav();
  useLanding();
  return (
    <main className="screen plain">
      <h1 className="hidden">Support</h1>
      <SupportCard />
      <button className="button quiet" onClick={nav.back}>
        Close
      </button>
    </main>
  );
}
