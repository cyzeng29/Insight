import type { ReactNode } from 'react';

const icon = (path: ReactNode) => () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {path}
  </svg>
);

export const TodayIcon = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>);
export const WeekIcon = icon(<path d="M4 6.5h16M4 12h10M4 17.5h13" />);
export const MicIcon = icon(<><rect x="9" y="3" width="6" height="11.5" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>);
export const JournalIcon = icon(<><path d="M4.5 4H16a3.5 3.5 0 0 1 3.5 3.5v9A3.5 3.5 0 0 1 16 20H4.5z" /><path d="M8.5 9.5h7M8.5 13h4" /></>);
export const LifeIcon = icon(<><path d="M5.5 5.5h13a3.2 3.2 0 0 0 3 3v7a3.2 3.2 0 0 0-3 3h-13a3.2 3.2 0 0 0-3-3v-7a3.2 3.2 0 0 0 3-3z" /><path d="M14.5 5.5v13" /></>);
export const SettingsIcon = icon(<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>);
export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const CloseIcon = icon(<path d="M7 7l10 10M17 7L7 17" />);
export const ArrowIcon = icon(<path d="M4 12h15M14 7l5 5-5 5" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const BalanceIcon = icon(<path d="M4 9h9M4 15h5M17 9h3M13 15h7" />);
export const StopIcon = icon(<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />);
export const FaceDownIcon = icon(<><rect x="3" y="13.5" width="18" height="4" rx="2" /><path d="M8 9.5a5.5 5.5 0 0 1 8 0" /><path d="M5.5 7a9.5 9.5 0 0 1 13 0" /></>);
export const MoreIcon = icon(<path d="M6 12h.01M12 12h.01M18 12h.01" />);
export const MinusIcon = icon(<path d="M5 12h14" />);
