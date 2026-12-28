/** Rows for the saved database, for tests about the week as a mobile. */
export const addEvent = (id: string, title: string, kind: 'work' | 'life', date: string, from: string, to: string | null, item: string | null = null) =>
  `INSERT INTO events (id, title, kind, date, start_time, end_time, time_zone, all_day, repeat_days, repeat_until, source_text, life_item_id) VALUES ('${id}', '${title}', '${kind}', '${date}', '${from}', ${to ? `'${to}'` : 'NULL'}, 'America/Detroit', 0, '[]', NULL, NULL, ${item ? `'${item}'` : 'NULL'});`;
export const addItem = (id: string, title: string, minutes: number) =>
  `INSERT INTO life_items (id, type, title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at) VALUES ('${id}', 'bucket', '${title}', ${minutes}, NULL, NULL, NULL, NULL, '2026-12-01T12:00:00.000Z');`;

/** The week of the design: 34 hours of work and 6 of life. Its Sunday is today, and still free. */
export const FIGMA = [
  addEvent('s1', 'Study', 'work', '2026-12-21', '13:00', '20:00'),
  addEvent('s2', 'Study', 'work', '2026-12-23', '13:00', '20:00'),
  addEvent('l1', 'Lectures', 'work', '2026-12-22', '09:00', '15:00'),
  addEvent('l2', 'Lectures', 'work', '2026-12-24', '09:00', '15:00'),
  addEvent('t1', 'Team', 'work', '2026-12-25', '09:00', '17:00'),
  addEvent('r1', 'Runs', 'life', '2026-12-22', '06:00', '07:30'),
  addEvent('r2', 'Runs', 'life', '2026-12-26', '06:00', '07:30'),
  addEvent('j1', 'Journal', 'life', '2026-12-26', '20:00', '23:00'),
];
