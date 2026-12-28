import { needsSupport } from './care.ts';
import { addDays, isDate } from './dates.ts';
import type { Entry } from './journal.ts';
import { baseOf, ingOf, isPhrase, wordsOf, type Word } from './language.ts';
import type { Measure, Rating } from './ratings.ts';

/** Finding what comes back in the journal, and what it goes with. All of it happens on the phone. */

/** Something the user keeps writing about. */
export interface Theme {
  /** Stays the same for the same word, such as "run" for "ran" and "running". */
  id: string;
  /** As the user mostly writes it. */
  label: string;
  /** Oldest first. */
  entryIds: string[];
}

/** How a measure differs between days with a theme and the other rated days with an entry. */
export interface Link {
  theme: Theme;
  measure: Measure;
  /** The average on days with the theme, and on the others. */
  withTheme: number;
  without: number;
  /** How many rated days each average rests on. Days without an entry are on neither side. */
  days: number;
  otherDays: number;
  /** Whether the averages are of the day itself or of the day after. The words have to say so. */
  when: 'same day' | 'next day';
}

/** Whether a number is about the night before its day. That night came before anything written on the day. */
export const ofNight = ({ id }: Pick<Measure, 'id'>): boolean => id === 'sleep';

/** A theme comes back on at least this many days. */
const THEME_DAYS = 3;
/** Two themes that share this much of their entries say the same. */
const SAME = 0.6;
/** A phrase takes the place of its words if it stands in this much of their entries. */
const TOGETHER = 0.8;
/** Fewer days with a theme, or without it, are only a story. */
const LINK_DAYS = 5;
const OTHER_DAYS = 10;
/** Smaller differences, on the scale of 0 to 10, are not worth a sentence. */
const LINK_POINTS = 1;
/** The chance of a finding in a journal where nothing goes with anything. */
const FALSE_ALARM = 0.03;
/** How many themes are compared with the ratings. More would hide the clear ones among chances. */
const LINK_THEMES = 16;
const MOST_LINKS = 6;
const MOST_PER_THEME = 2;

// Reading an entry

interface Page {
  text: string;
  /** Without danger, as far as the phone can tell. */
  safe: boolean;
  words: Word[];
  /** Everything that could be a theme, with the places where it stands. */
  terms: Map<string, number[]>;
  /** Those of one word, and how much each counts here. A word said twice does not count double. */
  single: Map<string, number>;
}

const NO_PAGE: Page = { text: '', safe: false, words: [], terms: new Map(), single: new Map() };
/** By entry id. The check for danger is slow, so an entry is read again only when its words change. */
const pages = new Map<string, Page>();

function pageOf(entry: Entry): Page {
  if (entry.aiCheck === 'flagged') return NO_PAGE;
  const known = pages.get(entry.id);
  if (known?.text === entry.text) return known;
  const page = readPage(entry.text);
  pages.set(entry.id, page);
  return page;
}

function readPage(text: string): Page {
  // The same rule as for questions. An entry that nobody has checked yet is checked here.
  if (needsSupport(text)) return { ...NO_PAGE, text };
  const words = wordsOf(text);
  const terms = new Map<string, number[]>();
  const add = (term: string, at: number) => {
    const places = terms.get(term);
    if (places) places.push(at);
    else terms.set(term, [at]);
  };
  words.forEach((word, i) => {
    if (word.weight === 'strong') add(word.base, i);
    const before = words[i - 1];
    if (before && isPhrase(before, word)) add(`${before.base} ${word.base}`, i - 1);
  });
  const single = new Map([...terms].filter(([term]) => !term.includes(' ')).map(([term, places]) => [term, 1 + Math.log(places.length)]));
  return { text, safe: true, words, terms, single };
}

/**
 * Reads the journal ahead of time in short steps, so that the first look at the patterns of a large one does not stop the screen.
 * Everything else here works without it.
 */
export async function readAhead(entries: Entry[]): Promise<void> {
  await forPictures(entries);
}

/** Whether an entry may be in a picture. Also danger that was never checked, as in an old backup, stays out. */
export const mayShow = (entry: Entry): boolean => pageOf(entry).safe;

