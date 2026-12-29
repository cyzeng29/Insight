import { useLoad } from '../app.ts';
import { PageBar } from '../ui/PageBar.tsx';

export function LicencesPage() {
  // Loaded only here, because the texts are long.
  const [licences] = useLoad(async () => (await import('../licences/index.ts')).LICENCES);
  return (
    <main className="screen plain">
      <PageBar label="Settings" />
      <h1>Licenses</h1>
      <p className="muted small">Insight+ is built with the work of others. Thank you.</p>
      <div>
        {licences &&
          Object.entries(licences).map(([name, text]) => (
            <details key={name} className="licence">
              <summary>{name}</summary>
              <p className="muted small">{text}</p>
            </details>
          ))}
      </div>
    </main>
  );
}
