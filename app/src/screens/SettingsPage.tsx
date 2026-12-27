import { lazy, Suspense, useState, type ChangeEvent } from 'react';
import { showSavedTheme, showTheme, useAction, useApp, useLoad, useNav, useOnReturn, useSetting } from '../app.ts';
import { deleteEverything, exportData, importData } from '../core/backup.ts';
import { localDate } from '../core/dates.ts';
import { deleteOldData } from '../core/oldData.ts';
import { DEFAULT_LIFE_GOAL, THEMES, type Theme } from '../core/settings.ts';
import { canShare, shareFile } from '../platform/device.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { PageBar } from '../ui/PageBar.tsx';

/** Loaded this way so that other builds hold nothing of the lab. */
const LabSettings = import.meta.env.MODE === 'lab' ? lazy(() => import('../lab/LabSettings.tsx')) : null;

const THEME_NAMES: Record<Theme, string> = {
  dark: 'Dark',
  ocean: 'Ocean',
  forest: 'Forest',
  fiery: 'Fiery',
  light: 'Rosary',
  beach: 'Beach',
};

export function SettingsPage() {
  const nav = useNav();
  return (
    <main className="screen plain">
      <PageBar label="Insight+" />
      <h1>Settings</h1>
      <NameSetting />
      <ThemeSetting />
      <AiSetting />
      <GoalSetting />
      <CalendarSetting />
      <WidgetSetting />
      <DataSettings />
      <button className="soft-link" onClick={() => nav.open({ name: 'licences' })}>
        Licenses
      </button>
      {LabSettings && (
        <Suspense>
          <LabSettings />
        </Suspense>
      )}
    </main>
  );
}

function NameSetting() {
  const [saved, save] = useSetting('name');
  /** Only while it is being typed. */
  const [typed, setTyped] = useState<string>();
  /** Saves every letter, because an iPhone keeps the focus here when "Back" is tapped. */
  function type(next: string) {
    setTyped(next);
    void save(next.trim());
  }
  return (
    <label className="field">
      <span>Your name</span>
      <input maxLength={40} value={typed ?? saved ?? ''} onChange={(event) => type(event.target.value)} onBlur={() => setTyped(undefined)} />
    </label>
  );
}

