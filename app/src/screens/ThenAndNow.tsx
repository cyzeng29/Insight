import type { ReactNode } from 'react';
import { useNav } from '../app.ts';
import { formatDate } from '../core/dates.ts';
import type { Entry } from '../core/journal.ts';
import type { Mark } from '../core/stillTrue.ts';
import { ChangedIcon, CheckIcon } from '../ui/icons.tsx';

const day = (date: string) => formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' });

/** What was said when this answer came back: that it was still true, or not anymore. Beside the page that says what changed, the day is there already. */
export function Marks({ marks, besides }: { marks: Mark[]; besides?: string }) {
  if (marks.length === 0) return null;
  return (
    <span className="still-marks">
      {marks.map(({ date, nowId }) => (
        <span key={date} className="still-mark">
          {nowId ? <ChangedIcon /> : <CheckIcon />}
          {nowId ? 'Not anymore' : 'Still true'}
          {(!nowId || nowId !== besides) && ` · ${day(date)}`}
        </span>
      ))}
    </span>
  );
}

/** Two answers to one question on one page. `children` is the entry that is open. Without another answer it stands alone. */
export function ThenAndNow({ entry, other, marks, children }: { entry: Entry; other: Entry | null; marks: Mark[]; children: ReactNode }) {
  const nav = useNav();
  const marksOf = (one: Entry, besides?: Entry) => <Marks marks={marks.filter(({ entryId }) => entryId === one.id)} besides={besides?.id} />;
  if (!other)
    return (
      <>
        {children}
        {marksOf(entry)}
      </>
    );
  const isNow = other.createdAt <= entry.createdAt;
  const otherPart = (
    <button className="other-answer" onClick={() => nav.open({ name: 'entry', entryId: other.id })}>
      <span className="eyebrow">
        {isNow ? 'Then' : 'Now'} · {day(other.date)}
      </span>
      <span className="other-text">{other.text}</span>
      {marksOf(other, entry)}
    </button>
  );
  const thisPart = (
    <div className="this-answer">
      <p className="eyebrow">
        {isNow ? 'Now' : 'Then'} · {day(entry.date)}
      </p>
      {children}
      {marksOf(entry, other)}
    </div>
  );
  return (
    <div className="then-now">
      {isNow ? otherPart : thisPart}
      {isNow ? thisPart : otherPart}
    </div>
  );
}

/** On the writing page: what was written then, folded. `open` when the new page is about these words. */
export const Before = ({ entry, open }: { entry: Entry; open?: boolean }) => (
  <details className="before" open={open}>
    <summary>What you wrote on {day(entry.date)}</summary>
    <p>{entry.text}</p>
  </details>
);
