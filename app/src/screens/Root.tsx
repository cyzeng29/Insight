import { Activity, Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AppContext, NavContext, useAction, useApp, useLoad, useNav, useOnReturn, useSetting, type App, type Nav, type Page, type Tab } from '../app.ts';
import { localDate } from '../core/dates.ts';
import { linkedQuestion } from '../core/widget.ts';
import { onLink } from '../platform/device.ts';
import { voice } from '../platform/speech.ts';
import { stopDust } from '../ui/dust.ts';
import { JournalIcon, LifeIcon, MicIcon, TodayIcon, WeekIcon } from '../ui/icons.tsx';
import { leaveBehind, sameStyles, type Way } from '../ui/leaving.ts';
import { TopEdge } from '../ui/TopEdge.tsx';
import { BalancePage } from './BalancePage.tsx';
import { BorrowPage } from './BorrowPage.tsx';
import { CheckInPage } from './CheckInPage.tsx';
import { DayPage } from './DayPage.tsx';
import { DonePage } from './DonePage.tsx';
import { EntryPage } from './EntryPage.tsx';
import { EventPage, NewEventPage } from './EventPage.tsx';
import { EntriesPage, JournalScreen } from './JournalScreen.tsx';
import { LicencesPage } from './LicencesPage.tsx';
import { LifeItemPage } from './LifeItemPage.tsx';
import { LifeScreen } from './LifeScreen.tsx';
import { MeasurePage, MeasuresPage } from './MeasuresPage.tsx';
import { MemoryPage } from './MemoryPage.tsx';
import { PastQuestionsPage } from './PastQuestionsPage.tsx';
import { PatternsPage } from './PatternsPage.tsx';
import { PlanPage } from './PlanPage.tsx';
import { RingPage } from './RingPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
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
/** Pages where something is made or said rise from below. The others come from the right. */
const RISES = new Set<Page['name']>([...UNSAVED, 'write', 'edit', 'check-in', 'story', 'support']);

function Main({ restart, firstLaunch }: { restart: () => void; firstLaunch: boolean }) {
  const { clock, questions, settings, widget } = useApp();
  const [tab, setTab] = useState<Tab>('today');
  /** Tabs that were seen stay, with what they showed, and load again quietly when they come back. */
  const [visited, setVisited] = useState<Tab[]>(['today']);
  const front = useRef<Tab>('today');
  /** Where the screen in front came from. */
  const [way, setWay] = useState<Way>();
  const [pages, setPages] = useState<Page[]>([]);
  /** The same as `pages`, also right after a change. */
  const stack = useRef<Page[]>([]);
  const [weekDate, setWeekDate] = useState<string>();
  const [newEvents, setNewEvents] = useState<string[]>([]);
  /** They were there already, and only changed. */
  const [changed, setChanged] = useState(false);
  /** Goes up with every change of tabs, but not when a page closes. */
  const [opened, setOpened] = useState(0);
  const [changes, setChanges] = useState(0);
  /** How often Today was left for another tab: the wheel is back on now. */
  const [turns, setTurns] = useState(0);
  const [message, setMessage] = useState<Message>();
  /** How far the tab and each page above it were scrolled when they were covered. */
  const scrolls = useRef<number[]>([]);
  /** The same for the tabs that are not in front. */
  const tabScrolls = useRef<Partial<Record<Tab, number>>>({});
  function show(next: Page[], from: Way) {
    try {
      setWay(leaveBehind(from) ? from : undefined);
    } catch (error) {
      // Only decoration. The next screen comes in any case.
      console.error('The screen could not leave softly', error);
      setWay(undefined);
    }
    // Whoever moves on, or needs the support card, does not wait for dust to settle.
    stopDust();
    stack.current = next;
    setPages(next);
    scrolls.current.length = Math.min(scrolls.current.length, next.length + 1);
  }

  const nav = useMemo<Nav>(() => {
    const nav: Nav = {
      changes,
      refresh: () => setChanges((n) => n + 1),
      tab: (next, date, planned = []) => {
        setMessage(undefined);
        const last = stack.current.at(-1);
        const here = front.current === next;
        // The chosen tab again: back to its start, as everywhere on an iPhone.
        if (here && !last) {
          setWeekDate(date);
          return window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
        }
        tabScrolls.current[front.current] = scrolls.current[0] ?? window.scrollY;
        // Whoever comes from a page came for something new, which is at the top.
        const top = last || date ? 0 : (tabScrolls.current[next] ?? 0);
        show([], last ? leaves(last) : PLACES.indexOf(next) > PLACES.indexOf(front.current) ? 'right' : 'left');
        scrolls.current = [top];
        setWeekDate(date);
        setNewEvents(planned);
        setChanged(false);
        if (front.current === 'today' && !here) setTurns((n) => n + 1);
        setOpened((n) => n + 1);
        front.current = next;
        setTab(next);
        setVisited((all) => (all.includes(next) ? all : [...all, next]));
      },
      show: (date, ids, changed = false) => {
        const below = stack.current.length > 1;
        // A page of that day is below, and shows it itself.
        if (changed && below) return nav.back();
        if (front.current === 'today' && date === localDate(clock())) nav.tab('today', undefined, ids);
        else nav.tab('week', date, ids);
        setChanged(changed);
      },
      from: () => front.current,
      open: (next) => {
        // A message must not cover what the user came to the next page for.
        setMessage(undefined);
        scrolls.current[stack.current.length] ??= window.scrollY;
        show([...stack.current, next], RISES.has(next.name) ? 'up' : 'right');
      },
      swap: (next) => show([...stack.current.slice(0, -1), next], 'fade'),
      back: () => show(stack.current.slice(0, -1), leaves(stack.current.at(-1))),
      say: (text, undo, high, see) => setMessage({ text, undo, high, see }),
      restart,
    };
    return nav;
  }, [restart, changes]);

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
    // Ready before the first change of screens needs them.
    const timer = setTimeout(sameStyles, 800);
    return () => clearTimeout(timer);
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
      if (unfinished.length > 0) show(unfinished, 'fade');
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
      {visited.map((one) => (
        <Activity key={one} mode={one === tab && pages.length === 0 ? 'visible' : 'hidden'}>
          <div className="view" data-from={way}>
            <TabView tab={one} turns={turns} weekDate={weekDate} newEvents={newEvents} changed={changed} opened={opened} onWeekDate={setWeekDate} />
          </div>
        </Activity>
      ))}
      {pages.map((page, i) => (
        <Activity key={`${i} ${JSON.stringify(page)}`} mode={i < pages.length - 1 ? 'hidden' : 'visible'}>
          <div className="view" data-from={way}>
            <PageView page={page} />
          </div>
        </Activity>
      ))}
      <TopEdge screen={pages.length > 0 ? pages : tab} />
      <Dock tab={tab} covered={pages.length > 0} />
      <div role="status">{message && <Toast {...message} />}</div>
    </NavContext>
  );
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A page goes back the way it came. */
const leaves = (page?: Page): Way => (page && RISES.has(page.name) ? 'down' : 'left');

