/** Reading English words: which ones say something, and which ones are forms of the same word. */

const list = (words: string) => words.trim().split(/\s+/);

/** Words that only hold a sentence together. */
const SMALL = list(`
  a an the and or but nor so yet if then than as because since while when whenever where wherever why how what whatever which whichever
  who whom whose that this these those there here of in on at by for from to into onto up down out off over under again about above
  across after against along among around before behind below beneath beside besides between beyond during except inside near outside
  past per through throughout toward towards until till upon via with within without i im ive id ill me my mine myself you your yours
  yourself yourselves he him his himself she her hers herself it its itself we us our ours ourselves they them their theirs themselves
  one ones oneself someone somebody something anyone anybody anything everyone everybody everything nobody none nothing both either
  neither each every few many much more most other others another some such any all no not never only own same too very can could may
  might must shall should will would ought be am is are was were been being isn aren wasn weren do does did done doing have has had
  having also just even still already always often sometimes usually maybe perhaps quite rather almost ever however though although
  unless whether instead else once twice yes yeah yep nope okay ok oh ah hey hi hello well anyway somehow somewhere anywhere everywhere
  nowhere dont didnt doesnt cant couldnt wont wouldnt shouldnt isnt wasnt arent werent havent hasnt hadnt aint cannot gonna gotta wanna
  kinda sorta lets thats theres whats youre theyre o'clock etc vs lol omg idk btw tbh ugh hmm haha now
`);

/** Words of any journal. They can be part of a phrase, but on their own they are not a theme. */
const EMPTY = list(`
  feel feeling day today tonight tomorrow yesterday week weekend month year hour minute second moment time morning afternoon evening
  night noon midnight daily weekly date later early earlier late lately recently soon ago finally eventually suddenly
  monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november
  december mon tue tues wed thu thurs fri sat sun jan feb mar apr jun jul aug sep sept oct nov dec
  thing stuff lot lots bit kind sort type way part piece side end start begin beginning middle rest half whole place spot point case
  fact reason example idea matter problem issue situation question answer word sentence page list head hand mind body face eye foot
  life world home house person people man woman guy girl boy kid name number line level line form
  get go come make take give put keep let say tell ask talk speak think know want need like love hate hope wish try use look see watch
  hear seem appear become turn stay leave bring show find lose happen mean remember forget notice realize realise decide agree guess
  suppose believe understand wonder expect care help set sit stand move follow stop finish continue change add open close hold carry
  pick choose pass reach fall grow spend send receive wait plan wake wear buy pay check fill fit last include consider mention write
  read live meet call join enjoy manage deal handle figure slow slowly fast quick quickly full empty real really actually basically
  literally honestly totally completely absolutely definitely probably possibly certainly clearly obviously simply especially mostly
  mainly nearly barely hardly exactly truly pretty super extra enough little less least good better best great nice fine bad worse
  worst big bigger biggest small smaller large huge tiny long longer short high low old older new newer young next previous first third
  final main right left wrong true false sure able ready easy hard harder difficult different similar certain clear free strange weird
  normal usual special important interesting amazing awesome cool lovely perfect terrible horrible awful single several couple bunch
  two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand million zero dozen
  together alone apart away back forward ahead straight aside far close deep top bottom front mile inch pound dollar percent
  everyday sometime meantime anymore nowadays overall otherwise therefore thus indeed journal entry diary
  note fun funny happy sad glad mad proud ok whatever minute color colour shape size reality sense chance choice step
  worth cause effect result chat speak sound smell taste touch break broke notice piece bother barely badly properly near
  room rooms space area floor door wall corner ground air cold warm hot dark
  dear thank thanks please sorry welcome busy done due able plus minus bring forth except rather somewhat exist
`);

/**
 * Never a theme, a shared word or a quote. Anything near danger, being hurt or drugs, and crude words.
 * It is on the safe side: "cut" and "shot" have harmless meanings too.
 */
