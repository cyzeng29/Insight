import type { ReactNode } from 'react';

const icon = (path: ReactNode) => () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {path}
  </svg>
);

export const TodayIcon = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>);
export const WeekIcon = icon(<path d="M4 6.5h16M4 12h10M4 17.5h13" />);
export const MicIcon = icon(<><rect x="9" y="3" width="6" height="11.5" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>);
export const JournalIcon = icon(<><path d="M5 4h14v12l-4 4H7a2 2 0 0 1-2-2z" /><path d="M9 9h6M9 13h3.5" /></>);
export const LifeIcon = icon(<><path d="M5 6.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z" /><path d="M14.5 6.5v11" /></>);
export const SettingsIcon = icon(<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>);
export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const CloseIcon = icon(<path d="M7 7l10 10M17 7L7 17" />);
export const ArrowIcon = icon(<path d="M4 12h15M14 7l5 5-5 5" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
