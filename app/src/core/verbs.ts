/** Things people do, in the past. Only these can be put into a sentence, or be found in one. */

const list = (words: string) => words.trim().split(/\s+/);

const OWN_PAST = `
  run ran|swim swam|throw threw|sing sang|write wrote|drive drove|ride rode|fly flew|draw drew|teach taught|build built|win won|read read
  see saw|go went|make made|take took|give gave|eat ate|meet met|sleep slept|speak spoke|buy bought|find found|get got|catch caught|sew sewed
  do did|have had|spend spent|send sent|bring brought|grow grew|learn learned|begin began|feed fed|sell sold|leave left|hold held|tell told|knit knitted
`;
const REGULAR = list(`
  call cook bake walk hike bike cycle jog climb dance paint play practice practise visit watch clean stretch meditate journal exercise
  skate ski row surf sail study try finish start join text email phone help fix repair plant garden host taste explore attend camp fish
  pray nap work photograph record travel tidy organize wash invite thank order apply mail volunteer listen rest birdwatch skateboard
  snowboard kayak dive juggle mend pickle ferment roast grill carve crochet foster adopt donate declutter
`);
const past = (verb: string) => (verb.endsWith('e') ? `${verb}d` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ied` : verb === 'jog' || verb === 'nap' ? `${verb}${verb.at(-1)}ed` : `${verb}ed`);

/** "Threw" for "throw". Only of words in the list. */
export const PAST = new Map<string, string>([
  ...OWN_PAST.split(/[|\n]/).flatMap((pair): [string, string][] => {
    const [verb, form] = list(pair);
    return verb && form ? [[verb, form]] : [];
  }),
  ...REGULAR.map((verb): [string, string] => [verb, past(verb)]),
]);

const PASTS = new Set(PAST.values());
/** Other words that only a sentence about the past has. */
const MORE_PAST = new Set(list('was were felt woke got came stayed sat stood lay thought knew kept lost ended needed laughed cried missed loved enjoyed hated liked talked'));
/** Whether a word is in the past for certain. "Read" and "put" are not. */
export const isPast = (word: string): boolean => (PASTS.has(word) && word !== 'read') || MORE_PAST.has(word);

/** They also name things: a dance class, a study group, a visit from Mom. */
const ALSO_THINGS = new Set(list(`
  run swim walk hike bike cycle jog climb dance stretch paint play practice practise visit watch drive ride call work camp garden fish travel dive
  plant record help text email phone mail order rest host study sleep start finish exercise journal nap row surf ski skate knit craft grill
  roast volunteer photograph wash taste
`));
/** What comes after a verb, but hardly inside the name of a thing. */
const AFTER_VERB = /^(?:the|a|an|my|our|your|his|her|their|this|that|some|more|with|to|at|in|on|by|along|around|up|down|out|for|through|across|over|past|about|all|every|\d.*)$/i;

/** The verb that a title starts with, such as "throw" in "Throw a pottery bowl". None in "Study group". */
export function verbOf(title: string): string | null {
  const [first = '', next] = title.trim().split(/\s+/);
  const verb = first.toLowerCase();
  if (!PAST.has(verb)) return null;
  // "Call Grandma" and "Visit Kyoto", but not "Dance class", "Study group" or "Run Club".
  if (next && ALSO_THINGS.has(verb) && !AFTER_VERB.test(next) && !(/^\p{Lu}/u.test(next) && !GROUPS.test(next))) return null;
  return verb;
}
const GROUPS = /^(?:club|class|group|lessons?|party|night|practice|meet|session|course|rehearsal|test|exam|hall|gym)\b/i;

/** What people do for its own sake. The word alone is a plan: "Run", "Morning swim". */
const ALONE = new Set(list(`
  run swim walk hike bike cycle jog climb dance stretch meditate journal exercise knit skate ski row surf sail garden nap bake cook practice
  practise paint draw write study kayak crochet camp fish
`));
export const isAlone = (verb: string): boolean => ALONE.has(verb);