/**
 * The entries for a picture, in the same order. Every picture gets its entries from here, so that a hard page
 * never comes up by itself. `most` stops at so many, for a screen that only needs the first ones.
 */
export async function forPictures(entries: Entry[], most = Infinity): Promise<Entry[]> {
  const found: Entry[] = [];
  let start = performance.now();
  for (const entry of entries) {
    if (found.length >= most) break;
    if (mayShow(entry)) found.push(entry);
    if (performance.now() - start < 8) continue;
    await new Promise((resolve) => setTimeout(resolve));
    start = performance.now();
  }
  return found;
}

const inOrder = (a: Entry, b: Entry) => compare(a.date, b.date) || compare(a.createdAt, b.createdAt) || compare(a.id, b.id);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Entries that may be shown in a pattern, oldest first. */
const shown = (entries: Entry[]) => entries.filter(mayShow).sort(inOrder);

// Themes

/** The themes of these entries, most written about first. Entries flagged for care are left out. */
export function themes(entries: Entry[], most = 12): Theme[] {
  return findThemes(shown(entries), most);
}

function findThemes(all: Entry[], most: number): Theme[] {
  const found = new Map<string, { at: number[]; days: number; last: string }>();
  all.forEach((entry, i) => {
    for (const term of pageOf(entry).terms.keys()) {
      const one = found.get(term);
      if (!one) found.set(term, { at: [i], days: 1, last: entry.date });
      else {
        one.at.push(i);
        if (one.last !== entry.date) one.days++;
        one.last = entry.date;
      }
    }
  });
  const often = new Map([...found].filter(([, { days }]) => days >= THEME_DAYS));
  // "Study group" stands for "study" and "group" if they mostly come together. "Call Grandma" does not stand for "Grandma".
  for (const [term, { at }] of often) {
    if (!term.includes(' ')) continue;
    const parts = term.split(' ').filter((part) => found.has(part));
    if (parts.every((part) => at.length >= TOGETHER * found.get(part)!.at.length)) parts.forEach((part) => often.delete(part));
    else often.delete(term);
  }
  const sorted = [...often].sort(([a, x], [b, y]) => y.at.length - x.at.length || y.days - x.days || compare(y.last, x.last) || compare(a, b));
  const chosen: { term: string; at: Set<number> }[] = [];
  for (const [term, { at }] of sorted) {
    if (chosen.length >= most) break;
    const repeats = chosen.some((other) => {
      const shared = at.filter((i) => other.at.has(i)).length;
      return shared >= SAME * (at.length + other.at.size - shared);
    });
    if (!repeats) chosen.push({ term, at: new Set(at) });
  }
  return chosen.map(({ term, at }) => {
    const about = [...at].map((i) => all[i]!);
    return { id: term, label: labelOf(term, about), entryIds: about.map((entry) => entry.id) };
  });
}

/** The form the user writes most, or the plain one if that is also common. Names keep their capital letter. */
function labelOf(term: string, entries: Entry[]): string {
  const parts = term.split(' ');
  return parts
    .map((base, part) => {
      const forms = new Map<string, number>();
      const capitals = new Map<string, number>();
      let inside = 0;
      let named = 0;
      for (const entry of entries) {
        const { words, terms } = pageOf(entry);
        for (const at of terms.get(term) ?? []) {
          const { form, first } = words[at + part]!;
          const lower = form.toLowerCase();
          forms.set(lower, (forms.get(lower) ?? 0) + 1);
          if (first) continue;
          inside++;
          if (form === lower) continue;
          named++;
          capitals.set(form, (capitals.get(form) ?? 0) + 1);
        }
      }
      if (named * 2 > inside) return commonest(capitals);
      const usual = commonest(forms);
      return (forms.get(base) ?? 0) * 3 >= forms.get(usual)! ? base : usual;
    })
    .join(' ');
}

const commonest = (counts: Map<string, number>): string => [...counts].sort(([a, n], [b, m]) => m - n || compare(a, b))[0]![0];

/** One theme by its id, also if it is a rare one. Null when no entry is about it. */
export function themeOf(id: string, entries: Entry[]): Theme | null {
  const about = shown(entries).filter((entry) => pageOf(entry).terms.has(id));
  return about.length > 0 ? { id, label: labelOf(id, about), entryIds: about.map((entry) => entry.id) } : null;
}

