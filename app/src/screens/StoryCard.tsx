import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useApp, useDate, useLoad, useNav } from '../app.ts';
import { addDays, formatDate } from '../core/dates.ts';
import { hasPast } from '../core/firstDay.ts';
import { forPictures } from '../core/patterns.ts';
import { dayPlan, weekDates } from '../core/schedule.ts';
import { hasStory, weekToTell, type Turn } from '../core/story.ts';
import { onLook } from '../ui/colors.ts';
import { paintRecord, penFor, RECORD, recordColors } from '../ui/record.ts';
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
  const [turns] = useLoad(async (): Promise<Turn[] | null> => {
    if (!monday || (await showsSupport(app, today))) return null;
    const entries = await app.journal.list();
    const sunday = addDays(monday, 6);
    const ratings = await app.ratings.between();
    if (!hasPast([...entries, ...ratings], today) || !hasStory(entries, ratings, monday, today)) return null;
    const all = await app.agenda.between(monday, sunday);
    const written = await forPictures(entries.filter(({ date }) => date >= monday && date <= sunday));
    return weekDates(monday).map((date) => ({
      date,
      blocks: dayPlan(all, date).blocks,
      pages: written.filter((entry) => entry.date === date).map(({ createdAt }) => new Date(createdAt)).map((at) => at.getHours() * 60 + at.getMinutes()),
    }));
  }, [today, nav.changes]);
  const picture = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!turns) return;
    const draw = () => paintRecord(penFor(picture.current!, RECORD.size - 44), turns, 7, recordColors(), true);
    draw();
    return onLook(draw);
  }, [turns]);
  if (turns === undefined) return null;
  if (!turns || !monday) return otherwise;
  const range = `${formatDate(monday, { month: 'short', day: 'numeric' })} – ${formatDate(addDays(monday, 6), { month: 'short', day: 'numeric' })}`;
  return (
    <section className="day-card story-card" aria-label="Looking back">
      <canvas ref={picture} aria-hidden="true" />
      <div>
        <button className="day-card-title whole" onClick={() => nav.open({ name: 'story', monday })}>
          Your week
        </button>
        <p className="muted small">{range}</p>
      </div>
    </section>
  );
}
