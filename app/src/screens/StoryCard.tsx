import type { ReactNode } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { hasPast } from '../core/firstDay.ts';
import { weekDates } from '../core/schedule.ts';
import { hasStory, weekToTell } from '../core/story.ts';
import { stripsOf } from '../core/strips.ts';
import { MiniStrips } from '../ui/Strips.tsx';
import { showsSupport } from './CheckInCard.tsx';

/**
 * Lab: on Sunday and Monday, the week can be looked back on. Not on a day when the support card is there.
 * `otherwise` stands in its place when there is nothing to tell, so that Today asks for one thing less.
 */
export function StoryCard({ otherwise }: { otherwise?: ReactNode }) {
  const app = useApp();
  const nav = useNav();
  const today = useDate();
  const monday = weekToTell(today);
  const [strips] = useLoad(async () => {
    if (!monday || (await showsSupport(app, today))) return null;
    const entries = await app.journal.list();
    const sunday = addDays(monday, 6);
    const ratings = await app.ratings.between();
    if (!hasPast([...entries, ...ratings], today) || !hasStory(entries, ratings, monday, today)) return null;
    return stripsOf(weekDates(monday), await app.agenda.between(monday, sunday), { answers: await app.lived.between(addDays(monday, -1), sunday) });
  }, [today, nav.changes]);
  if (strips === undefined) return null;
  if (!strips || !monday) return otherwise;
  const range = `${formatDate(monday, { month: 'short', day: 'numeric' })} – ${formatDate(addDays(monday, 6), { month: 'short', day: 'numeric' })}`;
  return (
    <section className="day-card story-card" aria-label="Looking back">
      <MiniStrips strips={strips} />
      <div>
        <button className="day-card-title whole" onClick={() => nav.open({ name: 'story', monday })}>
          Your week
        </button>
        <p className="muted small">{range}</p>
      </div>
    </section>
  );
}
