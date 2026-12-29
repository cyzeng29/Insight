import type { Db } from '../platform/db.ts';
import type { Clock } from './dates.ts';
import { insertEvent } from './events.ts';
import { insertItem } from './life.ts';
import type { Draft } from './plan.ts';

const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();

/** What has the same name as something open in Life is meant for it: a planned “Run” counts for “Run”. */
async function openItems(db: Db): Promise<Map<string, string>> {
  const rows = await db.all<{ id: string; title: string }>('SELECT id, title FROM life_items WHERE done_on IS NULL ORDER BY created_at DESC');
  return new Map(rows.map(({ id, title }) => [plain(title), id]));
}

/** Saves confirmed drafts, with any resolutions, all at once. Returns the way to take it all back. */
export async function place(db: Db, clock: Clock, drafts: Draft[]): Promise<() => Promise<void>> {
  const open = await openItems(db);
  const itemIds: string[] = [];
  const eventIds: string[] = [];
  const statements = drafts.flatMap(({ input, resolution, placed, someday }) => {
    const goal =
      resolution &&
      insertItem(
        {
          type: 'resolution',
          title: resolution.title,
          estimateMinutes: null,
          target: { count: resolution.targetCount, period: resolution.targetPeriod },
        },
        clock,
      );
    // Without a day, it is something for Someday.
    const item = goal || (someday && !placed && insertItem({ type: 'bucket', title: input.title, estimateMinutes: null, target: null }, clock));
    if (item) itemIds.push(item.id);
    if (!placed) return item ? [item.statement] : [];
    const eventId = crypto.randomUUID();
    eventIds.push(eventId);
    const event = insertEvent(eventId, { ...input, date: input.date ?? '', lifeItemId: item ? item.id : (input.lifeItemId ?? (input.kind === 'life' ? (open.get(plain(input.title)) ?? null) : null)) });
    return item ? [item.statement, event] : [event];
  });
  await db.batch(statements);
  return () =>
    db.batch([
      ...eventIds.map((id) => ({ sql: 'DELETE FROM events WHERE id = ?', params: [id] })),
      ...itemIds.map((id) => ({ sql: 'DELETE FROM life_items WHERE id = ?', params: [id] })),
    ]);
}
