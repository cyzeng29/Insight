import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppContext, NavContext, useApp, useLoad, useNav, type App, type Nav, type Page, type Tab } from '../app.ts';
import { JournalIcon, PenIcon, TodayIcon } from '../ui/icons.tsx';
import { EntryPage } from './EntryPage.tsx';
import { JournalScreen } from './JournalScreen.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { SupportPage } from './SupportCard.tsx';
import { TodayScreen } from './TodayScreen.tsx';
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
  const [message, setMessage] = useState<{ text: string }>();
  const page = pages.at(-1);

  const nav = useMemo<Nav>(
    () => ({
      tab: (next) => {
        setPages([]);
        setTab(next);
      },
      open: (next) => setPages((all) => [...all, next]),
      back: () => setPages((all) => all.slice(0, -1)),
      say: (text) => setMessage({ text }),
      restart,
    }),
    [restart],
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, page]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <NavContext value={nav}>
      {page ? <PageView page={page} /> : tab === 'today' ? <TodayScreen /> : <JournalScreen />}
      {!page && <Dock tab={tab} />}
      <div role="status">{message && <p className="toast">{message.text}</p>}</div>
    </NavContext>
  );
}

function PageView({ page }: { page: Page }) {
  switch (page.name) {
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
      <button className="dock-main" aria-label="Write" onClick={() => nav.open({ name: 'write' })}>
        <PenIcon />
      </button>
      <button aria-current={current('journal')} onClick={() => nav.tab('journal')}>
        <JournalIcon />
        Journal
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
