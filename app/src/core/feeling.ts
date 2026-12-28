import { baseOf, wordsOf } from './language.ts';

/**
 * How light or heavy a piece of writing sounds, from its words alone. It is a small, careful list and not a judge of
 * anybody: it can only say how the words sound, and a page without such words says nothing.
 */

/** Words by how light (above 0) or heavy (below 0) they sound. All forms of a word count. */
const SOUND: [number, string][] = [
  [3, 'wonderful amazing joy joyful thrilled fantastic delighted ecstatic perfect awesome incredible blissful overjoyed'],
  [2, `happy love laugh excited proud grateful thankful great beautiful relieved relief peaceful hopeful fun celebrate glad
    confident inspired cheer delight lovely best thrive refreshed`],
  [1.5, `calm better good enjoy smile relax relaxing rested resting kindness warm hope gentle safe strong brave ready together
    easier success succeed won cozy comfortable helpful clearer tall friendly playful cheerful`],
  [1, 'fine easy nice well light free quiet clear smooth interesting curious support comfort progress improve works fresh hug sing dance thank thanks'],
  [-0.6, 'late cold slow missed forgot forgotten awake busy'],
  [-1, `hard tired difficult confused unsure annoyed bored worry deadline rush skip snap behind
    hungry heavy sore uncomfortable distracted tense ache messy complain argue stuck restless`],
  [-1.5, `stress stressed guilty nervous anxious frustrated disappointed upset sad bad hurt fail failure lost sick pressure
    exhausted drained lonely alone ashamed jealous ignored doubt regret fight struggle worse sleepless sorry tears`],
  [-2, 'angry overwhelmed awful cry afraid scared fear worst broken unhappy empty numb furious burnout burned dread sob ugly reject'],
  [-3, 'terrible horrible miserable hate panic hopeless heartbroken devastated grief unbearable worthless depressed helpless'],
];
/** Forms that mean something else than their word: "lights" and "slowly" say nothing about a day. */
const NOTHING = new Set('lose losing loses lights lighting lit freed rest rests wells miss misses missing hardly slowly lately works sleep sleeps slept sleeping wake wakes woke waking'.split(' '));

const sounds = new Map<string, number>();
for (const [weight, words] of SOUND) {
  for (const word of words.trim().split(/\s+/)) {
    sounds.set(word, weight);
    // "Tiring" belongs to "tired". What was set by hand stays.
    const base = baseOf(word);
    if (!sounds.has(base)) sounds.set(base, weight);
  }
}

const STRONGER = new Set('very really so extremely incredibly completely totally absolutely super truly deeply too such'.split(' '));
const WEAKER = new Set('slightly somewhat bit little rather kinda almost fairly mildly'.split(' '));
const LESS = new Set('less fewer hardly barely stopped stop without nothing'.split(' '));
/** What is wished for is not there yet. */
const WISHED = new Set('wish wished hope hoped if would could should want wanted'.split(' '));
/** "Good morning" is a greeting, "best friend" a person, and "as well" says nothing. */
const FIXED = new Set('good morning|good night|good evening|good luck|best friend|best friends|as well|well known|free will|light rain|cold water|too late'.split('|'));

export interface Sounding {
  /** From -1, heavy, to 1, light. 0 also when no word says anything. */
  level: number;
  /** From 0 to 1: how much there was to go by. */
  sure: number;
  /** The words that counted, with their place in the text. */
  words: { form: string; at: number; weight: number }[];
}

/** By the text itself, because the same pages are read again and again. */
const known = new Map<string, Sounding>();

export function soundOf(text: string): Sounding {
  const before = known.get(text);
  if (before) return before;
  const sounding = listen(text);
  if (known.size > 5000) known.clear();
  known.set(text, sounding);
  return sounding;
}

function listen(text: string): Sounding {
  const words = wordsOf(text);
  const counted: (Sounding['words'][number] & { sentence: number })[] = [];
  let sentence = 0;
  let but = -1;
  let wished = 0;
  words.forEach((word, i) => {
    if (word.first) {
      sentence++;
      wished = 0;
    }
    const lower = word.form.toLowerCase();
    const previous = words[i - 1];
    const back = (steps: number) => (word.joined && i >= steps ? words[i - steps]!.form.toLowerCase() : '');
    if (WISHED.has(lower)) wished = 6;
    else wished = Math.max(0, wished - 1);
    if (lower === 'but' || lower === 'however') {
      // What comes after "but" is what the sentence is about.
      if (!word.first) for (const one of counted) if (one.sentence === sentence) one.weight *= 0.7;
      but = sentence;
      return;
    }
    let weight = NOTHING.has(lower) ? 0 : (sounds.get(lower) ?? sounds.get(word.base) ?? 0);
    const next = words[i + 1];
    const pair = `${lower} ${next?.joined ? next.form.toLowerCase() : ''}`;
    if (!weight || FIXED.has(pair) || FIXED.has(`${back(1)} ${lower}`)) return;
    if (STRONGER.has(back(1))) weight *= 1.4;
    else if (WEAKER.has(back(1))) weight *= 0.6;
    if (word.negated || (previous && LESS.has(back(1))) || LESS.has(back(2))) weight *= -0.5;
    else if (wished > 0 && weight > 0) weight *= 0.25;
    if (but === sentence) weight *= 1.2;
    counted.push({ form: word.form, at: word.at, weight, sentence });
  });
  const sum = counted.reduce((all, { weight }) => all + weight, 0);
  const weights = counted.reduce((all, { weight }) => all + Math.abs(weight), 0);
  return {
    // One word moves it a little and many in the same direction a lot, but it never leaves the scale.
    level: sum / Math.sqrt(sum * sum + 6),
    sure: Math.min(1, weights / 3),
    words: counted.map(({ form, at, weight }) => ({ form, at, weight })),
  };
}
