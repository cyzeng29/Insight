import { Activity, Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AppContext, NavContext, useAction, useApp, useLoad, useNav, useOnReturn, useSetting, type App, type Nav, type Page, type Tab } from '../app.ts';
import { localDate } from '../core/dates.ts';
import { linkedQuestion } from '../core/widget.ts';
import { onLink } from '../platform/device.ts';
import { voice } from '../platform/speech.ts';
import { stopDust } from '../ui/dust.ts';
import { JournalIcon, LifeIcon, MicIcon, TodayIcon, WeekIcon } from '../ui/icons.tsx';
import { CheckInPage } from './CheckInPage.tsx';
import { EntryPage } from './EntryPage.tsx';
import { EventPage, NewEventPage } from './EventPage.tsx';
import { EntriesPage, JournalScreen } from './JournalScreen.tsx';
import { LicencesPage } from './LicencesPage.tsx';
import { LifeItemPage } from './LifeItemPage.tsx';
import { LifeScreen } from './LifeScreen.tsx';
import { MeasurePage, MeasuresPage } from './MeasuresPage.tsx';
import { MobilePage } from './MobilePage.tsx';
import { MoonsPage } from './MoonsPage.tsx';
import { PassportPage } from './PassportPage.tsx';
import { PastQuestionsPage } from './PastQuestionsPage.tsx';
import { PatternsPage } from './PatternsPage.tsx';
import { PlanPage } from './PlanPage.tsx';
import { ResolutionsPage } from './ResolutionsPage.tsx';
import { RingPage } from './RingPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { SkyPage } from './SkyPage.tsx';
import { StoryPage } from './StoryPage.tsx';
import { SupportPage } from './SupportCard.tsx';
import { TodayScreen } from './TodayScreen.tsx';
import { WeekScreen } from './WeekScreen.tsx';
import { Welcome } from './Welcome.tsx';
import { WordPage } from './WordPage.tsx';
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
  const welcomed = useRef(false);
  if (onboarded === undefined) return null;
  if (onboarded) return <Main restart={reload} firstLaunch={welcomed.current} />;
  const done = () => {
    welcomed.current = true;
    void reload();
  };
  return <Welcome onDone={done} />;
}

/** What is typed on these pages is not kept anywhere else. */
const UNSAVED = new Set<Page['name']>(['plan', 'new-event', 'event', 'life-item', 'measure']);

function Main({ restart, firstLaunch }: { restart: () => void; firstLaunch: boolean }) {
  const { clock, questions, settings, widget } = useApp();
  const [tab, setTab] = useState<Tab>('today');
  const [pages, setPages] = useState<Page[]>([]);
  /** The same as `pages`, also right after a change. */
  const stack = useRef<Page[]>([]);
  const [weekDate, setWeekDate] = useState<string>();
  const [newEvents, setNewEvents] = useState<string[]>([]);
  const [changes, setChanges] = useState(0);
  const [message, setMessage] = useState<Message>();
  /** How far the tab and each page above it were scrolled when they were covered. */
  const scrolls = useRef<number[]>([]);
  function show(next: Page[]) {
    // Whoever moves on, or needs the support card, does not wait for dust to settle.
    stopDust();
    stack.current = next;
    setPages(next);
    scrolls.current.length = Math.min(scrolls.current.length, next.length + 1);
  }

  const nav = useMemo<Nav>(
    () => ({
      changes,
      refresh: () => setChanges((n) => n + 1),
      tab: (next, date, planned = []) => {
        scrolls.current = [0];
        setMessage(undefined);
        show([]);
        setWeekDate(date);
        setNewEvents(planned);
        setTab(next);
      },
      open: (next) => {
        // A message must not cover what the user came to the next page for.
        setMessage(undefined);
        scrolls.current[stack.current.length] ??= window.scrollY;
        show([...stack.current, next]);
      },
      swap: (next) => show([...stack.current.slice(0, -1), next]),
      back: () => show(stack.current.slice(0, -1)),
      say: (text, undo, high) => setMessage({ text, undo, high }),
      restart,
    }),
    [restart, changes],
  );

  /** Does what a stopped or failed request left undone. Today's question goes first, because it is waited for. */
  const catchUp = () =>
    void questions
      .today()
      .then(() => questions.catchUp())
      .then(({ support }) => support && nav.open({ name: 'support' }))
      .catch((error) => console.error('Catching up failed', error));
  useEffect(() => {
    // The first entry goes out with the request for today's question.
    if (!firstLaunch) catchUp();
  }, []);
  useOnReturn(() => {
    void widget.update();
    catchUp();
  });
  useEffect(() => {
    /** A tap on the widget. Anything but an existing question just opens Today, or what is unfinished. */
    async function follow(url: string) {
      const id = linkedQuestion(url);
      const question = id && (await questions.get(id));
      const support = (await settings.get('supportDate')) === localDate(clock());
      const unfinished = stack.current.slice(0, stack.current.findLastIndex(({ name }) => UNSAVED.has(name)) + 1);
      if (unfinished.length > 0) show(unfinished);
      else nav.tab('today');
      if (question && !support) nav.open({ name: 'write', questionId: question.id });
    }
    return onLink((url) => void follow(url).catch((error) => console.error('Link failed', error)));
  }, []);
  useLayoutEffect(() => {
    window.scrollTo(0, scrolls.current[pages.length] ?? 0);
    scrolls.current.length = Math.min(scrolls.current.length, pages.length);
  }, [tab, pages]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), message.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <NavContext value={nav}>
      {/* Covered screens keep what was typed and where they were. They load again when they come back. */}
      <Activity mode={pages.length > 0 ? 'hidden' : 'visible'}>
        <TabView tab={tab} weekDate={weekDate} newEvents={newEvents} onWeekDate={setWeekDate} />
        <Dock tab={tab} />
      </Activity>
      {pages.map((page, i) => (
        <Activity key={`${i} ${JSON.stringify(page)}`} mode={i < pages.length - 1 ? 'hidden' : 'visible'}>
          <PageView page={page} />
        </Activity>
      ))}
      <div role="status">{message && <Toast {...message} />}</div>
    </NavContext>
  );
}