interface Message {
  text: string;
  undo?: () => Promise<void>;
  high?: boolean;
  see?: () => void;
}

function Toast({ text, undo, high, see }: Message) {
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
  const place = useRef<HTMLParagraphElement>(null);
  // Again when the screen below has loaded, scrolled or put something back. At first the message is only coming in.
  useLayoutEffect(() => {
    keepClear(place.current!);
    const timers = [160, 500, 1000].map((wait) => setTimeout(() => place.current && keepClear(place.current), wait));
    return () => timers.forEach(clearTimeout);
  }, [text, undo]);
  return (
    <p ref={place} className={high ? 'toast is-high' : 'toast'}>
      {text}
      {see && (
        <button className="link" onClick={see}>
          See it
        </button>
      )}
      {undo && (
        <button className="link" onClick={() => run(takeBack)}>
          Undo
        </button>
      )}
    </p>
  );
}

/** A message lies where nothing to read or to press is below it: a little higher, or lower for one at the top. */
function keepClear(toast: HTMLElement): void {
  const now = toast.style.translate;
  toast.style.translate = '';
  const box = toast.getBoundingClientRect();
  const down = box.top < innerHeight / 2;
  const under = (what: string) =>
    [...document.querySelectorAll(what)]
      // The events of a day fill it. They only give way to its plus.
      .filter((one) => !toast.contains(one) && !one.closest('.event') && getComputedStyle(one).visibility === 'visible')
      .map((one) => one.getBoundingClientRect())
      .filter(({ width, height, left, right }) => width > 8 && height > 8 && left < box.right && right > box.left);
  const buttons = under('button, a, input, textarea, .ticket, .dial');
  const words = under('h1, h2, h3, p, q');
  // It stays where it is while it can.
  const steps = [parseFloat(now.split(' ')[1] ?? '0'), ...Array.from({ length: Math.ceil(innerHeight / 4) }, (_, i) => (down ? 4 : -4) * i)].filter(
    (by) => box.top + by >= 8 && box.bottom + by <= innerHeight - 8,
  );
  const near = steps.filter((by) => Math.abs(by) < innerHeight * 0.4);
  // Where everything is a button, a large one has room beside the message.
  for (const [taken, ways] of [[[...buttons, ...words], near], [buttons, steps], [buttons.filter(({ height }) => height < 2.2 * box.height), steps]] as const) {
    const by = ways.find((way) => taken.every(({ top, bottom }) => bottom + 4 <= box.top + way || top - 4 >= box.bottom + way));
    if (by === undefined) continue;
    if (by) toast.style.translate = `0 ${by}px`;
    return;
  }
}

interface TabViewProps {
  tab: Tab;
  turns: number;
  weekDate?: string;
  newEvents: string[];
  changed: boolean;
  opened: number;
  onWeekDate: (date: string) => void;
}

function TabView({ tab, turns, weekDate, newEvents, changed, opened, onWeekDate }: TabViewProps) {
  switch (tab) {
    case 'today':
      return <TodayScreen turns={turns} newEvents={newEvents} />;
    case 'week':
      return <WeekScreen date={weekDate} newEvents={newEvents} changed={changed} opened={opened} onDate={onWeekDate} />;
    case 'journal':
      return <JournalScreen />;
    case 'life':
      return <LifeScreen newItems={newEvents} />;
  }
}

function PageView({ page }: { page: Page }) {
  switch (page.name) {
    case 'plan':
      return <PlanPage />;
    case 'new-event':
      return <NewEventPage date={page.date} startTime={page.startTime} endTime={page.endTime} kind={page.kind} item={page.item} />;
    case 'life-item':
      return <LifeItemPage itemId={page.itemId} type={page.type} />;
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
    case 'word':
      return <WordPage theme={page.theme} measureId={page.measureId} />;
    case 'story':
      return <StoryPage monday={page.monday} />;
    case 'done':
      return <DonePage />;
    case 'memory':
      return <MemoryPage itemId={page.itemId} />;
    case 'borrow':
      return <BorrowPage date={page.date} />;
    case 'balance':
      return <BalancePage monday={page.monday} />;
    case 'day':
      return <DayPage date={page.date} />;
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

function Dock({ tab, covered }: { tab: Tab; covered: boolean }) {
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
    <nav inert={covered} aria-hidden={covered || undefined} className="dock">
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
