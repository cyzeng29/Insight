import { build, type Rolldown } from 'vite';
import { beforeEach, expect, test, vi } from 'vitest';
import { Journal } from '../app/src/core/journal.ts';
import { Questions } from '../app/src/core/questions.ts';
import { Settings } from '../app/src/core/settings.ts';
import { labApi } from '../app/src/lab/labApi.ts';
import { begin, fill, isMadeUp, startEmpty } from '../app/src/lab/start.ts';
import type { Db } from '../app/src/platform/db.ts';
import { freshDb } from './helpers.ts';

const monday = new Date('2026-12-28T20:00:00');
const tuesday = new Date('2026-12-29T09:00:00');

let db: Db;
beforeEach(async () => {
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  db = await freshDb();
});

const entries = async () => (await db.all<{ n: number; last: string }>('SELECT COUNT(*) AS n, MAX(date) AS last FROM entries'))[0]!;

test('in a browser the lab opens with made-up weeks, and on a new day they end yesterday again', async () => {
  await begin(db, monday, false);
  expect((await entries()).last).toBe('2026-12-27');
  await new Settings(db).set('theme', 'beach');
  await begin(db, tuesday, false);
  expect((await entries()).last).toBe('2026-12-28');
  expect(await new Settings(db).get('theme')).toBe('beach');
});

test('made-up weeks stay when something was written in them', async () => {
  await begin(db, monday, false);
  const { n } = await entries();
  await new Journal(db, () => new Date(monday.getTime() + 60_000)).create({ text: 'My own words' });
  await begin(db, tuesday, false);
  expect(await entries()).toEqual({ n: n + 1, last: '2026-12-28' });
});

test('on an iPhone the lab opens empty, and has no AI until it is filled', async () => {
  const request = { entries: [{ date: '2026-12-28', text: 'My own words' }], avoid: [] };
  await begin(db, monday, true);
  expect((await entries()).n).toBe(0);
  await expect(labApi(db).question(request)).rejects.toMatchObject({ code: 'ai_unavailable' });
  await fill(db, monday);
  expect((await entries()).n).toBeGreaterThan(30);
  expect(await labApi(db).question(request)).toMatchObject({ kind: 'question' });
});

test('no question comes twice, and each belongs to the entries it was made from', async () => {
  await begin(db, monday, false);
  const clock = () => monday;
  const journal = new Journal(db, clock);
  const questions = new Questions(db, labApi(db), journal, new Settings(db), clock);
  const seen = [];
  for (let i = 0; i < 3; i++) {
    const today = i === 0 ? await questions.today() : await questions.replace();
    if (today.state !== 'ready') throw new Error(today.state);
    seen.push(today.question.text);
    await journal.create({ text: `Answer ${i}, about the garden.`, questionId: today.question.id });
  }
  expect(new Set(seen).size).toBe(3);
  const request = { entries: [{ date: '2026-12-28', text: 'The heron stood in the pond all morning.' }], avoid: [] };
  expect(await labApi(db).question(request)).toEqual({ kind: 'question', text: 'You wrote: “The heron stood in the pond all morning.” What would you add to that today?' });
});

test('the lab reads real plans, also without the made-up weeks', async () => {
  await startEmpty(db);
  const { items } = await labApi(db).plan({ text: 'Dentist tomorrow at 3', today: '2026-12-28', timeZone: 'America/Detroit' });
  expect(items).toMatchObject([{ title: 'Dentist', date: '2026-12-29', startTime: '15:00' }]);
});

test('"Start empty" stays empty', async () => {
  await begin(db, monday, false);
  await startEmpty(db);
  await begin(db, tuesday, false);
  expect((await entries()).n).toBe(0);
  expect(await isMadeUp(db)).toBe(false);
});

const files = async (mode: string) => {
  const { output } = (await build({ configFile: 'vite.config.ts', mode, logLevel: 'silent', build: { write: false } })) as Rolldown.RolldownOutput;
  return output.map((file) => ({ name: file.fileName, text: String(file.type === 'chunk' ? file.code : file.source) }));
};

test('the iPhone build holds nothing of the lab', { timeout: 60_000 }, async () => {
  const built = await files('production');
  const all = built.map(({ text }) => text).join('\n');
  expect(all.includes('Delete everything')).toBe(true);
  for (const text of ['Four classes, the standup', 'You said no to one extra shift', 'Kyoto', 'made-up', 'labStart', 'Insight+ Lab', 'insightlab', 'data-frame', 'asm.js']) {
    expect(all.includes(text), text).toBe(false);
  }
  expect(built.filter(({ name }) => name.endsWith('.wasm'))).toEqual([]);
});

test('the lab build is one plain script and one style sheet that load nothing else', { timeout: 60_000 }, async () => {
  const built = await files('lab');
  expect(built.map(({ name }) => name).sort()).toEqual(['app.js', 'index.html', 'style.css']);
  const text = (name: string) => built.find((file) => file.name === name)!.text;
  expect(text('app.js').includes('Four classes, the standup')).toBe(true);
  expect(/import\.meta\.|^import |^export /m.test(text('app.js'))).toBe(false);
  expect(/url\((?!["']?data:)|@import/.test(text('style.css'))).toBe(false);
  expect(text('index.html')).not.toMatch(/type="module"|crossorigin|Content-Security-Policy/);
  expect(text('index.html')).toMatch(/<title>Insight\+ Lab<\/title>\s*<meta name="claude:search"/);
});
