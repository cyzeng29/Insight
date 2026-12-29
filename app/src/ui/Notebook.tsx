import type { ReactNode } from 'react';

interface NotebookProps {
  label: string;
  heading: string;
  question?: string;
  children: ReactNode;
}

/** A page of the journal. */
export function Notebook({ label, heading, question, children }: NotebookProps) {
  return (
    <section className="paper notebook" aria-label={label}>
      <p className="eyebrow">{heading}</p>
      {question && <p className="question">{question}</p>}
      <div className="ruled">{children}</div>
    </section>
  );
}