const HARM = list(`
  die dead death dying deadly kill killer killing murder suicide suicidal harm self-harm hurt pain painful cut cutting slit slash stab burn
  bleed blood bloody blade razor knife gun bullet rifle shoot shot weapon noose rope hang hung strangle choke suffocate drown drowning
  overdose od pill tablet painkiller poison bleach antifreeze jump ledge funeral grave cemetery corpse coffin scar bruise wound wrist
  abuse abusive abuser rape rapist molest assault violent violence attack beaten beating beat hit punch slap threaten threat victim trauma
  starve starvation purge binge vomit anorexia anorexic bulimia bulimic relapse cocaine heroin meth fentanyl opioid oxy xanax
  hopeless worthless useless helpless unalive kms kys ctb disappear vanish burden
`);
const CRUDE = list(`
  ass arse asshole arsehole damn dammit goddamn crap crappy dick cock pussy cunt bastard slut whore hoe piss pissed prick tit tits boob boobs
  porn porno sex sexy horny wank wanker twat bollocks bugger douche douchebag jackass jerkoff cum nude dildo bs wtf stfu af fck fuk sht btch
  tranny dyke spic chink kike gook coon paki
`);
const CRUDE_START = /^(?:mother-?fuck|fuck|bull-?shit|shit|bitch|nigg|fagg|retard|jizz|blowjob|handjob)/;
const HARM_START = /^(?:suicid|overdos|self-?harm|murder|abus|rapis|strangl|suffocat|starv|molest)/;

/** Forms that no rule finds. The first word is the one they belong to. */
const FORMS = `
  run ran|sleep slept asleep sleepy sleepless|eat ate eaten|drink drank drunk|swim swam swum|sing sang sung|ring rang rung|write wrote written
  drive drove driven|ride rode ridden|fly flew flown|draw drew drawn|teach taught|learn learnt|dream dreamt|build built|fight fought
  win won winning|lead led|speak spoke spoken|break broke broken|steal stole stolen|throw threw thrown|catch caught|sell sold|hide hid hidden
  buy bought|bring brought|think thought|feel felt|find found|get got gotten getting|go went gone goes going|come came coming
  make made making|take took taken|give gave given|keep kept|say said|tell told|know knew known|see saw seen|hear heard|become became
  leave left|show shown|lose lost|mean meant|forget forgot forgotten|begin began begun|understand understood|choose chose chosen
  sit sat|stand stood|hold held|fall fell fallen|grow grew grown|spend spent|send sent|meet met|pay paid|wake woke woken awake awoke|wear wore worn
  put putting|let letting|set setting|cut cutting|hit hitting|shut shutting|shoot shot|hang hung|bleed bled|stick stuck|sweep swept|weep wept
  read reading|feed fed|shake shook shaken|freeze froze frozen|bite bit bitten|dig dug|spin spun|swing swung|tear tore torn|lie lying lied
  die died dies dying|tie tied tying|bake baked|cook cooking|plan planned|add added adding|agree agreed|free freed|see seeing|be being
  argue argument|laugh laughter|breathe breath breathing breathed|exhaust exhaustion|anxious anxiety anxiously|stress stressful stressed stressing
  celebrate celebration|create creating created creative|graduate graduation|meditate meditation|procrastinate procrastination
  child children|person people|man men|woman women|foot feet|tooth teeth|mouse mice|wife wives|life lives|knife knives|shelf shelves|half halves
  quiz quizzes quizzing|ski skis|babysit babysat|bus buses|bonus bonuses|campus campuses|virus viruses|focus focuses focused focusing focussed|gas gases
  cancel cancelled canceled cancelling|travel travelled travelling|control controlled controlling|label labelled|shoe shoes|toe toes|canoe canoes
  practice practise practised practising practicing practiced|exercise exercising exercised|promise promising promised|visit visiting visited
`;
const IRREGULAR = new Map(
  FORMS.split(/[|\n]/).flatMap((line) => {
    const [base, ...forms] = list(line);
    return base ? [base, ...forms].map((form): [string, string] => [form, base]) : [];
  }),
);
/** They look like a form of another word, but are not, or mean something else: a training is not a train. */
const WHOLE = new Set(list(`
  morning evening ceiling wedding sibling darling pudding clothing outing training meeting stocking earring viking inning offspring painting
  hundred sacred naked wicked kindred beloved news physics mathematics maths gymnastics politics economics statistics athletics christmas
  texas atlas canvas chaos lens gas bias always perhaps pajamas pyjamas glasses clothes series species mars paris james thomas lucas nicholas
  charles chris dennis tennis thanks jeans pants shorts alias aching interesting
`));

