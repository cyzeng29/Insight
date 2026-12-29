import type { ReactNode } from 'react';
import { useNav } from '../app.ts';
import { useLanding } from './focus.ts';
import { BackIcon, CloseIcon } from './icons.tsx';

interface Props {
  /** What is on this page, if no large title says it. */
  label?: string;
  /** A cross instead of an arrow, for pages where something is being made. */
  close?: boolean;
  live?: boolean;
  /** The label is the title of the page, which has no larger one. */
  title?: boolean;
  onBack?: () => void;
  /** A button on the right. */
  children?: ReactNode;
}

/** The top of every page that covers a tab. */
export function PageBar({ label, close, live, title, onBack, children }: Props) {
  const nav = useNav();
  useLanding();
  return (
    <header className="bar">
      <button className="icon-button round" aria-label="Back" onClick={onBack ?? nav.back}>
        {close ? <CloseIcon /> : <BackIcon />}
      </button>
      {title ? <h1>{label}</h1> : label && <p className={live ? 'eyebrow live' : 'eyebrow'}>{label}</p>}
      {children}
    </header>
  );
}
