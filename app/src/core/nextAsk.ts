/**
 * Today asks for one thing at a time. This decides which one, from what is still open, what was set aside, and the time.
 * Nothing here knows about the screen: see Asks.tsx.
 */

/** From when on the day is looked back on. */
export const EVENING = 17;

export type Kind = 'happened' | 'week' | 'question' | 'rate' | 'idea';
export interface Ask {
  kind: Kind;
  /** The same while it is the same thing to ask, also when its words change. */
  key: string;
}
/** Something for the quiet line below: what was set aside, or what can be done but is not asked for. */
export type Beside = Exclude<Kind, 'idea'> | 'ratings';

export interface Moment {
  today: string;
  hour: number;
  /** What names today's question, 'looking' while it is looked for, or null when there is nothing to answer. */
  question: string | null;
  /** Planned things that are over, oldest first. */
  waiting: { eventId: string; date: string }[];
  rated: boolean;
  /** The Monday of a week that can be told. */
  week: string | null;
  /** Something from Life fits some free time. */
  idea: boolean;
  /** What was set aside, see `marksOf`. */
  aside: string[];
}

/** What was set aside, and on which day. */
export interface Aside {
  date: string;
  marks: string[];
}

const happened = ({ eventId, date }: { eventId: string; date: string }) => `happened ${eventId} ${date}`;

/** What is kept when this is set aside. All that waits goes together, but something that ends later is asked about again. */
export function marksOf(kind: Kind, { question, waiting, week }: Pick<Moment, 'question' | 'waiting' | 'week'>): string[] {
  if (kind === 'happened') return waiting.map(happened);
  if (kind === 'question') return [`question ${question}`];
  if (kind === 'week') return [`week ${week}`];
  return [kind];
}

/** The next day starts anew. Only a week that was seen on Sunday is not offered again on Monday. */
export const marksOn = (saved: Aside | null, today: string): string[] =>
  !saved ? [] : saved.date === today ? saved.marks : saved.marks.filter((one) => one.startsWith('week '));

const isAside = (kind: Kind, moment: Moment) => marksOf(kind, moment).every((one) => moment.aside.includes(one));
const isMonday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() === 1;

/** Everything there is to ask now, the first one first. */
export function asksOf(moment: Moment): Ask[] {
  const { today, hour, question, waiting, rated, week, idea, aside } = moment;
  const evening = hour >= EVENING;
  const over = waiting.filter((one) => !aside.includes(happened(one)));
  const about = (ones: typeof over): Ask[] => ones.map((one) => ({ kind: 'happened', key: happened(one) }));
  const only = (kind: Kind, open: boolean): Ask[] => (open && !isAside(kind, moment) ? [{ kind, key: kind }] : []);
  const story = only('week', week !== null);
  const early = isMonday(today) && !evening;
  return [
    // What just ended is still fresh.
    ...about(over.filter(({ date }) => date === today)),
    ...only('rate', evening && !rated),
    ...(early ? story : []),
    ...only('question', question !== null),
    ...about(over.filter(({ date }) => date !== today)),
    ...(early ? [] : story),
    ...only('idea', idea),
  ];
}

/**
 * The one that is asked. `seen` is what was asked since the user came to look, in that order. What stands there stays
 * while it is open, and what is open again, as after Undo, comes back.
 */
export function pickAsk(asks: Ask[], seen: string[]): Ask | null {
  for (const key of seen) {
    const one = asks.find((ask) => ask.key === key);
    if (one) return one;
  }
  return asks[0] ?? null;
}

/** What the quiet line names. Not what comes by itself in its turn. */
export function besideOf(moment: Moment): Beside[] {
  const { hour, question, waiting, rated, week } = moment;
  const all: Beside[] = [];
  if (waiting.some((one) => moment.aside.includes(happened(one)))) all.push('happened');
  if (question !== null && isAside('question', moment)) all.push('question');
  if (week !== null && isAside('week', moment)) all.push('week');
  if (rated) all.push('ratings');
  // By day it is too early to be asked, but nobody has to wait.
  else if (hour < EVENING || isAside('rate', moment)) all.push('rate');
  return all;
}
