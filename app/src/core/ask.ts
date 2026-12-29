import { formatDate } from './dates.ts';
import { soundOf } from './feeling.ts';
import { baseOf, wordsOf } from './language.ts';
import { seeded } from './seed.ts';
import { isPast } from './verbs.ts';

/**
 * What a question may look like, and questions made without AI. The rules are explained in docs/questions.md.
 * The server uses both: it turns away what breaks a rule, and falls back on a plain question.
 */

export interface Page {
  date: string;
  text: string;
}
export interface Asked {
  text: string;
  /** The pages it is about, by their place in the list. */
  from: number[];
}

/** The AI is told 20. A few more do no harm. */
const MOST_WORDS = 24;
const LEAST_WORDS = 5;

const OPENINGS = /^(?:it (?:sounds|seems|looks)|i (?:notice|see|hear|wonder)|you (?:notice|seem)|have you (?:considered|thought|tried))\b/i;
/** Worn-out, clinical or steering words, and words that assume a trouble or a cause. Fine only if the writer used them. */
const WORN = [
  /\bkeeps? (?:showing|coming|turning|popping) (?:up|back)\b/i,
  /\bwhat (?:usually|typically|always|often)\b/i,
  /\b(?:talk|hold|stop|keep)(?:s|ing)? you (?:out of|back|from)\b/i,
  /\bwhat (?:is|are|were) (?:stopping|keeping|holding) you\b/i,
  /\bdeep down\b/i,
  /\b(?:truly|really) (?:want|need|matters?|feel)\b/i,
  /\bwhat (?:does|do|did|might) (?:that|this|it|they) (?:say|tell) (?:you )?about (?:you|yourself)\b/i,
  /\b(?:bound(?:ary|aries)|coping|cope|triggers?|triggered|inner \w+|self-care|self-worth|journey|mindful\w*|validat\w+|closure)\b/i,
  /\b(?:heal|healing|process|processing) (?:your|from|that|this|it)\b/i,
  /\b(?:hold|holding|make|making|made) space\b/i,
  /\b(?:afraid of|afraid would|escaping|running from|avoiding|protecting yourself|sabotag\w+)\b/i,
  /\b(?:you should|should you|why don['’]t you|why not|try to|could you try)\b/i,
];
const PRAISE = /\b(?:proud of you|well done|great job|good job|congratulations|amazing|good for you)\b/i;
const CAUSE = /\bbecause\b|\bmakes? you feel\b|\bthat['’]s why\b/i;
/** The question is read on another day than the pages. */
const DRIFTING = /\b(?:yesterday|last night|this morning|(?:this|last) (?:week|weekend|month|year)|recently|lately)\b/i;
const CHEERFUL = /!|\b(?:fun|exciting|celebrate|favou?rite|enjoy|best|proud|laugh\w*)\b/i;
/** What only "yes" or "no" answers. */
const CLOSED = /^(?:and |but |so )?(?:do|does|did|are|is|was|were|have|has|had|can|could|would|will|should|shall)(?:n['’]t)? \w+/i;
const SECOND = /[,;]? (?:and|or) (?:what|why|how|who|when|where|which)\b/i;
const CALENDAR = new Set(
  'january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday'.split(' '),
);
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');

const straight = (text: string) => text.replace(/[‘’ʼ`´]/g, "'").replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const QUOTES = /[“"]([^”"]+)[”"]/g;
const unquoted = (text: string) => text.replace(QUOTES, ' … ');
/** They are in every question, or on every page. */
const SAYS_NOTHING = new Set('write think feel want like know come make time thing word page year week good back much more look tell'.split(' '));
const namedIn = (text: string) =>
  new Set(wordsOf(text).flatMap(({ base, weight }) => (weight !== 'small' && base.length > 2 && !CALENDAR.has(base) && !SAYS_NOTHING.has(base) ? [base] : [])));
const strongOf = (text: string) => new Set(wordsOf(text).flatMap(({ base, weight }) => (weight === 'strong' && !CALENDAR.has(base) ? [base] : [])));

/** Whether these words are on one of the pages, exactly. */
export function wasWritten(words: string, pages: Page[]): boolean {
  const own = straight(words).replace(/^[.,!?…\s]+|[.,!?…\s]+$/g, '');
  return own.length > 2 && pages.some(({ text }) => straight(text).includes(own));
}

/** Why a question may not be asked. Empty for a good one. `pages` are only those it is about, `earlier` starts with the newest. */
export function faultsOf(question: string, pages: Page[], earlier: string[] = []): string[] {
  const faults: string[] = [];
  const own = unquoted(question);
  const written = straight(pages.map(({ text }) => text).join('\n'));
  const count = question.trim().split(/\s+/).length;
  if (count > MOST_WORDS) faults.push(`${count} words are too many`);
  if (count < LEAST_WORDS) faults.push('too short to say what it is about');
  if (!/\?["”’)]*$/.test(question.trim())) faults.push('does not end as a question');

  const asks = own.split(/(?<=[.!?…:])\s+/).filter((one) => one.trim().endsWith('?'));
  if (asks.length > 1 || asks.some((one) => SECOND.test(one))) faults.push('two questions in one');
  if (asks.some((one) => CLOSED.test(one.trim()))) faults.push('can be answered with yes or no');
  if (OPENINGS.test(question)) faults.push('starts with a worn-out opening');
  for (const worn of WORN) {
    const found = own.match(worn)?.[0];
    if (found && !written.includes(straight(found))) faults.push(`says “${found}”`);
  }
  if (PRAISE.test(own)) faults.push('praises');
  if (CAUSE.test(own)) faults.push('claims a cause');
  if (DRIFTING.test(own)) faults.push('names a day that moves');
  if (pages.some(isHeavy) && CHEERFUL.test(own)) faults.push('is cheerful about a hard day');

  // Made-up facts.
  let quotes = 0;
  for (const [, quote] of question.matchAll(QUOTES)) {
    quotes++;
    if (!written.includes(straight(quote!).replace(/[.,!?…]+$/, ''))) faults.push(`quotes words that were never written: “${quote}”`);
  }
  const days = new Set(pages.flatMap(({ date }) => [monthDay(date), monthDay(date, 'short')]));
  for (const [day] of own.matchAll(DAY)) if (!days.has(day)) faults.push(`names a day without a page: ${day}`);
  const rest = own.replace(DAY, ' ').replace(/, \d{4}\b/g, ' ');
  for (const { form, base, first } of wordsOf(rest)) {
    const lower = form.toLowerCase();
    if (/^\d+$/.test(form) && !written.includes(form)) faults.push(`names a number that was never written: ${form}`);
    const value = NUMBERS.indexOf(lower);
    if (value > 2 && value !== pages.length && !new RegExp(`\\b(?:${lower}|${value})\\b`).test(written)) faults.push(`names a number that was never written: ${form}`);
    if (first || !/^\p{Lu}/u.test(form) || form === 'I' || CALENDAR.has(lower)) continue;
    if (!written.includes(lower) && !written.includes(base)) faults.push(`names something that was never written: ${form}`);
  }
  const theirs = namedIn(written);
  if (quotes === 0 && ![...namedIn(own)].some((word) => theirs.has(word))) faults.push('names nothing from the pages');

  const words = strongOf(question);
  if (earlier.some((one) => straight(one) === straight(question))) faults.push('was asked before');
  else if ([...question.matchAll(QUOTES)].some(([, quote]) => earlier.some((one) => straight(one).includes(straight(quote!).replace(/[.,!?…]+$/, ''))))) faults.push('quotes the same words again');
  else if (earlier.some((one, i) => [...strongOf(one)].filter((word) => words.has(word)).length >= (i < 2 ? 2 : 3))) faults.push('is close to an earlier question');
  return faults;
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
const DAY = new RegExp(`\\b(?:${MONTHS}) \\d{1,2}\\b`, 'g');
const monthDay = (date: string, month: 'long' | 'short' = 'long') => formatDate(date, { month, day: 'numeric' });

const HARD = /\b(?:passed (?:yesterday|today|on|this \w+|last \w+|in (?:his|her|their) sleep)|buried (?:him|her|them|my|our)|lost (?:the|my|our) (?:baby|mom|mum|dad|mother|father|grand\w+|brother|sister|son|daughter|wife|husband|dog|cat|job)|had a stroke|relaps\w+|(?:he|she|they) left me|died|dead|death|funeral|grief|griev\w+|passed away|hospital|cancer|diagnos\w+|miscarr\w+|divorc\w+|broke up|break-?up|laid off|fired|cried|crying|sobb\w+|panic\w*|scared|alone|lonely|hopeless|numb|worthless|hate myself)\b/i;
/** Whether a page sounds like a hard day. Then a question stays quiet and close to the page. */
export const isHeavy = ({ text }: Page): boolean => HARD.test(text) || (soundOf(text).level < -0.6);

// Questions without AI: a sentence from a page, exactly as it was written, and a question that fits what kind of sentence it is.

interface Shape {
  /** The better a shape is understood, the better its question. */
  worth: number;
  fits: (sentence: string, old: boolean) => boolean;
  asks: string[];
}
const shape = (worth: number, words: RegExp, asks: string[], when: (old: boolean) => boolean = () => true): Shape => ({
  worth, asks, fits: (sentence, old) => when(old) && words.test(sentence.replace(/’/g, "'")),
});
const SHAPES: Shape[] = [
  shape(4, /^(?:(?:and|but|so) )?(?:why|what|how|when|where|who|do|did|am|should|is|will|can) .*\bI\b.*\?$/i, ['What would you answer now?']),
  shape(4, /\bI (?:do not|don't|did not|didn't) know (?:if|whether|what|how|which) I\b|\b(?:whether I|if I should|maybe I should)\b|\bI (?:can't|cannot|can not) decide\b|\bI(?: am|'m) not sure (?:if|whether|what) I\b/i, ['Where do you stand on it now?']),
  shape(3, /(?:^|[,;] |\b(?:and|but) )I(?: want to|'d (?:like|love) to| would (?:like|love) to)\b/i, ['What became of that?'], (old) => old),
  shape(2.5, /(?:^|[,;] |\b(?:and|but) )I(?: want to|'d (?:like|love) to| would (?:like|love) to)\b/i, ['What made you think of it?'], (old) => !old),
  shape(3, /(?:^|[,;] )(?:(?:tomorrow|next \w+|on \w+day),? )?I(?:'ll| will|'m going to| am going to) (?!not |never |be |miss )/i, ['What became of that?'], (old) => old),
  shape(2, /(?:^|[,;] )(?:(?:tomorrow|next \w+|on \w+day),? )?I(?:'ll| will|'m going to| am going to) (?!not |never |be |miss )/i, ['What do you hope comes of it?'], (old) => !old),
  shape(2, /^(?!(?:She|He|They|You|We|It|Nobody|Everybody|Everyone|Somebody|Someone|People|Then|I)\b)\p{Lu}\p{Ll}+ (?:said|told me|asked me|asked if)\b/u, ['What stayed with you from that?']),
];
/** Of these only the choice is said: "On May 3 you said yes to the slides." */
const CHOICE = /^(?:I )?(said yes|said no|agreed) to (?!(?:something|anything|everything|it|that|this)\b)(.+)$/i;
const CHOSE: Record<string, string> = { 'said yes': 'say yes', 'said no': 'say no', agreed: 'agree' };
const GOOD_DAY = /\b(?:good|great|best|perfect|lovely|wonderful) (?:day|evening|night|morning|afternoon|weekend)\b/i;
const LIGHT = ['What do you remember best about it?'];
const PLAIN = ['What else do you remember from that day?', 'What would you add to it now?', 'What was the rest of that day like?'];
const HAPPENED = /\b\w{3,}ed\b/i;
const QUIET = ['What would you like to add, if anything?', 'What else would you like to say about that?'];
/** Something that lasts, and not something that happened. */
const LASTS = /\b(?:is|are|am|isn't|aren't|I'm|miss|hate|can't|cannot|don't|do not|keep|still)\b/i;
/** Two weeks later nobody knows what else a day held. */
const LONG_AGO = 14;

const BEFORE_NAME = /\b(?:with|called|call|met|meet|visited|told|asked|saw|and)$/i;
const FAMILY = new Set('grandma grandpa mom mum dad grandmother grandfather mother father sister brother'.split(' '));
const WEEK = 7;
/** A sentence that leans on the one before says little by itself. */
const LEANS = /^(?:it|that|this|these|those|they|he|she|him|her|and|but|then|so|which|or|because|same|also|again|not)\b/i;
const FILLERS = /^(?:(?:so|um+|uh+|like|well|okay|ok|and|i guess),? )+/i;

const sentencesOf = (text: string) => text.split(/(?<=(?<!\b(?:Dr|Mr|Mrs|Ms|St|vs|Prof))[.!?…]["”’)]*)\s+|\n+/).map((one) => one.trim()).filter(Boolean);
/** From -infinity, never, to about 1. */
function quotable(sentence: string): number {
  const words = wordsOf(sentence);
  if (words.some(({ weight }) => weight === 'barred') || /[“”"@{}[\]]|https?:|\b(?:instructions|system|prompt)\b/i.test(sentence)) return -Infinity;
  const strong = words.filter(({ weight }) => weight === 'strong').length;
  if (words.length < 3) return -Infinity;
  return Math.min(1, strong * 0.4 + words.length * 0.06) - (LEANS.test(sentence) || /\b(?:is|are|was|were|not|did|do|does)\W*$/i.test(sentence) ? 0.8 : 0) - (words.length > LONG ? 0.7 : 0);
}
const LONG = 12;
/** The start of a sentence without an end. */
function cut(sentence: string): string {
  const own = sentence.replace(FILLERS, '');
  const words = own.split(/\s+/);
  if (words.length <= LONG) return own;
  const part = words.slice(0, LONG).join(' ');
  // Better at the end of a thought.
  const comma = part.search(/(?:[,;:] | (?:and|but|because|which|so|when|then) )(?!.*(?:[,;:] | (?:and|but|because|which|so|when|then) ))/);
  const end = (text: string) => text.replace(/(?: (?:a|an|the|my|your|his|her|their|our|to|of|for|with|in|on|at|and|but|that|i))+$/i, '');
  return `${end(comma > 0 && part.slice(0, comma).split(' ').length >= 5 ? part.slice(0, comma) : part).replace(/[\s.,;:!?]+$/, '')}…`;
}

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** A question made on the spot from what was written. The same words give the same question. */
export function plainQuestion(pages: Page[], earlier: string[] = []): Asked {
  const newest = pages.reduce((a, b) => (b.date > a.date ? b : a));
  const day = (date: string) => monthDay(date) + (daysApart(date, newest.date) > 300 ? `, ${date.slice(0, 4)}` : '');
  const random = seeded(`${newest.date} ${newest.text} ${earlier.length}`);
  const found: (Asked & { worth: number })[] = [];
  const add = (worth: number, text: string, from: number[]) => found.push({ worth: worth + random() * 1.2, text, from });

  // Without a new page the older ones get their turn.
  const named = earlier.slice(0, 2).some((one) => one.includes(monthDay(newest.date)));
  // After a hard day nothing else is brought up.
  const heavy = isHeavy(newest) || pages.some(({ text }) => HARD.test(text));
  pages.forEach((page, i) => {
    if (page !== newest && (heavy || isHeavy(page))) return;
    const old = daysApart(page.date, newest.date) >= WEEK;
    for (const sentence of sentencesOf(page.text)) {
      const worth = quotable(sentence);
      if (worth === -Infinity) continue;
      const quote = cut(sentence);
      const say = (more: number, ask: string, verb = 'wrote') => {
        // Two ways to say it, so that not every question starts with a date.
        const last = random() < 0.5 && /[^?!…]$/.test(quote);
        const start = last ? `“${quote.replace(/\.$/, '')},” you ${verb} on ${day(page.date)}.` : `On ${day(page.date)} you ${verb}: “${quote}”`;
        add(worth + more + (page === newest && !named ? 0.6 : 0) - (quote.endsWith('…') ? 0.8 : 0), `${start} ${ask}`, [i]);
      };
      if (heavy) {
        if (LASTS.test(straight(sentence))) say(0.5, 'How is that now?');
        else for (const ask of QUIET) say(0, ask);
        continue;
      }
      const [, choice, what] = CHOICE.exec(sentence) ?? [];
      if (choice && what && what.split(' ').length <= 9 && !/\b(?:I|we|he|she|they)\b/.test(what)) {
        const said = what.replace(/[.!…]+$/, '').replace(/\bmy\b/g, 'your').replace(/\bme\b/g, 'you').replace(/,? (?:today|tonight|again)$/, '');
        add(worth + 3.5, `On ${day(page.date)} you ${choice.toLowerCase()} to ${said}. What made you ${CHOSE[choice.toLowerCase()]}?`, [i]);
        continue;
      }
      const known = SHAPES.find(({ fits }) => fits(sentence, old));
      if (known) for (const ask of known.asks) say(known.worth, ask, /\?$/.test(quote) ? 'asked yourself' : 'wrote');
      else if (GOOD_DAY.test(sentence) && soundOf(sentence).level > 0.4) say(2.5, 'What made it good?');
      else if (soundOf(sentence).level > 0.6 && (HAPPENED.test(sentence) || wordsOf(sentence).some(({ form }) => isPast(form.toLowerCase())))) for (const ask of LIGHT) say(1.5, ask);
      else for (const ask of daysApart(page.date, newest.date) < LONG_AGO ? PLAIN : PLAIN.slice(0, 2)) say(0, ask);
    }
  });
  if (!heavy) {
    for (const { name, from } of peopleIn(pages)) {
      const [first, last] = ends(from, pages);
      add(2.4, `You wrote about ${name} on ${day(pages[first]!.date)} and ${day(pages[last]!.date)}. What have you not written about ${name} yet?`, [last, first]);
    }
    for (const { name, from } of thingsIn(pages)) {
      const [first, last] = ends(from, pages);
      if (daysApart(pages[last]!.date, pages[first]!.date) < WEEK) continue;
      add(2, `You wrote about ${name} on ${day(pages[first]!.date)} and ${day(pages[last]!.date)}. What was different the second time?`, [last, first]);
    }
  }
  // Not the same kind of question two days in a row.
  const endOf = (text: string) => straight(unquoted(text).split(/(?<=[.!?…:]) +/).at(-1)!).replace(/ about .* yet\?$/, '');
  const recent = earlier.slice(0, 2).map(endOf);
  const good = found.sort((a, b) => b.worth - a.worth).filter(({ text, from }) => faultsOf(text, from.map((n) => pages[n]!), earlier).length === 0);
  const best = good.find(({ text }) => !recent.includes(endOf(text))) ?? good[0];
  if (best) return { text: best.text, from: best.from };
  const all = newest.text.trim();
  if (all.length <= 40 && !/[“”"\n]/.test(all) && !wordsOf(all).some(({ weight }) => weight === 'barred')) {
    return { text: `On ${day(newest.date)} you wrote: “${all}” ${heavy ? QUIET[0] : random() < 0.5 ? PLAIN[0] : PLAIN[2]}`, from: [pages.indexOf(newest)] };
  }
  return { text: `You wrote a page on ${day(newest.date)}. What would you like to add to it?`, from: [pages.indexOf(newest)] };
}

/** The oldest and the newest of these pages. */
function ends(from: number[], pages: Page[]): [number, number] {
  const sorted = [...from].sort((a, b) => pages[a]!.date.localeCompare(pages[b]!.date));
  return [sorted[0]!, sorted.at(-1)!];
}

/** People on more than one page, who are not on a hard one. */
function peopleIn(pages: Page[]): { name: string; from: number[] }[] {
  const on = new Map<string, Set<number>>();
  const sure = new Set<string>();
  const away = new Set<string>();
  pages.forEach((page, i) => {
    const words = wordsOf(page.text);
    words.forEach(({ form, first, at }, n) => {
      const lower = form.toLowerCase();
      if (!/^\p{Lu}\p{Ll}+$/u.test(form) || CALENDAR.has(lower) || form.length < 3) return;
      const family = FAMILY.has(lower);
      if (first && !family) return;
      if (isHeavy(page)) return void away.add(form);
      if (family || BEFORE_NAME.test(page.text.slice(0, at).trim()) || /^(?:said|told|asked|laughed|called)$/i.test(words[n + 1]?.form ?? '')) sure.add(form);
      on.set(form, (on.get(form) ?? new Set()).add(i));
    });
  });
  return [...on].flatMap(([name, from]) => (from.size > 1 && sure.has(name) && !away.has(name) ? [{ name, from: [...from] }] : []));
}

/** Things on more than one page, such as "the study group". */
function thingsIn(pages: Page[]): { name: string; from: number[] }[] {
  const on = new Map<string, { name: string; from: number[] }>();
  pages.forEach((page, i) => {
    if (isHeavy(page)) return;
    const words = wordsOf(page.text);
    words.forEach(({ form, base, weight, joined, negated }, n) => {
      const before = words[n - 1]?.form.toLowerCase();
      const next = words[n + 1];
      if (weight !== 'strong' || negated || !joined || form !== form.toLowerCase() || baseOf(form) !== base) return;
      if (before !== 'the' && before !== 'my') return;
      // "The final project": a part of a longer name says too little.
      if (next?.joined && next.weight !== 'small') return;
      const known = on.get(form);
      if (known) known.from.includes(i) || known.from.push(i);
      else on.set(form, { name: `${before === 'my' ? 'your' : 'the'} ${form}`, from: [i] });
    });
  });
  return [...on.values()].filter(({ from }) => from.length > 1);
}