/** Where a theme stands in the text of an entry. */
export interface Place {
  start: number;
  end: number;
  /** After "didn't", "no" or "skipped". */
  negated: boolean;
}

export function placesOf(entry: Entry, id: string): Place[] {
  const { words, terms } = pageOf(entry);
  const more = id.split(' ').length - 1;
  return (terms.get(id) ?? []).map((at) => {
    const last = words[at + more]!;
    return { start: words[at]!.at, end: last.at + last.form.length, negated: words[at]!.negated };
  });
}

/** What does not fit into "You wrote about ..." in any form the user writes. */
const SAID = new Map(Object.entries({
  sleep: 'sleep', stress: 'stress', work: 'work', tire: 'being tired', exhaust: 'being exhausted', bore: 'being bored', scare: 'being scared',
  excite: 'being excited', overwhelm: 'being overwhelmed', anxious: 'being anxious', hungry: 'being hungry', sick: 'being sick',
  lonely: 'being lonely', nervous: 'being nervous', awake: 'being awake', cold: 'the cold', quiet: 'the quiet',
}));

/**
 * A theme as it reads after "You wrote about": "running" for "run", "the river", "your thesis", "cooking dinner".
 * It goes by how the user mostly writes it.
 */
export function phrase(theme: Theme, entries: Entry[]): string {
  const { id, label } = theme;
  const said = SAID.get(id);
  if (said && label === label.toLowerCase()) return said;
  const [first = '', ...rest] = label.split(' ');
  const ids = new Set(theme.entryIds);
  const forms = new Map<string, number>();
  const before = new Map<string, number>();
  let uses = 0;
  let plural = 0;
  let verbs = 0;
  const add = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const entry of entries) {
    if (!ids.has(entry.id)) continue;
    const { words, terms } = pageOf(entry);
    for (const at of terms.get(id) ?? []) {
      uses++;
      const ing = ingOf(words[at]!.form);
      if (ing) add(forms, ing);
      if (ing) verbs++;
      const last = words[at + rest.length]!;
      if (last.form.toLowerCase() !== last.base && last.form.endsWith('s')) plural++;
      if (words[at]!.joined) add(before, words[at - 1]!.form.toLowerCase());
    }
  }
  if (uses === 0) return label;
  // A name stays a name: "Maya", but "cooking dinner".
  const named = first !== first.toLowerCase();
  if (!named && verbs * 3 >= uses) return [commonest(forms), ...rest].join(' ');
  if (label !== label.toLowerCase()) return label;
  // Already in the form that reads well, such as "slides" or "pottery class".
  const usually = (...words: string[]) => words.reduce((sum, word) => sum + (before.get(word) ?? 0), 0) * 2 >= uses;
  const one = !label.endsWith('s');
  if (one && plural * 4 >= uses) return `${label}s`.replace(/([^aeiou])ys$/, '$1ies').replace(/(ch|sh|x|z)s$/, '$1es');
  if (usually('my', 'our')) return `your ${label}`;
  if (usually('the')) return `the ${label}`;
  if (one && usually('a', 'an')) return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`;
  return label;
}

/** The entries of a theme that only say it did not happen, such as "Didn't run" or "skipped the run". */
export function onlyNegated(theme: Theme, entries: Entry[]): string[] {
  const ids = new Set(theme.entryIds);
  return entries.filter((entry) => ids.has(entry.id) && isNegated(pageOf(entry), theme.id)).sort(inOrder).map((entry) => entry.id);
}

function isNegated({ words, terms }: Page, term: string): boolean {
  const places = terms.get(term) ?? [];
  return places.length > 0 && places.every((at) => words[at]!.negated);
}

// What goes with what

/**
 * Differences large and steady enough to mention, clearest first.
 * A day that only says "didn't run" is neither a day with running nor one without a word about it, so it is not counted.
 * Sleep is compared with what was written before that night, see `nextDayLinks`. All of them share one limit for chance.
 */
export function links(entries: Entry[], measures: Measure[], ratings: Rating[]): Link[] {
  return compareDays(entries, measures, ratings, (measure) => (ofNight(measure) ? 1 : 0));
}

/**
 * How the day after a day with the theme differs from the day after any other day with an entry.
 * Days that have the theme themselves are left out on both sides, or this would only repeat `links`.
 */
export function nextDayLinks(entries: Entry[], measures: Measure[], ratings: Rating[]): Link[] {
  return compareDays(entries, measures, ratings, () => 1);
}

/** Days since 1970, so that days can be counted without a calendar. */
const dayNumber = (date: string): number => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86_400_000;

interface Finding {
  link: Link;
  chance: number;
  size: number;
  on: Set<number>;
}

function compareDays(entries: Entry[], measures: Measure[], ratings: Rating[], daysLater: (measure: Measure) => 0 | 1): Link[] {
  const byMeasure = new Map<string, Map<number, number>>();
  for (const { measureId, date, value } of ratings) {
    if (!byMeasure.has(measureId)) byMeasure.set(measureId, new Map());
    byMeasure.get(measureId)!.set(dayNumber(date), value);
  }
  const visible = measures.filter((one) => !one.hidden && byMeasure.has(one.id));
  if (visible.length === 0) return [];
  const all = shown(entries);
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  const wrote = new Set(all.map((entry) => dayNumber(entry.date)));

  const findings: Finding[] = [];
  let compared = 0;
  for (const theme of findThemes(all, LINK_THEMES)) {
    const about = new Set<number>();
    const denied = new Set<number>();
    for (const id of theme.entryIds) {
      const entry = byId.get(id)!;
      (isNegated(pageOf(entry), theme.id) ? denied : about).add(dayNumber(entry.date));
    }
    for (const measure of visible) {
      // "Slept badly" and a low number for sleep are the same thing said twice.
      const name = wordsOf(measure.name).map((word) => word.base);
      if (theme.id.split(' ').every((part) => name.includes(part))) continue;
      const later = daysLater(measure);
      const days: number[] = [];
      const values: number[] = [];
      const on: boolean[] = [];
      for (const [day, value] of [...byMeasure.get(measure.id)!].sort(([a], [b]) => a - b)) {
        const other = day - later;
        // A day without an entry says nothing about a theme. Who writes mostly on hard days would find
        // that every theme goes with stress, when it is only the writing that does.
        if (!wrote.has(other)) continue;
        if ((later && about.has(day)) || (denied.has(other) && !about.has(other))) continue;
        days.push(day);
        values.push(value);
        on.push(about.has(other));
      }
      const count = on.filter(Boolean).length;
      const others = on.length - count;
      if (count < LINK_DAYS || others < OTHER_DAYS) continue;
      compared++;
      const withTheme = mean(values.filter((_, i) => on[i]));
      const without = mean(values.filter((_, i) => !on[i]));
      if (Math.abs(withTheme - without) < LINK_POINTS) continue;
      findings.push({
        link: { theme, measure, withTheme, without, days: count, otherDays: others, when: later ? 'next day' : 'same day' },
        // The trend can turn a difference around. Then it is not clear enough either.
        chance: chanceOf(days, on.map(Number), values, withTheme > without),
        size: Math.abs(withTheme - without),
        on: new Set(days.filter((_, i) => on[i])),
      });
    }
  }
  return clearest(surprising(findings, compared));
}

/** Benjamini and Hochberg's rule: with many comparisons, a finding has to be less likely by chance. Clearest first. */
function surprising(findings: Finding[], compared: number): Finding[] {
  const sorted = findings.sort((a, b) => a.chance - b.chance || b.size - a.size);
  const last = sorted.findLastIndex(({ chance }, i) => chance <= (FALSE_ALARM * (i + 1)) / compared);
  return sorted.slice(0, last + 1);
}

/** Few of them: not every measure of one theme, and not one measure for themes that share their days. */
function clearest(findings: Finding[]): Link[] {
  const kept: Finding[] = [];
  for (const one of findings) {
    if (kept.length === MOST_LINKS) break;
    if (kept.filter(({ link }) => link.theme === one.link.theme).length === MOST_PER_THEME) continue;
    const repeats = kept.some(({ link, on }) => {
      const shared = [...one.on].filter((day) => on.has(day)).length;
      return link.measure === one.link.measure && shared * 2 >= Math.min(on.size, one.on.size);
    });
    if (!repeats) kept.push(one);
  }
  return kept.map(({ link }) => link);
}

const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * How likely a difference this large is if the theme and the rating have nothing to do with each other.
 *
 * A bad week makes seven bad days, and themes come in bursts too. Shuffling single days would forget that and find
 * too much, and shuffling whole weeks leaves too few ways to shuffle for a few months. So this is a t-test that counts
 * fewer days when both sides follow their own yesterday (Bartlett's correction). It needs no random numbers.
 * A slow change over all the months is taken out first: a new friend in a spring that got better anyway proves nothing.
 */
function chanceOf(days: number[], theme: number[], values: number[], higher: boolean): number {
  const x = withoutTrend(days, theme);
  const y = withoutTrend(days, values);
  const xx = sumOf(x, x);
  const yy = sumOf(y, y);
  if (xx < 1e-9 || yy < 1e-9) return 1;
  const r = sumOf(x, y) / Math.sqrt(xx * yy);
  if (r > 0 !== higher) return 1;
  const n = days.length;
  const at = new Map(days.map((day, i) => [day, i]));
  let repeated = 1;
  for (let lag = 1; lag <= Math.min(14, n / 4); lag++) {
    let xs = 0;
    let ys = 0;
    let pairs = 0;
    days.forEach((day, i) => {
      const j = at.get(day + lag);
      if (j === undefined) return;
      xs += x[i]! * x[j]!;
      ys += y[i]! * y[j]!;
      pairs++;
    });
    // Days without a rating leave gaps, so each sum is for `pairs` days instead of n.
    if (pairs > 0) repeated += (2 * (xs / xx) * (ys / yy) * n) / pairs;
  }
  // Never more days than there are. The two averages and the trend each take one.
  const free = n / Math.max(1, repeated) - 3;
  if (free < 3) return 1;
  return studentTail(Math.abs(r) * Math.sqrt(free / Math.max(1e-12, 1 - r * r)), free);
}

/** What is left of the values after a straight line through them. */
function withoutTrend(days: number[], values: number[]): number[] {
  const middle = mean(values);
  const midday = mean(days);
  const spread = days.reduce((sum, day) => sum + (day - midday) ** 2, 0);
  const slope = days.reduce((sum, day, i) => sum + (day - midday) * (values[i]! - middle), 0) / spread;
  return values.map((value, i) => value - middle - slope * (days[i]! - midday));
}

const sumOf = (a: number[], b: number[]): number => a.reduce((sum, value, i) => sum + value * b[i]!, 0);

/** Both tails of Student's t, by adding up the area under its curve. */
function studentTail(t: number, free: number): number {
  // With t = √free · tan(angle), the area is that of cos(angle)^(free - 1).
  const from = Math.atan(t / Math.sqrt(free));
  const area = (a: number, b: number) => {
    const steps = 200;
    const width = (b - a) / steps;
    let sum = 0;
    for (let i = 0; i < steps; i++) sum += Math.cos(a + (i + 0.5) * width) ** (free - 1);
    return sum * width;
  };
  return area(from, Math.PI / 2) / area(0, Math.PI / 2);
}

// Lines over time

/** The average of the days around each date, so that a line shows the drift. Null where too little was rated. */
export function smooth(dates: string[], byDate: Map<string, number>, span = 7): (number | null)[] {
  const reach = Math.max(0, Math.floor(span / 2));
  const values = new Map([...byDate].map(([date, value]) => [dayNumber(date), value]));
  // Near days count more. All the weights together are reach + 1.
  const needed = Math.min(3, 2 * reach + 1);
  return dates.map((date) => {
    const day = dayNumber(date);
    let sum = 0;
    let weights = 0;
    let rated = 0;
    let before = false;
    let after = false;
    for (let away = -reach; away <= reach; away++) {
      const value = values.get(day + away);
      if (value === undefined) continue;
      const weight = 1 - Math.abs(away) / (reach + 1);
      sum += value * weight;
      weights += weight;
      rated++;
      before ||= away <= 0;
      after ||= away >= 0;
    }
    // A line ends with the last rated day. Days to come count as not rated, so its last part needs a well filled side.
    return before && after && rated >= needed && weights >= 0.3 * (reach + 1) ? sum / weights : null;
  });
}

// Looking back

export interface Before {
  /** 1, 12, 24 and so on. */
  months: number;
  date: string;
  /** Oldest first. */
  entries: Entry[];
}

/** What was written on this day one month ago, and one or more years ago. Nearest first. */
export function sameDayBefore(entries: Entry[], date: string): Before[] {
  const byDate = new Map<string, Entry[]>();
  for (const entry of entries) if (entry.date < date) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const first = Math.min(year, ...[...byDate.keys()].map((one) => +one.slice(0, 4)));
  const agos = [1, ...Array.from({ length: year - first }, (_, i) => (i + 1) * 12)];
  return agos.flatMap((months) => {
    const total = year * 12 + month - 1 - months;
    const pad = (n: number, length: number) => String(n).padStart(length, '0');
    const before = `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1, 2)}-${pad(day, 2)}`;
    // March 31 has no day a month before.
    const found = isDate(before) ? shown(byDate.get(before) ?? []) : [];
    return found.length > 0 ? [{ months, date: before, entries: found }] : [];
  });
}

/** How a measure was in a week, next to the weeks before. */
export interface Change {
  measure: Measure;
  week: number;
  usual: number;
  days: number;
  usualDays: number;
}

export interface WeekStory {
  monday: string;
  sunday: string;
  words: number;
  daysWritten: number;
  /** What came up on most days, with its entries of this week. */
  theme: Theme | null;
  /** The measures furthest above and below their usual. Which of them is pleasant depends on `better`. */
  higher: Change | null;
  lower: Change | null;
  /** A sentence by the user, as written. */
  quote: { text: string; entryId: string; date: string } | null;
}

const USUAL_WEEKS = 8;

/** A recap of the week that starts on this Monday. It never looks past its Sunday, so an old recap stays as it was. */
export function weekStory(entries: Entry[], measures: Measure[], ratings: Rating[], monday: string): WeekStory {
  const sunday = addDays(monday, 6);
  const all = shown(entries.filter((entry) => entry.date <= sunday));
  const week = all.filter((entry) => entry.date >= monday);
  const changes = changesIn(measures, ratings, monday, sunday);
  const edge = (sign: 1 | -1) =>
    changes.filter((one) => sign * (one.week - one.usual) >= LINK_POINTS).sort((a, b) => sign * (b.week - b.usual - a.week + a.usual))[0] ?? null;
  return {
    monday,
    sunday,
    words: week.reduce((sum, entry) => sum + pageOf(entry).words.length, 0),
    daysWritten: new Set(week.map((entry) => entry.date)).size,
    theme: themeIn(all, week),
    higher: edge(1),
    lower: edge(-1),
    quote: quoteFrom(all, week),
  };
}

/** Once in a week is a mention. On two days it is a theme. */
function themeIn(all: Entry[], week: Entry[]): Theme | null {
  const dates = new Map(week.map((entry) => [entry.id, entry.date]));
  let best: Theme | null = null;
  let most = 1;
  for (const theme of findThemes(all, 40)) {
    const entryIds = theme.entryIds.filter((id) => dates.has(id));
    const days = new Set(entryIds.map((id) => dates.get(id))).size;
    if (days > most) [best, most] = [{ ...theme, entryIds }, days];
  }
  return best;
}

function changesIn(measures: Measure[], ratings: Rating[], monday: string, sunday: string): Change[] {
  const from = addDays(monday, -7 * USUAL_WEEKS);
  return measures
    .filter((one) => !one.hidden)
    .flatMap((measure) => {
      const own = ratings.filter((one) => one.measureId === measure.id);
      const now = own.filter(({ date }) => date >= monday && date <= sunday).map((one) => one.value);
      const before = own.filter(({ date }) => date >= from && date < monday).map((one) => one.value);
      if (now.length < 3 || before.length < 7) return [];
      return [{ measure, week: mean(now), usual: mean(before), days: now.length, usualDays: before.length }];
    });
}

/** Things that can be seen, heard or felt make a sentence come alive. */
const VIVID = new Set(
  `light dark sun rain snow ice wind storm sky star river sea lake street window door kitchen table fridge couch garden tree leaf flower smoke
  fire coffee tea soup bread cake song music voice laugh smile cry dance sing whisper shout quiet silence cold warm wet red blue green yellow
  white black gold train bike car dog cat bird grandma grandpa mom dad smell taste sound kiss hug sweat jaw shoulder finger hair skin breathe`
    .trim()
    .split(/\s+/)
    .map(baseOf),
);
/** Words that are hard to meet again in a recap. */
const HARSH = /\b(?:hate[ds]?|stupid|idiot|loser|failure|disgust\w*|pathetic|panic\w*|cr(?:y|ied|ying)|sob\w*|miserable|depress\w*|alone|lonely|awful|horrible|terrible)\b/i;

/** The short sentence with the most to see in it. */
function quoteFrom(all: Entry[], week: Entry[]): WeekStory['quote'] {
  const rarity = rarityIn(all);
  let best: WeekStory['quote'] = null;
  let top = 0;
  for (const entry of week) {
    for (const text of sentencesOf(entry.text)) {
      const words = wordsOf(text);
      if (words.length < 5 || words.length > 18 || text.length > 120) continue;
      if (words.some((word) => word.weight === 'barred') || HARSH.test(text) || needsSupport(text)) continue;
      const strong = new Map(words.filter((word) => word.weight === 'strong').map((word) => [word.base, word]));
      const vivid = new Set(words.filter((word) => VIVID.has(word.base)).map((word) => word.base)).size;
      if (strong.size + vivid < 2) continue;
      const rare = [...strong.keys()].reduce((sum, term) => sum + rarity(term), 0);
      const score = (rare / Math.log(all.length + 2) + 2 * vivid) / Math.sqrt(words.length + 6);
      if (score > top) [best, top] = [{ text, entryId: entry.id, date: entry.date }, score];
    }
  }
  return best;
}

const sentencesOf = (text: string): string[] =>
  text.split(/(?<=[.!?…]["”’']?)\s+|\s*\n\s*/).map((one) => one.trim()).filter(Boolean);

/** A word in few entries weighs more than one in most of them. */
function rarityIn(entries: Entry[]): (term: string) => number {
  const counts = new Map<string, number>();
  for (const entry of entries) for (const term of pageOf(entry).single.keys()) counts.set(term, (counts.get(term) ?? 0) + 1);
  const values = new Map([...counts].map(([term, n]) => [term, Math.log((entries.length + 1) / n)]));
  return (term) => values.get(term) ?? Math.log(entries.length + 1);
}

export interface Echo {
  entry: Entry;
  /** What both have in common, as the user mostly writes it, most telling first. */
  shared: string[];
  /** From 0 to 1. */
  likeness: number;
}

const LEAST_LIKE = 0.1;
const MOST_SHARED = 5;

/** Earlier entries most like this one, for a thread from page to page. At least two words have to be shared. */
export function echoes(entry: Entry, entries: Entry[], most = 3): Echo[] {
  const own = pageOf(entry);
  const earlier = shown(entries).filter((one) => one.date < entry.date);
  const rarity = rarityIn([...earlier, entry]);
  const length = ({ single }: Page) => {
    let sum = 0;
    for (const [term, count] of single) sum += (rarity(term) * count) ** 2;
    return Math.sqrt(sum);
  };
  const ownLength = length(own);
  const labels = new Map<string, string>();
  const label = (term: string) => {
    if (!labels.has(term)) labels.set(term, labelOf(term, [...earlier, entry]));
    return labels.get(term)!;
  };
  return earlier
    .flatMap((one): Echo[] => {
      const page = pageOf(one);
      const shared = [...own.single.keys()].filter((term) => page.single.has(term));
      if (shared.length < 2) return [];
      const value = (term: string) => rarity(term) ** 2 * own.single.get(term)! * page.single.get(term)!;
      const likeness = shared.reduce((sum, term) => sum + value(term), 0) / (ownLength * length(page));
      if (likeness < LEAST_LIKE) return [];
      return [{ entry: one, shared: shared.sort((a, b) => value(b) - value(a) || compare(a, b)), likeness }];
    })
    .sort((a, b) => b.likeness - a.likeness || inOrder(b.entry, a.entry))
    .slice(0, most)
    .map((echo) => ({ ...echo, shared: echo.shared.slice(0, MOST_SHARED).map(label) }));
}
