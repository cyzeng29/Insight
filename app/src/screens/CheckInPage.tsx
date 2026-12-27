import { PageBar } from '../ui/PageBar.tsx';

export function CheckInPage({ date }: { date?: string }) {
  return (
    <main className="screen plain">
      <PageBar label="Check-in" close />
      <h1>How was {date ?? 'today'}?</h1>
    </main>
  );
}
