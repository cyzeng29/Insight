import { useApp, useLoad, useNav } from '../app.ts';
import { formatDate, greeting, localDate } from '../core/dates.ts';
import { SettingsIcon } from '../ui/icons.tsx';
import { QuestionCard } from './QuestionCard.tsx';

export function TodayScreen() {
  const { clock, journal, settings } = useApp();
  const nav = useNav();
  const [data] = useLoad(async () => ({ name: await settings.get('name'), streak: await journal.streak() }));
  const now = clock();
  return (
    <main className="screen">
      <header className="bar">
        <p className="muted">{formatDate(localDate(now), { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <button className="icon-button" aria-label="Settings" onClick={() => nav.open({ name: 'settings' })}>
          <SettingsIcon />
        </button>
      </header>
      <h1>
        {greeting(now)}
        {data?.name && `, ${data.name}`}
      </h1>
      <QuestionCard />
      {data && data.streak > 1 && <p className="muted">You have written {data.streak} days in a row.</p>}
    </main>
  );
}
