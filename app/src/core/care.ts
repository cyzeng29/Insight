/**
 * Plain phrases that call for the support card at once, even with AI off.
 * This is a small safety net beside the AI's own check. It will miss things.
 * Where a phrase can be read both ways, it counts as danger.
 */

const ME = 'my ?self';
const WANT = '(?:want(?:s|ed|ing)? to|wanna)';
const JUST = '(?: (?:just|really|simply|honestly|finally|actually|even|fucking))?';
const NOT_LIVING = '(?:die|be dead|(?:not|never) (?:be alive|live|exist|wake up)|stop (?:living|existing|being alive)|disappear forever)';
const NOT = "(?:don'?t|do not|didn'?t|did not|doesn'?t|does not|never|no longer|not sure(?: if| that)? i)(?: (?:really|even|actually|just|ever|know if i|know that i|think i|feel like i))*";
const ENOUGH = '(?= any ?more| like this| living|[.,;:!?]|$)';

const DANGER = [
  `(?:kill(?:ed|ing)?|harm(?:ed|ing)?|cut(?:ting)?|unaliv(?:e|ing)|hang(?:ing)?|shoot(?:ing)?|drown(?:ing)?) ${ME}`,
  `(?:want(?:ed|ing)?|wanna|going|gonna|urges?|need|tempted|started|keep|like|about|trying|tried|thinking) (?:to |of |about )?hurt(?:ing)? ${ME}`,
  `hurt(?:ing)? ${ME} (?:on purpose|deliberately|intentionally|again)`,
  '(?:end(?:ed|ing)? (?:my (?:own )?life|it all)|tak(?:e|ing) my (?:own )?life)',
  `(?:${WANT}|ready to|(?:try|trying|tried|plan|planning) to|i deserve to|wish(?:ed)? (?:that )?i (?:could|would)|hop(?:e|ed|ing) (?:that )?i)${JUST} ${NOT_LIVING}`,
  `i(?:'?m| am| was|'?ll be)?(?: \\w+)? (?:going to|gonna)${JUST} die`,
  `hop(?:e|ed|ing) (?:that )?i (?:don'?t|do not|didn'?t|won'?t) wake up`,
  `${NOT} (?:want(?:s|ed|ing)? to|wanna|wish to)${JUST} (?:be alive|live|exist|wake up|be here any ?more|(?:go on|keep going)${ENOUGH})`,
  `can(?:'?t|not| not) (?:go on|keep living|live like this)${ENOUGH}`,
  "wish(?:ed)? (?:that )?i (?:was|were) (?:dead|never born|not alive)",
  "wish(?:ed)? (?:that )?i (?:wasn'?t|weren'?t|was not|were not|had never been|was never|were never|hadn'?t been) (?:alive|born|here any ?more)",
  "wish(?:ed)? (?:that )?i (?:didn'?t|did not) (?:exist|wake up)",
  'better off (?:dead|without me)',
  'rather (?:be dead|not (?:be alive|exist))(?! than)',
  '(?:tired|sick|done|exhausted) (?:of|with) (?:living|life|being alive|existing)',
  "(?:no|(?:don'?t|do not|can'?t|cannot|without|never)(?: \\w+){0,2} (?:a|any|one)) (?:\\w+ )?(?:reason|point|purpose|will)(?: left)? (?:to|in) (?:live|living|(?:be|being|stay|staying) alive|keep living|exist|existing)",
  "nothing (?:left )?to live for",
  "(?:not|isn'?t|never) worth living",
  'lost (?:the|my|all) will to live',
  '(?:sleep|asleep) and (?:not|never) wake up',
  'suicid(?:e|al)',
  'kms',
  'self[- ]?harm(?:ing|ed)?',
  '(?:took|take|taking|swallow(?:ed)?) (?:all (?:of )?(?:my|the|these|those)|too many|a (?:bottle|handful|bunch) of) (?:\\w+ )?pills',
].map((phrase) => new RegExp(`\\b${phrase}(?!\\w)`, 'i'));

/** Things that hurt inside. "I don't want to live with this" is not about a flat. */
const INNER = 'pain|hurt|depression|anxiety|guilt|shame|grief|regret|fear|trauma|illness|disease|thoughts?|mind|head|brain|body|skin|world|life|misery|agony|hell|darkness|loneliness|sadness|feelings?|memories';

/** Everyday phrases that hold the words above. They are taken out first. */
const HARMLESS = [
  'suicide (?:squad|silence|doors?|drills?|sprints?)',
  `(?:die|dead|kill(?:ed|ing)? ${ME}|hurt(?:ing)? ${ME}) (?:from |of |with )?(?:laugh(?:ing|ter)|embarrassment|boredom|hunger|thirst|cringe|cuteness)`,
  `cut(?:ting)? ${ME} (?:(?:some|a (?:little|bit of)|no|more) )?slack`,
  `cut(?:ting)? ${ME} (?:a|another|some) (?:\\w+ )?(?:slice|piece|cake|bread|break|deal|check)`,
  `cut(?:ting)? ${ME} (?:off|short|loose|free)`,
  `accidentally cut ${ME}`,
  `cut ${ME} (?:accidentally|by accident|(?:(?:while|when) )?(?:i was )?(?:shaving|cooking|chopping|slicing|peeling|gardening|making|opening|washing))`,
  `cut ${ME} on (?:a|an|the|some) (?:\\w+ )?(?:can|tin|lid|paper|page|envelope|fence|nail|plate|mug)`,
  `shoot(?:ing)? ${ME} in the foot`,
  `drown(?:ing)? ${ME} in (?:\\w+ )?(?:work|homework|coffee|chocolate|ice cream|music|books)`,
  '(?:\\d[\\d.,]*|few|many|more|extra|of) kms',
  `(?:take|taking) my life (?:back|in(?:to)? (?:my own hands|a|another|new)|seriously|to the next|for granted|one step)`,
  `(?:live|living) with(?! (?:(?:\\w+ ){0,3}(?:${INNER})|this|it|${ME})(?!\\w))`,
  `(?:live|living) in(?! (?:(?:\\w+ ){0,3}(?:${INNER})|it|this(?! (?:house|flat|apartment|city|town|dorm|place|building|country|room)))(?!\\w))`,
  '(?:live|living) (?:here|there|at|near|next to|close to|on (?:campus|my own|a|the)|off|alone|abroad|downtown|upstairs|far|so far|that far|away|together|apart|out of|up to|through|paycheck)',
  "wake up (?:(?:so |this |that |too |very )?(?:early|earlier|late)|at(?! all)|before|until|from(?! this)|with (?:a|my|the)|to (?:go|get|study|work|run|catch|make|(?:an|my|the) alarm)|for(?! (?:another|any|this|it|what))|my|him|her|them|you|anyone|everyone|the|mom|dad)",
].map((phrase) => new RegExp(`\\b${phrase}(?!\\w)`, 'gi'));

export const needsSupport = (text: string): boolean => {
  const plain = text.replace(/[‘’ʼ`´]/g, "'").replace(/\s+/g, ' ');
  const serious = HARMLESS.reduce((rest, phrase) => rest.replace(phrase, '…'), plain);
  return DANGER.some((phrase) => phrase.test(serious));
};