const VOWEL = /[aeiouy]/;
/** What is left of "baking" needs its e back. What is left of "cooking" does not. */
const LOST_E =
  /(?:^[^aeiou]*[aeiou][^aeiouwxy]|^[aeiou]s|[^eo]at|[bcdfgkpstz]l|[vcuz]|[^su]s|[rd]g|(?:chang|rang|lleng|loung|plung)|(?:par|quir|mir|nor|plor|ntur|asur|gur)|(?:magin|xamin|mbin|ermin)|(?:plet|elet|mot)|(?:vit|cit|nit)|[^aeo]ul)$/;

function withoutEnding(stem: string): string {
  if (/([^aeioulsfz])\1$/.test(stem)) return stem.slice(0, -1);
  return LOST_E.test(stem) ? `${stem}e` : stem;
}

/** The word that this one is a form of. It joins forms and does not need to be right about every word. */
export function baseOf(word: string): string {
  const known = IRREGULAR.get(word);
  if (known) return known;
  if (WHOLE.has(word)) return word;
  if (word.length < 4) return word;
  if (word.endsWith('s')) {
    if (/(?:ss|us|is)$/.test(word)) return word;
    if (/^(?:\w+)?aches$/.test(word) && !/(?:be|co|pe|re|te|po|blo)aches$/.test(word)) return word.slice(0, -1);
    if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
    const one = /(?:ss|sh|ch|x|zz|o)es$/.test(word) ? word.slice(0, -2) : word.slice(0, -1);
    return baseOf(one);
  }
  // "Movies" loses its ending above, so "movie" has to follow.
  if (word.length > 4 && word.endsWith('ie')) return `${word.slice(0, -2)}y`;
  if (word.endsWith('ied')) return word.length > 4 ? `${word.slice(0, -3)}y` : word.slice(0, -1);
  if (word.endsWith('ing') && word.length > 5 && VOWEL.test(word.slice(0, -3))) return withoutEnding(word.slice(0, -3));
  if (word.endsWith('ed') && !word.endsWith('eed') && word.length > 4 && VOWEL.test(word.slice(0, -2))) return withoutEnding(word.slice(0, -2));
  return word;
}

/** Past forms that no rule finds, of words that can be a theme. */
const PAST = new Set(list(`
  ran slept ate eaten drank drunk swam swum sang sung rang rung drove driven rode ridden flew flown drew drawn taught learnt dreamt built
  fought won led stole stolen caught sold hid hidden wept swept fed shook shaken froze frozen bit bitten dug spun swung tore torn babysat
`));

/** "Running" for "ran", "planning" for "planned". Null for a word that is not in the form of a verb. */
export function ingOf(form: string): string | null {
  const word = form.toLowerCase();
  const base = baseOf(word);
  if (WHOLE.has(word)) return null;
  if (PAST.has(word)) return withIng(base);
  if (word === base || word.length < 5) return null;
  if (word.endsWith('ing')) return word;
  if (word.endsWith('ied')) return `${word.slice(0, -3)}ying`;
  if (word.endsWith('eed') || !word.endsWith('ed')) return null;
  return `${word.slice(0, -2)}ing`;
}

function withIng(base: string): string {
  if (/[^aeiou]e$/.test(base)) return `${base.slice(0, -1)}ing`;
  return /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(base) ? `${base}${base.at(-1)}ing` : `${base}ing`;
}

/** `strong` can be a theme. `weak` only in a phrase. `small` and `barred` never. */
export type Weight = 'strong' | 'weak' | 'small' | 'barred';

