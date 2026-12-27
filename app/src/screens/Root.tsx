import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppContext, NavContext, useApp, useLoad, useNav, useOnReturn, type App, type Nav, type Page, type Tab } from '../app.ts';
import { localDate } from '../core/dates.ts';
import { linkedQuestion } from '../core/widget.ts';
import { onLink } from '../platform/device.ts';
import { JournalIcon, LifeIcon, MicIcon, TodayIcon, WeekIcon } from '../ui/icons.tsx';
import { EntryPage } from './EntryPage.tsx';
import { EventPage, NewEventPage } from './EventPage.tsx';
import { EntriesPage, JournalScreen } from './JournalScreen.tsx';
import { LicencesPage } from './LicencesPage.tsx';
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
  const { clock, questions, settings, widget } = useApp();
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

  useOnReturn(() => void widget.update());
  useEffect(() => {
    /** A tap on the widget. Anything but an existing question just opens Today. */
    async function follow(url: string) {
      const id = linkedQuestion(url);
      const question = id && (await questions.get(id));
      const support = (await settings.get('supportDate')) === localDate(clock());
      nav.tab('today');
      if (question && !support) nav.open({ name: 'write', questionId: question.id });
    }
    return onLink((url) => void follow(url).catch((error) => console.error('Link failed', error)));
  }, []);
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
      {page ? <PageView key={JSON.stringify(page)} page={page} /> : <TabView tab={tab} weekDate={weekDate} onWeekDate={setWeekDate} />}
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
      return <WritePage questionId={page.questionId} talk={page.talk} />;
    case 'entries':
      return <EntriesPage />;
    case 'edit':
      return <EditPage entryId={page.entryId} />;
    case 'entry':
      return <EntryPage entryId={page.entryId} />;
    case 'settings':
      return <SettingsPage />;
    case 'licences':
      return <LicencesPage />;
    case 'support':
      return <SupportPage />;
  }
}

const TABS: Record<Tab, { label: string; Icon: () => ReactNode }> = {
  today: { label: 'Today', Icon: TodayIcon },
  week: { label: 'Week', Icon: WeekIcon },
  journal: { label: 'Journal', Icon: JournalIcon },
  life: { label: 'Life', Icon: LifeIcon },
};

function Dock({ tab }: { tab: Tab }) {
  const nav = useNav();
  const button = (name: Tab) => {
    const { label, Icon } = TABS[name];
    return (
      <button aria-label={label} aria-current={tab === name ? 'page' : undefined} onClick={() => nav.tab(name)}>
        <Icon />
        {tab === name && label}
      </button>
    );
  };
  return (
    <nav className="dock">
      {button('today')}
      {button('week')}
      <button className="dock-main" aria-label="Plan" onClick={() => nav.open({ name: 'plan' })}>
        <MicIcon />
      </button>
      {button('journal')}
      {button('life')}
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
