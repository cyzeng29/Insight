import { z } from 'zod';
import type { Db, Statement } from '../platform/db.ts';
import { localDate } from './dates.ts';
import { isTheme, setSetting, Settings } from './settings.ts';

/** An entry as the first version of the app saved and exported it. */
export const OldEntry = z.object({
  id: z.union([z.number(), z.string()]),
  date: z.iso.datetime(),
  text: z.string().trim().min(1),
  tags: z.array(z.string()).default([]),
});
export type OldEntry = z.infer<typeof OldEntry>;

/** The same old entry always gets the same id, so bringing it in twice adds nothing. */
function idFor(entry: OldEntry): string {
  let hash = 0x811c9dc5;
  for (const char of `${entry.date}\n${entry.text}`) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  }
  return `old-${entry.id}-${hash.toString(16)}`;
}

export const insertOldEntry = (entry: OldEntry): Statement => ({
  sql: `INSERT OR IGNORE INTO entries (id, text, date, created_at, updated_at, question_id, tags)
        VALUES (?, ?, ?, ?, ?, NULL, ?)`,
  params: [idFor(entry), entry.text, localDate(new Date(entry.date)), entry.date, entry.date, JSON.stringify(entry.tags)],
});

/**
 * Copies entries from the first version's web storage, once. The old lists stay in
 * place until a later release, so nothing is lost if something goes wrong here.
 */
export async function moveOldData(db: Db, storage: Storage): Promise<number> {
  // The first version kept the user's Groq key as readable text. It is not needed any more.
  storage.removeItem('groq_key');
  if (await new Settings(db).get('oldDataMoved')) return 0;

  const entries = oldKeys(storage)
    .filter((key) => key.endsWith('_entries'))
    .flatMap((key) => readList(storage.getItem(key)));
  const theme = storage.getItem('insight_theme');

  await db.batch([
    ...entries.map(insertOldEntry),
    ...(isTheme(theme) ? [setSetting('theme', theme)] : []),
  ]);

  // Marked as done only when every entry has arrived. Otherwise the next launch tries again.
  const saved = new Set((await db.all<{ id: string }>('SELECT id FROM entries')).map((row) => row.id));
  const ids = new Set(entries.map(idFor));
  if ([...ids].every((id) => saved.has(id))) await db.batch([setSetting('oldDataMoved', true)]);
  return ids.size;
}

export function deleteOldData(storage: Storage): void {
  for (const key of oldKeys(storage)) storage.removeItem(key);
}

const oldKeys = (storage: Storage): string[] =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter((key) => key.startsWith('insight_'));

function readList(json: string | null): OldEntry[] {
  try {
    const list: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(list) ? list.flatMap((item) => OldEntry.safeParse(item).data ?? []) : [];
  } catch {
    return [];
  }
}