interface Message {
  text: string;
  undo?: () => Promise<void>;
  high?: boolean;
}

function Toast({ text, undo, high }: Message) {
  const nav = useNav();
  const { run } = useAction();
  async function takeBack() {
    try {
      await undo!();
      nav.say('Undone');
      nav.refresh();
    } catch (error) {
      console.error('Undo failed', error);
      nav.say('This could not be undone. Please try again.', undo);
    }
  }
  return (
    <p className={high ? 'toast is-high' : 'toast'}>
      {text}
      {undo && (
        <button className="link" onClick={() => run(takeBack)}>
          Undo
        </button>
      )}
    </p>
  );
}

interface TabViewProps {
  tab: Tab;
  weekDate?: string;
  newEvents: string[];
  onWeekDate: (date: string) => void;
}

function TabView({ tab, weekDate, newEvents, onWeekDate }: TabViewProps) {
  switch (tab) {
    case 'today':
      return <TodayScreen />;
    case 'week':
      return <WeekScreen date={weekDate} newEvents={newEvents} onDate={onWeekDate} />;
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
      return <NewEventPage date={page.date} startTime={page.startTime} item={page.item} />;
    case 'life-item':
      return <LifeItemPage itemId={page.itemId} />;
    case 'event':
      return <EventPage eventId={page.eventId} date={page.date} />;
    case 'write':
      return <WritePage questionId={page.questionId} about={page.about} ask={page.ask} then={page.then} />;
    case 'entries':
      return <EntriesPage />;
    case 'past-questions':
      return <PastQuestionsPage />;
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
    case 'check-in':
      return <CheckInPage date={page.date} />;
    case 'measures':
      return <MeasuresPage />;
    case 'measure':
      return <MeasurePage measureId={page.measureId} />;
    case 'patterns':
      return <PatternsPage />;
    case 'sky':
      return <SkyPage />;
    case 'word':
      return <WordPage theme={page.theme} measureId={page.measureId} />;
    case 'moons':
      return <MoonsPage />;
    case 'story':
      return <StoryPage monday={page.monday} />;
    case 'passport':
      return <PassportPage />;
    case 'resolutions':
      return <ResolutionsPage />;
    case 'mobile':
      return <MobilePage monday={page.monday} />;
    case 'ring':
      return <RingPage date={page.date} />;
  }
}

const TABS: Record<Tab, { label: string; Icon: () => ReactNode }> = {
  today: { label: 'Today', Icon: TodayIcon },
  week: { label: 'Week', Icon: WeekIcon },
  journal: { label: 'Journal', Icon: JournalIcon },
  life: { label: 'Life', Icon: LifeIcon },
};

/** Where each tab is in the dock. The microphone has the middle. */
const PLACES: (Tab | 'plan')[] = ['today', 'week', 'plan', 'journal', 'life'];

function Dock({ tab }: { tab: Tab }) {
  const nav = useNav();
  const [allowed] = useSetting('aiConsent');
  const plan = () => {
    // It has to start inside this tap. The page takes over the words once it is there.
    if (allowed) voice.start();
    nav.open({ name: 'plan' });
  };
  const button = (name: Tab) => {
    const { label, Icon } = TABS[name];
    return (
      <button aria-label={label} aria-current={tab === name ? 'page' : undefined} onClick={() => nav.tab(name)}>
        <Icon />
        {label}
      </button>
    );
  };
  return (
    <nav className="dock">
      <i className="dock-lens" style={{ '--at': PLACES.indexOf(tab) } as CSSProperties} />
      {button('today')}
      {button('week')}
      <button className="dock-main" aria-label="Plan" onClick={plan}>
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
      <header className="top">
        <p className="eyebrow">Insight+</p>
      </header>
      <h1>Something went wrong</h1>
      <p>Insight+ could not open your journal. Nothing was deleted.</p>
      <button className="button" onClick={() => location.reload()}>
        Try again
      </button>
    </main>
  );
}
