import type { ReactNode } from 'react';
import type { Headline as Words } from '../core/headlines.ts';

interface NotebookProps {
  label: string;
  heading: string;
  question?: string;
  children: ReactNode;
}

/** A page of ruled paper with a red margin line. */
export function Notebook({ label, heading, question, children }: NotebookProps) {
  return (
    <section className="paper notebook" aria-label={label}>
      <p className="eyebrow">{heading}</p>
      {question && <p className="question">{question}</p>}
      <div className="ruled">{children}</div>
    </section>
  );
}

export function Headline({ lead, accent, tone }: Words & { tone: 'work' | 'life' }) {
  return (
    <h1 className="headline">
      {lead} <em className={tone}>{accent}</em>
    </h1>
  );
}