function ThemeSetting() {
  const [saved, save] = useSetting('theme');
  const current = saved ?? 'dark';
  return (
    <fieldset className="group" style={{ border: 0, padding: 0 }}>
      <legend style={{ marginBottom: '0.75rem' }}>
        <h2>Theme</h2>
      </legend>
      <div className="themes">
        {THEMES.map((theme) => (
          <label key={theme} className="theme" data-theme={theme}>
            <input
              type="radio"
              name="theme"
              checked={current === theme}
              onChange={() => {
                showTheme(theme);
                void save(theme);
              }}
            />
            <i />
            {THEME_NAMES[theme]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function AiSetting() {
  const [allowed, save] = useSetting('aiConsent');
  return (
    <section className="group">
      <h2>AI</h2>
      <label className="row">
        <span>Let AI write my questions and read my plans</span>
        <input type="checkbox" role="switch" className="switch" checked={allowed ?? false} onChange={(event) => save(event.target.checked)} />
      </label>
      <p className="muted small">
        When this is on, up to four entries at a time go through the Insight+ server to Groq. When it is off, nothing you
        write leaves this iPhone.
      </p>
    </section>
  );
}

function GoalSetting() {
  const [saved, save] = useSetting('lifeGoal');
  if (saved === undefined) return null;
  const goal = saved ?? DEFAULT_LIFE_GOAL;
  return (
    <section className="group">
      <h2>Room for life</h2>
      <label className="field">
        <span>{goal > 0 ? `Goal: ${goal}% of planned hours for life` : 'No goal'}</span>
        <input type="range" min={0} max={80} step={5} value={goal} onChange={(event) => save(Number(event.target.value))} />
      </label>
    </section>
  );
}

function CalendarSetting() {
  const { calendar } = useApp();
  const [chosen, save] = useSetting('phoneCalendars');
  const [refused, setRefused] = useState(false);
  const { run } = useAction();
  const [found, reload] = useLoad(
    async () => (chosen && (await calendar.allowed()) ? calendar.calendars() : null),
    [chosen !== null && chosen !== undefined],
  );
  useOnReturn(reload);

  async function toggle(on: boolean) {
    setRefused(false);
    if (!on) return save(null);
    if (!(await calendar.ask())) return setRefused(true);
    await save((await calendar.calendars()).map((one) => one.id));
  }

  return (
    <section className="group">
      <h2>iPhone calendar</h2>
      <label className="row">
        <span>Show events from my iPhone’s calendar</span>
        <input type="checkbox" role="switch" className="switch" checked={!!chosen} onChange={(event) => {
            const on = event.target.checked;
            void run(() => toggle(on), 'The calendar could not be opened. Please try again.');
          }}
         />
      </label>
      <p className="muted small">
        Insight+ only reads them, to show your day and find free time. They never leave this iPhone, and AI never sees them.
      </p>
      {(refused || (chosen && found === null)) && (
        <p className="alert small">Access is off. Turn it on in the iPhone’s Settings, under Apps, insight, Calendars.</p>
      )}
      {chosen &&
        found?.map((one) => (
          <label key={one.id} className="row">
            <span>{one.name}</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={chosen.includes(one.id)}
              onChange={(event) => save(event.target.checked ? [...chosen, one.id] : chosen.filter((id) => id !== one.id))}
            />
          </label>
        ))}
    </section>
  );
}

function WidgetSetting() {
  const { widget } = useApp();
  const nav = useNav();
  const [hidden, save] = useSetting('hideWidgetText');

  async function toggle(on: boolean) {
    await save(on);
    if (!(await widget.update())) nav.say('The widget could not be changed. Please try again.');
  }

  return (
    <section className="group">
      <h2>Widget</h2>
      <label className="row">
        <span>Hide my question on widgets</span>
        <input type="checkbox" role="switch" className="switch" checked={hidden ?? false} onChange={(event) => toggle(event.target.checked)} />
      </label>
      <p className="muted small">Shows a neutral line instead. Other people can see your lock screen.</p>
    </section>
  );
}

function DataSettings() {
  const { api, clock, db, settings, widget } = useApp();
  const nav = useNav();
  const { run } = useAction();
  const first = useConfirm();
  const second = useConfirm();

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void run(() => restore(file));
  }

  async function restore(file: File) {
    try {
      const { added } = await importData(db, await file.text());
      void widget.update();
      nav.say(added === 0 ? 'Imported. No new entries.' : added === 1 ? '1 entry added' : `${added} entries added`);
    } catch (error) {
      return nav.say(error instanceof Error ? error.message : 'This file could not be read');
    }
    await showSavedTheme(settings);
    nav.refresh();
  }

  async function share() {
    await shareFile(`insight-${localDate(clock())}.json`, await exportData(db, clock));
  }

  async function erase() {
    await deleteEverything(db);
    await widget.update();
    deleteOldData(localStorage);
    await showSavedTheme(settings);
    // This can take a while without a good connection. If it fails, a later launch tries again.
    void api.forget().catch(() => {});
    nav.restart();
  }

  return (
    <section className="group">
      <h2>Your data</h2>
      <p className="muted small">An export is a readable file with everything you wrote. Keep it somewhere private.</p>
      {!canShare && <p className="muted small">This page cannot save files. Exporting works in the app on an iPhone.</p>}
      <button className="button quiet" disabled={!canShare} onClick={() => run(share, 'The export could not be made. Please try again.')}>
        Export everything
      </button>
      <label className="button quiet" style={{ textAlign: 'center' }}>
        Import a file
        <input type="file" accept=".json,application/json" onChange={choose} className="hidden-input" />
      </label>
      <button className="button danger" onClick={first.open}>
        Delete everything
      </button>
      <Confirm control={first} title="Delete everything?" action="Continue" onConfirm={second.open}>
        This removes every entry, question, plan and setting from this iPhone, and the server’s record of it.
      </Confirm>
      <Confirm control={second} title="Are you sure?" action="Delete everything for good" onConfirm={() => run(erase, 'Not everything could be deleted. Please try again.')}>
        This cannot be undone. Without an export, nothing can bring your journal back.
      </Confirm>
    </section>
  );
}
