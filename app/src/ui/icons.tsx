import type { ReactNode } from 'react';

const icon = (path: ReactNode) => () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {path}
  </svg>
);

export const TodayIcon = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>);
export const JournalIcon = icon(<><path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z" /><path d="M8.5 9h6M8.5 13h4" /></>);
export const PenIcon = icon(<><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" /><path d="M14.5 6.5l3 3" /></>);
export const SettingsIcon = icon(<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>);
export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const WeekIcon = icon(<><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const LifeIcon = icon(<path d="M12 20V11M12 11C12 7 9 5 5 5c0 4 3 6 7 6zM12 14c0-3 2.500-5 6.500-5 0 3.500-2.500 5-6.500 5z" />);
