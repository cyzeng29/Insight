import { z } from 'zod';
import type { Db, SqlValue, Statement } from '../platform/db.ts';
import { Weekday } from '../../../shared/contracts.ts';
import { localDate, type Clock } from './dates.ts';
import { isTime } from './events.ts';
import { insertOldEntry, OldEntry } from './oldData.ts';
import { FIRST_MEASURES, MOST_MEASURES } from './ratings.ts';
import { PORTABLE_SETTINGS, THEMES, type SettingKey } from './settings.ts';

const FORMAT = 1;
const text = z.string().min(1);
const when = z.iso.datetime();
const time = z.string().refine(isTime);
const jsonOf = <T>(schema: z.ZodType<T>) =>
  z.string().refine((value) => {
    try {
      return schema.safeParse(JSON.parse(value)).success;
    } catch {
      return false;
    }
  });

/** What each exported setting may hold. */
const SETTINGS: Record<string, z.ZodType> = {
  name: z.string(),
  theme: z.enum(THEMES),
  dayView: z.enum(['dial', 'list']),
  lifeGoal: z.number().min(0).max(100),
  hideWidgetText: z.boolean(),
};

/** Every exported table, with the shape of its rows. Tables come after the ones they refer to. */
const TABLES = {
  questions: z.strictObject({
    id: text,
    for_date: z.iso.date(),
    text,
    state: z.enum(['active', 'replaced']),
    created_at: when,
  }),
  entries: z
    .strictObject({
      id: text,
      text,
      date: z.iso.date().optional(),
      created_at: when,
      updated_at: when,
      question_id: text.nullable(),
      tags: jsonOf(z.array(z.string())),
      ai_check: z.enum(['waiting', 'settled', 'flagged']).default('settled'),
    })
    // Older files do not have the date.
    .transform(({ date, ...row }) => ({ ...row, date: date ?? localDate(new Date(row.created_at)) })),
  question_sources: z.strictObject({ question_id: text, entry_id: text }),
  still_true: z
    .strictObject({ entry_id: text, date: z.iso.date(), now_id: text.nullable() })
    .refine((row) => row.now_id !== row.entry_id),
  life_items: z
    .strictObject({
      id: text,
      type: z.enum(['bucket', 'resolution']),
      title: text,
      estimate_minutes: z.number().int().positive().nullable(),
      target_count: z.number().int().positive().nullable(),
      target_period: z.enum(['week', 'month', 'year']).nullable(),
      done_on: z.iso.date().nullable(),
      hidden_until: z.iso.date().nullable(),
      created_at: when,
    })
    .refine((row) => row.type === 'bucket' || (row.target_count !== null && row.target_period !== null)),
  events: z.strictObject({
    id: text,
    title: text,
    kind: z.enum(['work', 'life']),
    date: z.iso.date(),
    start_time: time.nullable(),
    end_time: time.nullable(),
    time_zone: text,
    all_day: z.union([z.literal(0), z.literal(1)]),
    repeat_days: jsonOf(z.array(Weekday)),
    repeat_until: z.iso.date().nullable(),
    source_text: z.string().nullable(),
    life_item_id: text.nullable().default(null),
  }),
  event_skips: z.strictObject({ event_id: text, date: z.iso.date() }),
  lived: z
    .strictObject({ event_id: text, date: z.iso.date(), state: z.enum(['kept', 'moved', 'slipped']), start_time: time.nullable(), updated_at: when })
    .refine((row) => (row.state === 'moved') === (row.start_time !== null)),
  life_progress: z.strictObject({
    id: text,
    item_id: text,
    date: z.iso.date(),
    amount: z.number().int(),
    event_id: text.nullable(),
  }),
  measures: z.strictObject({
    id: text,
    name: text,
    low: z.string(),
    high: z.string(),
    better: z.enum(['high', 'low']),
    slot: z.number().int().min(1).max(6),
    hidden: z.union([z.literal(0), z.literal(1)]),
    created_at: when,
  }),
  ratings: z.strictObject({ measure_id: text, date: z.iso.date(), value: z.number().int().min(0).max(10), updated_at: when }),
  settings: z
    .strictObject({ key: z.enum(PORTABLE_SETTINGS as [SettingKey, ...SettingKey[]]), value: jsonOf(z.unknown()) })
    .refine(({ key, value }) => SETTINGS[key] && jsonOf(SETTINGS[key]).safeParse(value).success),
} satisfies Record<string, z.ZodType<Record<string, SqlValue>>>;

const TABLE_NAMES = Object.keys(TABLES) as (keyof typeof TABLES)[];

