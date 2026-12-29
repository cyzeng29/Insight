import { soundOf } from './feeling.ts';
import { wordsOf } from './language.ts';
import { sentences } from './quote.ts';
import { isPast } from './verbs.ts';

/**
 * Finds the sentence or two in which a page says something about its writer that can still be true weeks later:
 * a wish, a stance or a decision. "I like the building part", and not "The midterm went fine".
 * English only. It would rather find nothing than ask about the wrong thing, so most pages have none.
 */

const { raw } = String;
const either = (words: string) => `(?:${words.trim().split(/\s*\|\s*/).join('|')})`;
/** Whole words only. */
const has = (words: string) => new RegExp(raw`(?<![\w'])${either(words)}(?![\w'])`);

/** With the same length, so that places in the text stay right. */
const plain = (text: string) => text.toLowerCase().replace(/[‘’ʼ`´]/g, "'").replace(/\s/g, ' ');

// Pages that are left alone

/** Death, illness and a love that ended. A page about it also closes what was written before it: that may not be asked about either. */
const LOSS = has(raw`
  passed away|pass away|passed on|died|dying|death|dead|funeral|memorial|burial|obituary|widow(?:ed|er)?|grief|grieving|grieve|mourning|mourn|condolences|in heaven|
  stillborn|miscarriage|miscarried|put (?:him|her|them|the dog|the cat|our dog|our cat|my dog|my cat) down|rest in peace|rip|
  cancer|tumou?r|chemo(?:therapy)?|leukemia|diagnos(?:is|ed|es)|biopsy|surgery|hospice|hospital|hospitalized|icu|intensive care|ambulance|emergency room|stroke|
  heart attack|seizures?|dementia|alzheimer's|terminal|terminally|chronic|coma|life support|life-threatening|
  broke up|break up|breaking up|broken up|breakup|break-up|broke it off|split up|(?:dumped|left|leaving) (?:me|you)|ended things|ended it|divorced?|divorcing|separated|separation|
  (?:my|your|her|his) ex|ex-?(?:boyfriend|girlfriend|husband|wife|partner)|cheated on|affair|heartbr(?:eak|oken)|
  he's gone|she's gone|they're gone|lost (?:my|our|your) (?:\w+ )?(?:mom|mum|mother|dad|father|parents?|brother|sister|grandma|grandmother|grandpa|grandfather|aunt|uncle|cousin|son|daughter|baby|friend|dog|cat|husband|wife|partner)
`);

/** Nobody wants to be asked about these by an app, whether or not they are still true. */
const TENDER = has(raw`
  sick|ill|illness|disease|symptoms?|fever|flu|covid|infection|clinic|doctors?|nurse|therapist|therapy|psychiatrist|psychologist|medications?|meds|medicine|antidepressants|
  depress(?:ed|ion|ing)|bipolar|adhd|autis(?:m|tic)|ptsd|ocd|trauma(?:tic)?|panic(?:king|ked)?|anxiety|breakdown|burn-?out|insomnia|
  pregnan(?:t|cy)|abortion|infertil(?:e|ity)|ivf|baby|
  boyfriend|girlfriend|husband|wife|fianc[eé]e?|partner|crush|marriage|marry|married|in love|love (?:him|her|you|them)|dating|sex|sexual(?:ity)?|virgin|
  (?:like|love|into) (?:girls|boys|women|men|guys|both)|gay|lesbian|bisexual|bi|queer|trans|transgender|nonbinary|pronouns|closet|come out to|coming out|came out to|
  god|jesus|christ|allah|church|mosque|synagogue|pray(?:er|ers|ing)?|faith|religion|religious|bible|quran|sin|
  weight|diet(?:ing)?|calories|thin|skinny|thinner|fat|my body|body|mirror|ugly|eating disorder|
  sober|sobriety|drunk|alcohol|alcoholic|drinking|addict(?:ed|ion)?|relapsed?|weed|vap(?:e|ing)|smok(?:e|ing)|gambl(?:e|ing)|rehab|
  debts?|rent|broke|evict(?:ed|ion)|bankrupt(?:cy)?|fired|laid off|unemployed|visa|deport(?:ed|ation)|lawyer|court|police|arrest(?:ed)?|prison|jail|
  (?:have|having|want|wanting) (?:kids|children)|never (?:talk|speak|see|forgive)|not (?:talking|speaking) to|election|vote[ds]?|president|politic(?:s|al|ian)|
  secret|ashamed|shame|humiliat(?:ed|ing)|bull(?:y|ied|ies|ying)|threat(?:ened)?|stalk(?:ed|er|ing)|war|cry|cried|crying|sob(?:bed|bing)?
`);

/** Hard words about oneself. "Still true?" would only repeat them. */
const SELF_DOWN = has(raw`
  hate|hated|failure|loser|stupid|dumb|idiot|pathetic|worthless|useless|hopeless|helpless|broken|empty|numb|disgusting|incompetent|fraud|impostor|imposter|mess|burden|
  not (?:\w+ )?enough|never (?:\w+ )?enough|good enough|smart enough|anything right|nothing right|my fault|give up on (?:me|myself|people|life)|
  nobody|no one|no-one|anyone|anybody|alone|lonely|loneliness|invisible|unlov(?:ed|able)|don't matter|doesn't matter|not matter|pointless|
  be here|go on|keep going|carry on|run away|get away|escape|quit everything|wrong with me|too much for|deserve
`);
/** The hardest of them close the whole page. */
const HARSH = has(raw`
  hate (?:myself|me|my life|my face|who i am|being me)|failure|loser|pathetic|worthless|useless|hopeless|helpless|lonely|loneliness|good enough|anything right|nothing right|my fault|ruin(?:s|ed)?|
  (?:nobody|no one|no-one) (?:likes|liked|loves|loved|cares|cared|wants|wanted|sat|talks|talked|noticed|notices|understands|came|called|calls|would|will)|
  don't matter|doesn't matter to anyone|wrong with me|left out|unwanted|unlovable
`);
/** The page as a whole sounds heavy, or the sentence itself does. From -1 to 1. */
const HEAVY_PAGE = -0.42;
const HEAVY_SENTENCE = -0.3;

export const isLoss = (text: string): boolean => LOSS.test(plain(text));
export const soundsHeavy = (text: string): boolean => soundOf(text).level < HEAVY_PAGE;
/** Words that keep a page, or a question, from ever being asked about. */
export const isTender = (text: string): boolean =>
  isLoss(text) || TENDER.test(plain(text)) || HARSH.test(plain(text)) || wordsOf(text).some(({ weight }) => weight === 'barred');

// Sentences that do not fit

/** It was about that day or that week, and is over. */
const ONE_DAY = has(raw`
  today|today's|tonight|tonight's|tomorrow|tomorrow's|yesterday|(?<!from )now|at the moment|currently|soon|later|already|this time|
  (?:this|next|last|in the|by|on|the) (?:morning|afternoon|evening|night|noon|midnight|week|weekend|weekends?|month|term|semester|quarter|summer|winter|spring|fall|autumn|holidays?|break|vacation)|
  (?:mon|tues|wednes|thurs|fri|satur|sun)day(?:'s)?|\d+(?::\d+)? ?(?:am|pm)?|o'clock|
  midterms?|finals?|exams?|quiz(?:zes)?|deadlines?|appointment|interview|shift|flight|slides|presentation|essay|assignment|homework|due|
  january|february|april|june|july|august|september|october|november|december|christmas|thanksgiving|halloween|easter|new year's
`);
/** Every day has these. */
const SMALL = has(raw`
  (?:to|just) (?:sleep|nap|eat|go|leave|shower|lie down|sit down|finish|see|watch|order|buy|scream|hide|get up|wake up|pee|puke|punch)|
  dinner|lunch|breakfast|brunch|snacks?|pasta|pizza|soup|tacos|ice cream|cake|cookies|chocolate|coffee|tea|beer|wine|naps?|bed|couch|sofa|shower|bath|blanket|
  laundry|dishes|groceries|haircut|movie|episode|show|party|email|emails|snooze|stop by|stop at|bus|taxi|uber|stay home|stay in|forget|forgive|
  be (?:done|home|left|there|asleep|over|back|gone|finished|in time|on time)
`);
/** Somebody else, or something that only the page around it explains. */
const POINTS = has(raw`he|she|him|her|his|hers|he's|she's|you|your|they|they're|this|these|those|there|here|that one|that way|that's|the same|such|both|so too`);
/** They need something before them: "make fewer things and make them well", or the sentence before. */
const BACK = has(raw`it|it's|them|their`);
const FIRST_PART = /^.*?(?:[,;:]| (?:and|but|because|so) |$)/;
const JOKE = has(raw`kidding|joking|joke|jk|lol|lmao|haha+|hah|/s|sarcasm|as if|yeah right|sure\?|whatever|apparently|supposedly|pretend|imagine|dream(?:ed|t)?|if only`);
/** A sentence that follows and takes something back. */
const TURNS = /^(?:but|though|although|however|except|or|yet|unless|until|still|then again|at least|well|maybe|not|no|nope|only|just|actually|jk|lol|ha|kidding|who am i|yeah|right|if)(?![\w'])/;

// What can still be true

const ADVERB = '(?:(?:really|just|still|do|also|only|mostly|always|deeply|truly|actually|honestly|simply|now|usually|often|definitely|genuinely|secretly|would|quite|very much|much) )*';
/** For longer than a day. */
const LASTING = either(raw`be|become|live|learn|work|build|write|study|keep|stop|start|spend|make|have|stay|feel|say|grow|help|change|teach|travel|move|give|read|run|call|remember|
  do|choose|take|put|find|get better|get back to|care|play|draw|paint|sing|cook|create|understand|listen|trust|notice|protect|slow down|try|see more|get to know|not`);
const FIRM = either(raw`stop|start|keep|quit|apply|move|learn|study|switch|become|change|drop|spend|put|protect|say no|say yes|say less|ask for|be|work|make time|make room|never|always|not`);
const CONDITION = '(?:when|whenever|if|in|with|at|outside|before|after|early|late|on|under|without|around|near|by)';
const HABIT = either(raw`always|never|tend to|usually|often|rarely|keep|say|work best|learn best|think best|do best|need|want|like|love|enjoy|prefer|do not like|don't like|do not want|don't want|do not need|don't need|am better|'m better|am happier|am good|am someone`);

const KINDS: [strength: number, pattern: string][] = [
  // Wishes
  [3, `i ${ADVERB}(?:want to|wanna|hope to|long to) ${LASTING}`],
  [3, `i(?:'d| would) ${ADVERB}(?:like to|love to|rather|prefer to|want to) ${LASTING}`],
  [3, `i(?:'d| would)? ${ADVERB}(?:want|need|like|love) (?:more|less|fewer) \\w+`],
  // Decisions
  [3, `i(?:'ve| have)? ${ADVERB}(?:finally )?(?:decided|chose|promised myself|made up my mind) (?:to|that i(?:'ll| will)|not to) ${FIRM}`],
  [3, `i(?:'ll| will|'m going to|'m not going to| am going to| am not going to| won't| will not) ${ADVERB}${either('stop|start|keep|never|always|say no|protect|learn|make time|make room|put|spend less|spend more')}`],
  [3, 'from now on,? i'],
  // What someone is like, and what matters
  [2, `i ${ADVERB}(?:do not |don't )?(?:like|love|enjoy|prefer|value|believe in|believe that|believe|care about|care more about|care less about)`],
  [2, `i ${ADVERB}(?:do not|don't) (?:want|need) (?:to ${LASTING}|a|an|more|any more)`],
  [2, `i(?:'m| am| do not know| don't know)(?: still)?(?: not sure| unsure)? (?:if|whether) i ${ADVERB}(?:really )?(?:like|want|love|enjoy|prefer|need)`],
  [2, `i ${ADVERB}(?:work|think|learn|rest|write|feel|focus|listen) (?:best|better|most|at my best|most like myself) ${CONDITION}`],
  [2, `i(?:'m| am) ${ADVERB}(?:so |a lot )?(?:better|happier|happiest|calmer|calmest|at my best|good|most myself) ${CONDITION}`],
  [2, `i(?:'m| am) ${ADVERB}(?:someone|a person|the kind of person|the type of person) who`],
  [2, `i ${ADVERB}(?:notice|noticed|realize|realized|realise|realised|think|know|learned|guess) (?:that )?i ?${HABIT}`],
  [2, `i ${either('always|never|usually|rarely|tend to')} ${either('ask|say|finish|give|need|want|take|make|let|feel|think|wait|put|trust|choose|start|stop|look for')}`],
  [2, raw`(?:what )?matters (?:the )?(?:most |more )?to me|(?:is|are) important to me`],
];
/** At the start, after a comma or after "but". "She thinks I want to quit" is somebody else's thought. */
const BEFORE = raw`(?:^|, |; |: | - | – | — |, (?:but|and|so|because) | but )(?:(?:and|but|so|honestly|really|actually|mostly|maybe|still|also|in the end|deep down|overall|looking back|to be honest|if i am honest|if i'm honest|i think|i guess|i know),? )*`;
const PATTERNS = KINDS.map(([strength, pattern]): [number, RegExp] => [
  strength,
  new RegExp(pattern.startsWith('(?:what') ? raw`(?<![\w'])(?:${pattern})(?![\w'])` : raw`${BEFORE}(?:${pattern})(?![\w'])`),
]);
/** What stands before a comma can make it somebody else's: "Theo asked, and I like ..." is fine, "Maya says, I ..." is not. */
const REPORTED = /\b(?:says?|said|told|tells|asks?|asked|thinks|thought|claims|claimed|wrote|texted),? (?:that )?i\b/;

/** How clearly a sentence says something about its writer. 0 for not at all, or if it had better be left alone. */
function strengthOf(sentence: string, second = false): number {
  const words = plain(sentence);
  if (/[?"“”*#]|https?:/.test(sentence) || words.split(' ').length < 5) return 0;
  if (ONE_DAY.test(words) || SMALL.test(words) || JOKE.test(words) || SELF_DOWN.test(words) || REPORTED.test(words)) return 0;
  if (POINTS.test(words) || (!second && BACK.test(FIRST_PART.exec(words)![0])) || soundOf(sentence).level < HEAVY_SENTENCE) return 0;
  // "I never knew" is a story.
  if (isPast(/\bi (?:always|never|usually|rarely) (\w+)/.exec(words)?.[1] ?? '')) return 0;
  return Math.max(0, ...PATTERNS.map(([strength, pattern]) => (pattern.test(words) ? strength : 0)));
}

/** What fits on the card. A longer sentence would have to be cut, and then it is not what was written. */
const LONGEST = 190;
/** A page of a few words says too little to come back to. */
const FEWEST_WORDS = 8;

export interface Stance {
  /** Word for word, a sentence or two in one piece. */
  quote: string;
  /** The higher, the clearer. */
  strength: number;
}

/** The clearest stance on a page. Null for most pages. */
export function stanceOf(text: string): Stance | null {
  if (text.trim().split(/\s+/).length < FEWEST_WORDS || isTender(text) || soundsHeavy(text)) return null;
  const all = sentences(text);
  const at = (i: number) => (all[i] ? text.slice(all[i]!.start, all[i]!.end) : '');
  let best: Stance | null = null;
  for (let i = 0; i < all.length; i++) {
    const strength = strengthOf(at(i));
    if (strength === 0) continue;
    const next = at(i + 1);
    const pair = next ? text.slice(all[i]!.start, all[i + 1]!.end) : '';
    const more = next && pair.length <= LONGEST && !/\n\s*\n/.test(pair) ? strengthOf(next, true) : 0;
    // Without the "but" that follows, it would say something else.
    if (more === 0 && TURNS.test(plain(next))) continue;
    if (more > 0 && TURNS.test(plain(at(i + 2)))) continue;
    const quote = more > 0 ? pair : at(i);
    if (quote.length > LONGEST) continue;
    const found = { quote, strength: strength + (more > 0 ? 1 : 0) };
    if (!best || found.strength > best.strength) best = found;
  }
  return best;
}
