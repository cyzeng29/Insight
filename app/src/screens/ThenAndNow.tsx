import type { ReactNode } from 'react';
import { useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';

const day = (date: string) => formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' });

/** Two answers to one question on one page. `children` is the entry that is open. Without another answer it stands alone. */
export function ThenAndNow({ entry, other, children }: { entry: Entry; other: Entry | null; children: ReactNode }) {
  const nav = useNav();
  if (!other) return children;
  const isNow = other.createdAt <= entry.createdAt;
  const otherPart = (
    <button className="other-answer" onClick={() => nav.open({ name: 'entry', entryId: other.id })}>
      <span className="eyebrow">
        {isNow ? 'Then' : 'Now'} · {day(other.date)}
      </span>
      <span className="other-text">{other.text}</span>
    </button>
  );
  const thisPart = (
    <div className="this-answer">
      <p className="eyebrow">
        {isNow ? 'Now' : 'Then'} · {day(entry.date)}
      </p>
      {children}
    </div>
  );
  return (
    <div className="then-now">
      {isNow ? otherPart : thisPart}
      {isNow ? thisPart : otherPart}
    </div>
  );
}

/** On the writing page: what was written then, folded. */
export const Before = ({ entry }: { entry: Entry }) => (
  <details className="before">
    <summary>What you wrote on {day(entry.date)}</summary>
    <p>{entry.text}</p>
  </details>
);
