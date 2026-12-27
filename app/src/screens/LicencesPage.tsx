import { useLoad, useNav } from '../app.ts';
import { BackIcon } from '../ui/icons.tsx';

export function LicencesPage() {
  const nav = useNav();
  // Loaded only here, because the texts are long.
  const [licences] = useLoad(async () => (await import('../licences/index.ts')).LICENCES);
  return (
    <main className="screen plain">
      <header className="bar">
        <button className="icon-button" aria-label="Back" onClick={nav.back}>
          <BackIcon />
        </button>
      </header>
      <h1>Licences</h1>
      <p className="muted small">Insight+ is built with the work of others. Thank you.</p>
      {licences &&
        Object.entries(licences).map(([name, text]) => (
          <details key={name} className="licence">
            <summary>{name}</summary>
            <p className="muted small">{text}</p>
          </details>
        ))}
    </main>
  );
}
