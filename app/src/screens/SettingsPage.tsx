import { useEffect, useState, type ChangeEvent } from 'react';
import { showTheme, useApp, useNav, useSetting } from '../app.ts';
import { deleteEverything, exportData, importData } from '../core/backup.ts';
import { localDate } from '../core/dates.ts';
import { deleteOldData } from '../core/oldData.ts';
import { THEMES, type Theme } from '../core/settings.ts';
import { shareFile } from '../platform/device.ts';
import { Confirm, useConfirm } from '../ui/Confirm.tsx';
import { BackIcon } from '../ui/icons.tsx';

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
      <header className="bar">
        <button className="icon-button" aria-label="Back" onClick={nav.back}>
          <BackIcon />
        </button>
      </header>
      <h1>Settings</h1>
      <NameSetting />
      <ThemeSetting />
      <AiSetting />
      <DataSettings />
    </main>
  );
}

function NameSetting() {
  const [saved, save] = useSetting('name');
  const [name, setName] = useState('');
  useEffect(() => setName(saved ?? ''), [saved]);
  return (
    <label className="field">
      <span>Your name</span>
      <input maxLength={40} value={name} onChange={(event) => setName(event.target.value)} onBlur={() => save(name.trim())} />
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
        <span>Let AI read entries to write my questions</span>
        <input type="checkbox" role="switch" className="switch" checked={allowed ?? false} onChange={(event) => save(event.target.checked)} />
      </label>
      <p className="muted small">
        When this is on, up to four entries at a time go through the Insight+ server to Groq. When it is off, nothing you
        write leaves this iPhone.
      </p>
    </section>
  );
}

function DataSettings() {
  const { api, clock, db } = useApp();
  const nav = useNav();
  const first = useConfirm();
  const second = useConfirm();

  async function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const { added } = await importData(db, await file.text());
      nav.say(added === 1 ? '1 entry added' : `${added} entries added`);
    } catch (error) {
      nav.say(error instanceof Error ? error.message : 'This file could not be read');
    }
  }

  async function erase() {
    await deleteEverything(db);
    deleteOldData(localStorage);
    showTheme('dark');
    // If this fails, the next launch tries again.
    await api.forget().catch(() => {});
    nav.restart();
  }

  return (
    <section className="group">
      <h2>Your data</h2>
      <p className="muted small">An export is a readable file with everything you wrote. Keep it somewhere private.</p>
      <button className="button quiet" onClick={async () => shareFile(`insight-${localDate(clock())}.json`, await exportData(db, clock))}>
        Export everything
      </button>
      <label className="button quiet" style={{ textAlign: 'center' }}>
        Import a file
        <input type="file" accept=".json,application/json" onChange={restore} className="hidden-input" />
      </label>
      <button className="button danger" onClick={first.open}>
        Delete everything
      </button>
      <Confirm control={first} title="Delete everything?" action="Continue" onConfirm={second.open}>
        This removes every entry, question and setting from this iPhone, and the server's record of it.
      </Confirm>
      <Confirm control={second} title="Are you sure?" action="Delete everything for good" onConfirm={erase}>
        This cannot be undone. Without an export, nothing can bring your journal back.
      </Confirm>
    </section>
  );
}