/** Tables added after the first format may be missing from older files. */
const Backup = z.object({
  app: z.literal('insight'),
  format: z.literal(FORMAT),
  tables: z.object({
    questions: z.array(TABLES.questions),
    entries: z.array(TABLES.entries),
    question_sources: z.array(TABLES.question_sources),
    still_true: z.array(TABLES.still_true).default([]),
    life_items: z.array(TABLES.life_items).default([]),
    events: z.array(TABLES.events).default([]),
    event_skips: z.array(TABLES.event_skips).default([]),
    lived: z.array(TABLES.lived).default([]),
    life_progress: z.array(TABLES.life_progress).default([]),
    measures: z.array(TABLES.measures).default([]),
    ratings: z.array(TABLES.ratings).default([]),
    settings: z.array(TABLES.settings),
  }),
});

export async function exportData(db: Db, clock: Clock): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const name of TABLE_NAMES) {
    const rows = await db.all<Record<string, SqlValue>>(`SELECT * FROM ${name}`);
    tables[name] = name === 'settings' ? rows.filter((row) => PORTABLE_SETTINGS.includes(row.key as SettingKey)) : rows;
  }
  return JSON.stringify({ app: 'insight', format: FORMAT, exportedAt: clock().toISOString(), tables }, null, 2);
}

/** Adds what the file holds and this phone does not. Changes nothing if any part of the file is wrong. */
export async function importData(db: Db, file: string): Promise<{ added: number }> {
  const statements = readFile(file);
  const before = await countEntries(db);
  try {
    await db.batch(statements);
  } catch {
    throw notABackup();
  }
  return { added: (await countEntries(db)) - before };
}

/** Tables that are never exported are emptied too. */
export async function deleteEverything(db: Db): Promise<void> {
  const tables = ['drafts', ...TABLE_NAMES].toReversed();
  await db.batch(tables.map((name) => ({ sql: `DELETE FROM ${name}` })));
}

function readFile(file: string): Statement[] {
  let data: unknown;
  try {
    data = JSON.parse(file);
  } catch {
    throw notABackup();
  }
  if (Array.isArray(data)) {
    const old = z.array(OldEntry).safeParse(data);
    if (!old.success) throw notABackup();
    return old.data.map(insertOldEntry);
  }
  const backup = Backup.safeParse(data);
  if (!backup.success) throw notABackup();
  const rows = TABLE_NAMES.flatMap((name) => backup.data.tables[name].map((row) => insertRow(name, row)));
  return backup.data.tables.measures.length > 0 ? [dropUntouchedMeasures, ...rows] : rows;
}

/**
 * Today fills a new phone with the usual things to rate before anyone can import. As long as nobody rated or
 * changed anything, they make room for those of the file, or what the user removed or renamed would be back.
 */
const dropUntouchedMeasures: Statement = {
  sql: `DELETE FROM measures WHERE NOT EXISTS (SELECT 1 FROM ratings) AND NOT EXISTS (
    SELECT 1 FROM measures WHERE hidden = 1 OR (id, name, low, high, better) NOT IN (VALUES ${FIRST_MEASURES.map(() => '(?, ?, ?, ?, ?)').join(', ')})
  )`,
  params: FIRST_MEASURES.flatMap(({ id, name, low, high, better }) => [id, name, low, high, better]),
};

type Row = Record<string, SqlValue>;
const SHOWN = 'SELECT slot FROM measures WHERE hidden = 0';

/** Columns that depend on what is on this phone already. What is here wins. */
const FITTED: Record<string, (row: Row) => { sql: string; params: SqlValue[] }> = {
  // A date can have one active question.
  'questions.state': (row) => ({
    sql: "CASE WHEN EXISTS (SELECT 1 FROM questions WHERE for_date = ? AND state = 'active') THEN 'replaced' ELSE ? END",
    params: [row.for_date!, row.state!],
  }),
  // Everything that is rated has a color of its own.
  'measures.slot': ({ hidden, slot }) => ({
    sql: `CASE WHEN ? = 1 OR ? NOT IN (${SHOWN}) THEN ? ELSE COALESCE(
      (SELECT MIN(column1) FROM (VALUES (1), (2), (3), (4), (5), (6)) WHERE column1 NOT IN (${SHOWN})), ?) END`,
    params: [hidden!, slot!, slot!, slot!],
  }),
  // Without a free color it waits in "Not asked anymore", with its history.
  'measures.hidden': ({ hidden }) => ({ sql: `CASE WHEN (SELECT COUNT(*) FROM (${SHOWN})) >= ${MOST_MEASURES} THEN 1 ELSE ? END`, params: [hidden!] }),
};

function insertRow(table: string, row: Row): Statement {
  const columns = Object.keys(row);
  const values = columns.map((column) => FITTED[`${table}.${column}`]?.(row) ?? { sql: '?', params: [row[column]!] });
  return {
    sql: `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${values.map(({ sql }) => sql).join(', ')})`,
    params: values.flatMap(({ params }) => params),
  };
}

const notABackup = () => new Error('This is not an Insight+ export file');

const countEntries = async (db: Db) => (await db.all<{ n: number }>('SELECT COUNT(*) AS n FROM entries'))[0]!.n;
