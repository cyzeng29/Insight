import { useApp, useDate, useLoad, useNav, useOnReturn } from '../app.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { hasPast } from '../core/firstDay.ts';
import { weekDates } from '../core/schedule.ts';
import { hasStory, weekToTell } from '../core/story.ts';
import { stripsOf, type Strip } from '../core/strips.ts';
import { MiniStrips } from '../ui/Strips.tsx';

export interface WeekToTell {
  monday: string;
  strips: Strip[];
}
/** On Sunday and Monday, the week that can be looked back on. Null if there is none. */
export function useStory(): WeekToTell | null | undefined {
  const app = useApp();
  const nav = useNav();
  const today = useDate();
  const monday = weekToTell(today);
  const [story, reload] = useLoad(async () => {
    if (!monday) return null;
    const entries = await app.journal.list();
    const sunday = addDays(monday, 6);
    const ratings = await app.ratings.between();
    if (!hasPast([...entries, ...ratings], today) || !hasStory(entries, ratings, monday, today)) return null;
    return { monday, strips: stripsOf(weekDates(monday), await app.agenda.between(monday, sunday), { answers: await app.lived.between(addDays(monday, -1), sunday) }) };
  }, [today, nav.changes]);
  useOnReturn(reload);
  return story;
}

export function StoryCard({ story: { monday, strips }, onOpen }: { story: WeekToTell; onOpen: () => void }) {
  const range = `${formatDate(monday, { month: 'short', day: 'numeric' })} – ${formatDate(addDays(monday, 6), { month: 'short', day: 'numeric' })}`;
  return (
    <section className="day-card story-card" aria-label="Looking back">
      <MiniStrips strips={strips} />
      <div>
        <button className="day-card-title whole" onClick={onOpen}>
          Your week
        </button>
        <p className="muted small">{range}</p>
      </div>
    </section>
  );
}
