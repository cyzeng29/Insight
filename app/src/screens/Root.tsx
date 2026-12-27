import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppContext, NavContext, useApp, useLoad, useNav, type App, type Nav, type Page, type Tab } from '../app.ts';
import { JournalIcon, LifeIcon, PlusIcon, TodayIcon, WeekIcon } from '../ui/icons.tsx';
import { EntryPage } from './EntryPage.tsx';
import { EventPage, NewEventPage } from './EventPage.tsx';
import { JournalScreen } from './JournalScreen.tsx';
import { LifeItemPage } from './LifeItemPage.tsx';
import { LifeScreen } from './LifeScreen.tsx';
import { PlanPage } from './PlanPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { SupportPage } from './SupportCard.tsx';
import { TodayScreen } from './TodayScreen.tsx';
import { WeekScreen } from './WeekScreen.tsx';
import { Welcome } from './Welcome.tsx';
import { EditPage, WritePage } from './WritePage.tsx';

export function Root({ app }: { app: App }) {
  return (
    <ErrorBoundary>
      <AppContext value={app}>
        <Launch />
      </AppContext>
    </ErrorBoundary>
  );
}

function Launch() {
  const { settings } = useApp();
  const [onboarded, reload] = useLoad(async () => (await settings.get('onboarded')) ?? false);
  if (onboarded === undefined) return null;
  return onboarded ? <Main restart={reload} /> : <Welcome onDone={reload} />;
}

function Main({ restart }: { restart: () => void }) {
  const [tab, setTab] = useState<Tab>('today');
  const [pages, setPages] = useState<Page[]>([]);
  const [weekDate, setWeekDate] = useState<string>();
  const [changes, setChanges] = useState(0);
  const [message, setMessage] = useState<{ text: string; undo?: () => Promise<void> }>();
  const page = pages.at(-1);

  const nav = useMemo<Nav>(
    () => ({
      changes,
      tab: (next, date) => {
        setMessage(undefined);
        setPages([]);
        setWeekDate(date);
        setTab(next);
      },
      open: (next) => {
        // A message must not cover what the user came to the next page for.
        setMessage(undefined);
        setPages((all) => [...all, next]);
      },
      swap: (next) => setPages((all) => [...all.slice(0, -1), next]),
      back: () => setPages((all) => all.slice(0, -1)),
      say: (text, undo) => setMessage({ text, undo }),
      restart,
    }),
    [restart, changes],
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, page]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), message.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <NavContext value={nav}>
      {page ? <PageView page={page} /> : <TabView tab={tab} weekDate={weekDate} onWeekDate={setWeekDate} />}
      {!page && <Dock tab={tab} />}
      <div role="status">
        {message && (
          <p className="toast">
            {message.text}
            {message.undo && (
              <button
                className="link"
                onClick={async () => {
                  setMessage(undefined);
                  await message.undo!();
                  setChanges((n) => n + 1);
                }}
              >
                Undo
              </button>
            )}
          </p>
        )}
      </div>
    </NavContext>
  );
}

interface TabViewProps {
  tab: Tab;
  weekDate?: string;
  onWeekDate: (date: string) => void;
}

function TabView({ tab, weekDate, onWeekDate }: TabViewProps) {
  switch (tab) {
    case 'today':
      return <TodayScreen />;
    case 'week':
      return <WeekScreen date={weekDate} onDate={onWeekDate} />;
    case 'journal':
      return <JournalScreen />;
    case 'life':
      return <LifeScreen />;
  }
}

function PageView({ page }: { page: Page }) {
  switch (page.name) {
    case 'plan':
      return <PlanPage />;
    case 'new-event':
      return <NewEventPage date={page.date} item={page.item} />;
    case 'life-item':
      return <LifeItemPage itemId={page.itemId} />;
    case 'event':
      return <EventPage eventId={page.eventId} date={page.date} />;
    case 'write':
      return <WritePage questionId={page.questionId} />;
    case 'edit':
      return <EditPage entryId={page.entryId} />;
    case 'entry':
      return <EntryPage entryId={page.entryId} />;
    case 'settings':
      return <SettingsPage />;
    case 'support':
      return <SupportPage />;
  }
}

function Dock({ tab }: { tab: Tab }) {
  const nav = useNav();
  const current = (name: Tab) => (tab === name ? ('page' as const) : undefined);
  return (
    <nav className="dock">
      <button aria-current={current('today')} onClick={() => nav.tab('today')}>
        <TodayIcon />
        Today
      </button>
      <button aria-current={current('week')} onClick={() => nav.tab('week')}>
        <WeekIcon />
        Week
      </button>
      <button className="dock-main" aria-label="Plan" onClick={() => nav.open({ name: 'plan' })}>
        <PlusIcon />
      </button>
      <button aria-current={current('journal')} onClick={() => nav.tab('journal')}>
        <JournalIcon />
        Journal
      </button>
      <button aria-current={current('life')} onClick={() => nav.tab('life')}>
        <LifeIcon />
        Life
      </button>
    </nav>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <ErrorScreen /> : this.props.children;
  }
}

export function ErrorScreen() {
  return (
    <main className="screen plain">
      <h1>Something went wrong</h1>
      <p>Insight+ could not open your journal. Nothing was deleted.</p>
      <button className="button" onClick={() => location.reload()}>
        Try again
      </button>
    </main>
  );
}