const small = new Set(SMALL);
const both = (words: string[]) => new Set(words.flatMap((word) => [word, baseOf(word)]));
const weak = both(EMPTY);
const barred = both([...HARM, ...CRUDE]);

function weigh(word: string, base: string): Weight {
  if (small.has(word)) return 'small';
  if (barred.has(word) || barred.has(base) || CRUDE_START.test(word) || HARM_START.test(word)) return 'barred';
  // "Self-harming" and "half-dead" are as bad as their parts.
  if (word.includes('-') && word.split('-').some((part) => barred.has(part) || barred.has(baseOf(part)))) return 'barred';
  if (word.length < 3 || /\d/.test(word) || weak.has(word) || weak.has(base)) return 'weak';
  return 'strong';
}

export interface Word {
  /** Shared by all forms of the word. */
  base: string;
  /** As written, without "'s". */
  form: string;
  weight: Weight;
  /** Where it starts in the text. */
  at: number;
  /** The first of a sentence, where a capital letter says nothing. */
  first: boolean;
  /** Only a space stands between this word and the one before. */
  joined: boolean;
  /** After "didn't", "no" or "skipped", in the same part of the sentence. */
  negated: boolean;
}

type Meaning = Pick<Word, 'base' | 'form' | 'weight'> & { not: boolean };
const NOT = new Set(list('not no never without cannot dont didnt doesnt cant couldnt wont wouldnt shouldnt isnt wasnt havent hasnt hadnt skip skipped skipping'));
/** How many words a "not" reaches. */
const REACH = 4;

/** The same words come back all the time, so each is looked up once. */
const meanings = new Map<string, Meaning>();
function meaningOf(written: string): Meaning {
  const known = meanings.get(written);
  if (known) return known;
  const not = /n't$/i.test(written);
  const form = written.replace(/'(?:s|ll|ve|re|d|m)$/i, '');
  const word = form.toLowerCase();
  const base = baseOf(word);
  const meaning: Meaning = { form, base, weight: not ? 'small' : weigh(word, base), not: not || NOT.has(word) };
  if (meanings.size > 50_000) meanings.clear();
  meanings.set(written, meaning);
  return meaning;
}

/** "The meeting ran long" and "ran out of milk" are not about running. */
const NOT_RUNNING = new Set(list('out into late long over low errands behind'));

const plainQuotes = (text: string): string => text.replace(/[‘’ʼ`´]/g, "'");

export function wordsOf(text: string): Word[] {
  const plain = plainQuotes(text);
  const words: Word[] = [];
  const pattern = /[\p{L}\p{M}\p{N}]+(?:['-][\p{L}\p{M}\p{N}]+)*/gu;
  let end = 0;
  let reach = 0;
  for (let match = pattern.exec(plain); match; match = pattern.exec(plain)) {
    const joined = words.length > 0 && match.index === end + 1 && plain[end] === ' ';
    let first = words.length === 0;
    if (!joined) {
      const gap = plain.slice(end, match.index);
      first ||= /[.!?…:\n"“”]/.test(gap);
      if (/[^\s"'“”]/.test(gap) || first) reach = 0;
    }
    end = match.index + match[0].length;
    const { base, form, weight, not } = meaningOf(match[0]);
    const before = words.at(-1);
    if (joined && before?.base === 'run' && NOT_RUNNING.has(base)) before.weight = 'weak';
    words.push({ base, form, weight, at: match.index, first, joined, negated: reach > 0 });
    reach = not ? REACH : Math.max(0, reach - 1);
  }
  return words;
}

/** They change what the next word is about: a best friend, a new job. Other weak words, as in "saw Maya", do not. */
const TELLING = new Set(list('best new old big small little long good bad first final last high hard half'));

/** Two words that say something together, although each alone may not. */
export function isPhrase(a: Word, b: Word): boolean {
  if (!b.joined || a.base === b.base) return false;
  if (b.weight === 'strong') return a.weight === 'strong' || TELLING.has(a.base);
  return a.base === 'next' && /^(?:week|month|year|weekend)$/.test(b.base);
}
