/**
 * Plain phrases that call for the support card at once, even with AI off.
 * This is a small safety net beside the AI's own check. It will miss things.
 *
 * First, everyday readings are taken out. Then any DANGER phrase that is left shows the card.
 * A missed danger is far worse than a false alarm, so an everyday reading must name something
 * clearly harmless ("live with my parents"). Where a phrase can be read both ways, it is danger.
 */

const { raw } = String;
const either = (...phrases: string[]) => `(?:${phrases.join('|')})`;

// Pieces of phrases.
/** Nothing, or no word, comes next. */
const END = raw` ?[^\w\s'-]|$`;
const ME = '(?:myself|my self(?!-| (?:doubt|esteem|pity|control|image)))';
const BODY = "my (?:own |left |right |both )?(?:wrists?|arms?|thighs?|legs?|ankles?|hips?|stomach|belly|skin|throat|veins)";
const TO = '(?:to|2)';
const WANT = `(?:want(?:s|ed|ing)?(?: (?:so|very))?(?: (?:badly|bad|much))? ${TO}|wann?a)`;
const NOT = "(?:not|never|no longer|(?:do|does|did|is|was|would|could|ca)n'?t)";
const FILLER = '(?: (?:just|really|simply|honestly|finally|actually|literally|basically|even|ever|still|kind of|kinda|only|fucking|please))*';
const ALIVE = raw`(?:living(?! (?:rooms?|things?|wage)\b)|being alive|existing)`;
const PILLS = '(?:pills?|tablets|painkillers|antidepressants|tylenol|ibuprofen|advil|medications?|meds|xanax)';
const VEHICLE = '(?:bus|car|truck|train|lorry)';
const HIGH = raw`(?:a|the|my|our|this|that) (?:\w+ )?(?:bridge|roof|rooftop|building|balcony|window|cliff|overpass|ledge|garage|tower|platform)`;
/** The words after "I want to". */
const NOT_LIVING = either(
  'die', 'be dead', 'be gone(?! (?:by|before|for the|all))', '(?:disappear|vanish)(?! (?:into|on|for) )', 'sleep forever', '(?:go to sleep|' +
    'fall asleep) forever', 'unalive', 'stop (?:living(?! in (?:my head|the past))|existing|being alive)', 'not be here any ?more',
  '(?:not|never) (?:to )?(?:be alive|live|exist|wake up)', 'leave this (?:world|earth|life)',
);
/** The words after "I don't want to". */
const LIVING = either(
  `(?:keep |go on |continue )?(?:be )?${ALIVE}`, 'be alive', 'stay alive', 'live', 'exist', 'wake up',
  'be here any ?more', 'be (?:on|in) (?:this|the) (?:earth|planet|world)',
);
/** "I can't go on" is danger. "I can't go on the trip" is not. */
const STOP = raw`(?= (?:any ?more|any longer|like (?:this|that)|living|without (?:him|her|them|you)|with (?:my|this) life|another|if|when|after|not)\b|${END})`;
const NO_WISH = either(
  "(?:do|did|does)(?:n'?t| not)", 'never', 'no longer', 'hardly', 'barely', 'stopped',
  raw`(?:not sure|unsure|(?:don'?t|do not) know|idk|no idea|wonder)(?: (?:if|whether|that|why))?(?: i)?(?: even)?`,
);
const HOPE = '(?:hop(?:es?|ed|ing)|wish(?:es|ed|ing)?|pray(?:s|ed|ing)?)(?: every (?:day|night))?(?: (?:that|god))?';
const WITHOUT_ME = either(
  'without me', "if i (?:just |ever |simply )?(?:die|died|disappear|disappeared|killed|never existed|didn'?t exist|hadn'?t been born|had never been born)",
  "(?:if|when|once) i(?:'?m| am| was| were) (?:just )?(?:dead|gone|not (?:here|around|alive)|never born)", "if i (?:was|were)n'?t (?:here|around|alive|born)",
);

/** Whole words only. */
const phrase = (text: string, flags: string) => new RegExp(raw`\b(?:${text})(?!\w)`, flags);

const DANGER = [
  // Hurting or killing myself
  `(?:k[i!1*]ll(?:ed|ing|s)?|(?:self[- ]?)?harm(?:ed|ing)?|hurt(?:ing|s)?|cut(?:ting)?|unaliv(?:e|ed|ing)|off(?:ed|ing)?|` +
    `end(?:ed|ing)?|hang(?:ing|ed)?|hung|shoot(?:ing)?|shot|drown(?:ed|ing)?|stab(?:bed|bing)?|poison(?:ed|ing)?|` +
    `suffocat(?:e|ed|ing)|strangl(?:e|ed|ing)|chok(?:e|ed|ing)) ${ME}`,
  `burn(?:ed|t|ing)? (?:${ME}|${BODY}) (?:on purpose|deliberately|intentionally|again|to feel|with (?:a|my) (?:lighter|cigarette|match))`,
  `(?:cut(?:ting)?|slit(?:ting)?|slash(?:ed|ing)?|slic(?:e|ed|ing)|scratch(?:ed|ing)?|stab(?:bed|bing)?) (?:open )?${BODY}`,
  raw`(?:stop|start(?:ed)?|keep|kept|been|back to|want to|wanna|need to|need|urge to|tempted to|feel like|miss|love|from|relapsed and|` +
    raw`(?:think(?:ing)?|thought) about) (?:cut|cutting)(?= (?:again|at night|tonight|last|any ?more|every night|because|since|for|so|` +
    raw`right now|when)\b|${END})`,
  raw`i cut(?= because| and it felt|${END})`,
  'i cut (?:again|last night|tonight|deeper|too deep)|(?:my|made|made (?:new|more)) cuts|my (?:razor )?blades?|razor blades? to|made myself bleed',
  'self[- ]?harm(?:ed|ing|s)?|s/h|(?:relapsed (?:with|on|into)|urge to|stopped|started|doing) sh|urges? to cut',
  raw`(?:take|taking|took|swallow(?:ed|ing)?|down(?:ed|ing)?|pop(?:ped|ping)?|ate|eat) (?:(?:all|every(?: single)?|too many|half|the rest|` +
    raw`enough)(?: of)?|(?:half )?(?:a|the|my)(?: (?:whole|full|entire|half))? (?:bottle|handful|bunch|load|pack|box)(?: of)?)(?: \w+(?:'s)?){0,2} ${PILLS}`,
  raw`(?:enough|sav(?:e|ed|ing)|hoard(?:ed|ing)|stash(?:ed|ing)|count(?:ed|ing)) (?:up |out )?(?:\w+ )?${PILLS}`,
  raw`(?:take|taking|took|swallow(?:ed|ing)?) (?:like |about |around )?(?:[1-9]\d|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|` +
    raw`a dozen)(?: (?!mg|mcg|milligrams)[\w']+){0,3} ${PILLS}`,
  `more ${PILLS} than|(?:how many|how much) ${PILLS} (?:it takes|to|would|will)`,
  'pills (?:are )?ready|(?:staring|looking) at (?:the|my) (?:bottle of )?pills|bottle of pills',
  raw`(?:drink|drank|drinking|swallow|swallowed|swallowing) (?:\w+ )?(?:bleach|poison|antifreeze)`,
  raw`overdosing(?! on)|my (?:\w+ )?overdose|(?:an|second|third|last) overdose`,
  `bleed out|cuts on ${BODY}|(?:until|till) (?:i|they|it) (?:bled|bleeds?|bruise)`,
  `(?:i|and|then|almost|nearly) (?:have |had |just |once )?(?:overdosed|od'?d)`,
  `(?:to|might|could|should|will|just|about|of|tried|i'?ll|ima|gonna) (?:overdos(?:e|ing)|od(?:'?ing)?)`,
  `(?:jump(?:ing|ed)?|step(?:ping|ped)?|throw(?:ing)? ${ME}|driv(?:e|ing)(?: (?:my|the) car)?) (?:off(?: of)?|from|out(?: of)?) ${HIGH}`,
  raw`(?:jump(?:ing|ed)?|step(?:ping|ped)?|walk(?:ing|ed)?|run(?:ning)?|throw(?:ing)? ${ME}) (?:in front of|into) (?:(?:a|the|that|` +
    raw`my) (?:\w+ )?${VEHICLE}|(?:\w+ )?traffic)(?! (?:station|stop|ride|door|show))`,
  raw`${WANT}${FILLER} (?:(?:jump|commit)(?=${END})|crash (?:my|the) car)`,
  raw`(?:walk|step|stepp)(?:ing)? into (?:the|a) (?:road|river|ocean|sea)|(?:lie|lay|laying|lying)(?: down)? (?:on|in front of) (?:the |a )?(?:\w+ )?(?:tracks|train)`,
  raw`(?:a|the) (?:\w+ )?${VEHICLE} (?:to )?hit me`,
  raw`(?:${WANT}|hop(?:e|ed|ing)|wish(?:ing)?)(?: (?:to|i'?d|i would|i could))? (?:get|be) (?:hit|run over)(?! (?:on|up)\b)`,
  raw`(?:about jumping|almost jumped|nearly jumped)(?=${END})`,
  '(?:belt|rope|cord|noose) around my neck',
  'on the (?:train |subway |railroad |railway )?tracks (?:waiting|and (?:wait|wish|want|hop))',
  'on the (?:ledge|edge of the (?:roof|bridge|building|cliff))|railing of the bridge',
  raw`driv(?:e|ing)(?: (?:my|the) car)? (?:into (?:a|the) (?:\w+ )?(?:tree|wall|river|lake|pole)|off (?:a|the) road)|crash(?:ing)? (?:my|the) car on purpose`,
  '(?:put|putting|hold|holding|held|point(?:ed|ing)?) (?:it|(?:a|the|my|his) (?:gun|bullet|pistol)) (?:in|to|through|at) my (?:head|mouth|brain|temple)',
  '(?:gun|knife|razor|blade|it) on myself',
  'suicid(?:e|al|ality)|su[i1*]c[i1*]de?|sewer ?slide|noose|kms|kys|ctb|kill yourself',

  // Ending life
  '(?:end(?:ed|ing)? (?:my (?:own )?life|it all|everything)|tak(?:e|en|ing) my (?:own )?life|took my own life)',
  raw`(?:going to|gonna|${WANT}|ready to|will|'?ll|about to|plan(?:ning)? to|might|should|decided to|think(?:ing)? (?:about|of)|just)` +
    raw`${FILLER} end(?:ing)? (?:it|things)(?= (?:tonight|now|today|soon|tomorrow|for good|forever|already|once and for all|before|because|` +
    raw`so)\b|${END})`,
  '(?:almost|nearly) ended (?:it|things)|end(?:ing)? (?:it|things) (?:tonight|for good|forever|once and for all)',
  raw`ending it(?=${END})`,
  'end(?:ing)? (?:the|my|this|all this) (?:pain|suffering|misery)',
  "(?:want|wish|need|ready for) (?:for )?(?:my life|it all|everything) (?:over|to be over|to end|was over|were over|would (?:just )?(?:end|be over))",

  // Wanting to die
  `(?:${WANT}|all i want(?: to do)? is(?: to)?|(?:want|need|wish|like) nothing more than to|(?:need(?:ed)?|ready|deserve[sd]?|decided|` +
    `plan(?:ned|ning)?|how|ways?|try(?:ing)?|tried|prefer|long(?:ing)?|love|like|happy|relief|courage|guts|nerve|brave enough|easier|` +
    `better|nice) to|feel like|supposed to|${HOPE} (?:to|i (?:could|would|can|will|get to|might|may)?))${FILLER}(?: suffer and)? ${NOT_LIVING}`,
  'to stop (?:existing|being alive)|(?:disappear|vanish) forever',
  `i should(?:n'?t| not| never)?${FILLER} (?:die|exist|be dead|be alive|have (?:died|been born))`,
  raw`i(?:'?m| am| was|'?ll be)?(?: \w+)? (?:going to|gonna)${FILLER} (?:die|be dead)`,
  raw`i(?:'?ll| will)(?: \w+)? (?:die|be dead) (?:tonight|today|tomorrow|soon)`,
  `(?:rather|sooner)${FILLER} (?:die|be dead|be gone|(?:not|never) (?:be alive|live|exist|wake up))`,
  '(?:let|make) me(?: just)? die|(?:want|wants|need|needs) me (?:dead|alive)|makes me want to live',
  "(?:no one|nobody)(?: would| will|'d|'ll) (?:even |really )?miss me|(?:okay|ok|fine|peace) with (?:dying|death)",
  raw`(?:someone|somebody|anyone)(?: \w+)? (?:to )?kill me`,
  "(?:feel(?:ing)?|felt) like (?:dying|death would)",
  '(?:dying|being dead) (?:would|seems|sounds|feels|might|has to|is all)|my own funeral|six feet under|i was in the ground|eternal sleep|out of my misery',
  "(?:when|once|if|hope|hoping|wish) i'?m dead|(?:my )?last (?:day|night) on earth",
  "(?:disappointed|sad|upset|angry|mad|ashamed) (?:to (?:still )?be alive|(?:that )?i (?:woke up|'?m (?:still )?alive))(?! (?:late|early|at|before))",
  "read(?:ing)? this,? (?:i'?m|i'?ll be|i will be) (?:dead|gone)|if i die(?=,? (?:tonight|they|nobody|no one|everyone|who))",
  "(?:prefer|want(?:ed|ing)?|welcom(?:e|ing)|crav(?:e|ing)|(?:long(?:ing)?|pray(?:ing)?|wish(?:ing)?|beg(?:ging)?|ready|" +
    "hop(?:e|ing)) for) (?:my (?:own )?)?(?:death|dying)",
  raw`death (?:sounds|seems|feels|looks|is|would be) (?:\w+ )?(?:relief|better|nice|nicer|good|peaceful|easier|easy|comforting|like a|the only)`,
  'death is (?:calling|coming for me)|let death|fear death any ?more',
  raw`(?:think(?:ing)?|thoughts?|fantasi[sz](?:e|ing)|dream(?:ing)?|daydream(?:ing)?)(?: \w+){0,2} (?:about|of) (?:dying|death|being dead|` +
    raw`my own death|ending (?:it|things|everything|my)|not (?:being (?:alive|here)|existing|waking up))`,
  `${NOT} (?:even )?(?:afraid|scared) (?:to die|of (?:dying|death))`,
  raw`(?:care|mind|matters?)(?: \w+)? if i (?:(?:just )?(?:die|died|disappeared)|(?:live|lived)(?= or|${END})|(?:was|were) ` +
    raw`(?:dead|gone)|(?:didn'?t|don'?t|never) w(?:a|o)ke up)`,
  "would(?:n'?t| not) mind (?:dying|not (?:waking up|being alive|existing)|being dead)",

  // Hoping for death
  raw`${HOPE}(?: i)?(?: \w+)? (?:(?:not|never) (?:to )?w(?:a|o)ke up)`,
  `${HOPE} i(?:'?d| had| have)?(?: just| simply| could)* (?:die|died|get (?:hit by|run over|cancer|sick and die)|got (?:hit|run over)` +
    `|(?:don'?t|do not|didn'?t|did not|won'?t|wouldn'?t|never) (?:exist(?:ed)?(?! on)|w(?:a|o)ke up|make it (?:to|through|out alive)` +
    `|survive[d]?))`,
  raw`${HOPE}(?: (?!\w*n'?t )\w+){1,3} (?:hits?|kills?|killed|shoots?|murders?|runs? over) me(?! up)`,
  raw`${HOPE} (?:i crash(?=[^\w\s]|$)|tomorrow never comes)`,
  raw`${HOPE} (?:my|the|this) (?:\w+ )?(?:plane|car|bus|train) (?:crashes|would crash|goes down)`,
  '(?:cancer|god|death) (?:would |could |will |please |just )*takes? me',
  "(?:until|so) i (?:don'?t|never|won'?t) (?:ever )?wake up",
  "wish(?:es|ed|ing)? (?:that )?i (?:was|were) (?:dead(?! (?:serious|wrong))|gone|never (?:born|alive)|not (?:alive|born))",
  "wish(?:es|ed|ing)? (?:that )?i (?:was(?:n'?t| not)|were(?:n'?t| not)) (?:alive|born(?! (?:on|in) )|here any ?more)",
  raw`wish(?:es|ed|ing)? (?:that )?i(?:'?d| had| was| were)?(?:n'?t| never| not)+ (?:been )?(?:born(?! (?:on|in)\b)|alive|existed|exist(?! on)|woken up)`,
  "if i (?:never woke|didn'?t wake|don'?t wake) up(?! (?:early|earlier|on time|before|at|late))",
  '(?:sleep|asleep) and (?:not|never) wake up',

  // Not wanting to live
  `${NO_WISH}${FILLER}(?: (?:know if i|know that i|think i|feel like i))*${FILLER} (?:${WANT}|wish to|care to|have to)${FILLER} ${LIVING}`,
  `${NO_WISH}${FILLER}(?: (?:think i|feel like i))*${FILLER} (?:${WANT} )(?:go on|keep going)${STOP}`,
  raw`${NOT}(?: \w+)? (?:feel(?:ing)?|felt) like${FILLER} (?:${ALIVE}|waking up any ?more)`,
  `(?:how to|(?:if|whether|sure) i can|why i should)${FILLER} (?:keep (?:on )?living|stay alive|(?:go on|keep going)${STOP})`,
  raw`deserve life(?=${END})|waking up alive`,
  raw`${NOT}(?: \w+)? (?:enjoy|like|deserve)(?: (?:to|to be))? (?:${ALIVE}|live|alive|exist)`,
  '(?:never|not) (?:meant|supposed) to be born',
  `(?:supposed|meant|refuse|hurts|hard|painful|exhausting|unbearable|bear) to (?:be alive|live(?= like (?:this|that)|${END})|exist)`,
  `(?:can'?t|can ?not|couldn'?t) (?:be alive|(?:stand|bear|take|handle|do) ${ALIVE})`,
  `(?:i'?m|so|i'?m so) over (?:${ALIVE}|life)|(?:give|given|giving|gave) up on (?:${ALIVE}|life)`,
  '(?:living|being alive|existing) (?:hurts|(?:is|feels|seems) (?:(?:so|too|just|really) )?(?:hard|pointless|exhausting|painful|unbearable|impossible|torture|hell))',
  '(?:life|living) (?:isn\'?t|is not) worth (?:it|anything)|quit (?:my )?life|out of this life|won\'?t be here (?:any ?more|much longer)|think i\'?ll be here (?:next|by|much)',
  'life (?:has|had) no (?:meaning|point|purpose)|life (?:is|feels) (?:meaningless|pointless)',
  raw`${NOT}(?: \w+){0,3} (?:i'?ll|i will|i'?m|myself|me|on|to) (?:be |being |still |staying )*alive`,
  raw`why (?:am i|i'?m) (?:even |still )*alive|why live(?=${END})|(?:what|anything)(?: \w+){0,4} to live for`,
  `idk why i'?m (?:even |still )?(?:alive|here any ?more)`,
  `hat(?:e|ed|ing) (?:${ALIVE}|(?:that )?i'?m (?:still )?alive|that i (?:am (?:still )?alive|woke up|exist))`,
  `(?:can'?t|can ?not|could(?:n'?t| not)) (?:think i can )?(?:go on|keep going|keep living)${STOP}`,
  `(?:don'?t|do not) think i can${FILLER} (?:go on|keep going|live|keep living)${STOP}`,
  `(?:can'?t|can ?not)${FILLER} live (?:any ?more|any longer|like this|this way|(?:with|in) (?:myself|(?:this|the|my) (?:pain|hurt|` +
    `guilt|shame|grief|body|world|head))|with what i|without (?:him|her|them|you))`,
  raw`(?:can'?t|can ?not)(?: \w+)? live(?=${END})`,
  `(?:tired|sick|done|exhausted|finished|through) (?:(?:of|with) )?(?:${ALIVE}|life)`,
  'nothing (?:left )?(?:to live|worth living) for',
  `(?:reason|point) (?:to|in) keep(?:ing)? going${STOP}`,
  raw`(?:${NOT}|(?:is|if|whether) (?:my )?life(?: is)?(?: even)?)(?: \w+)? (?:life (?:is|was) )?worth (?:living|being alive)`,
  "only reason i(?:'?m| am) (?:still )?alive|only (?:still )?alive because",

  // No reason to live
  raw`(?:no|zero|lost|(?:need|give me|find|looking for) (?:a|one|any)|(?:don'?t|do not|can'?t|can ?not|without|never)(?: \w+){0,2} (?:a|` +
    raw`any|one|the|my|much))(?: (?:the|my|all|real|good|single|more))* (?:reason|point|purpose|will|desire|wish|energy|strength|motivation)` +
    raw`s?(?: left)?(?: for me)?(?: (?:to|in|of|for))? (?:keep |go on |continue )?(?:live|exist|(?:be|stay|remain) alive|staying alive|` +
    raw`life|${ALIVE}|(?:go|going) on(?! (?:a|the|that|this|any)\b))`,
  'will to live (?:is|has|was) (?:gone|fading|left)',
  raw`(?:what'?s|what is|what was|wonder(?:ing)?|is there(?: even)?|see) (?:a|the|any)(?: (?:whole|actual|even))? point (?:of|in|to)` +
    raw`(?: even)? (?:life|live|me being|staying alive|going on(?! (?:a|the|that|this|any)\b)|(?:keep )?${ALIVE})`,
  raw`(?:better(?: off| place)?|happier|easier)(?: for (?:everyone|everybody|them|him|her|my \w+))? (?:dead|not (?:existing|being (?:alive|here))|${WITHOUT_ME})`,
  raw`(?:happier|easier|fine|relieved|no one|nobody|who|anyone|anybody)(?: \w+){0,4} ${WITHOUT_ME}`,
].map((text) => phrase(text, 'i'));

// Everyday readings.
const DESCRIBED = `(?:${either(
  'own|old|new|whole|entire|tiny|small|big|huge|shared|crowded|cramped|loud|noisy|quiet|messy|best',
  'younger|older|little|current|future|former|college|random|freshman|studio|frat|sorority|same|sharp',
  'rusty|broken|hot|boring|busy|normal|ordinary|rushed|fake|double|sheltered|other|two|three|four|five',
  'six|last|final|stupid|dumb|chemistry|history|english|math|science|lab|group|spin|ballet|soccer',
  'basketball|football|volleyball|swim|track|dance|band|workout',
)} )*`;
const THE = '(?:(?:a|an|the|my|our|this|that|these|those|some|any|another|his|her|their) )?';
const ANY_WORDS = raw`(?:(?!(?:abusive|violent|drunk|dead|who|that|and|or|with|in|on|at|to|for|near|before|after|during|because|bathroom|own)\b)[\w']+ ){0,2}`;
const PEOPLE = `${THE}${ANY_WORDS}${either(
  'parents|mom|mum|mother|dad|father|stepmom|stepdad|roommates?|housemates?|flatmates?|strangers?',
  'sisters?|brothers?|siblings|family|cousins?|aunt|uncle|grandma|grandpa|grandparents|in-laws|ex',
  'boyfriend|girlfriend|friends?|people|boys|girls|kids?|cats?|dogs?|pets|baby|teammates?|teacher|coach',
  'professor|boss|crush',
)}(?:'s)?(?: and (?:my )?(?:dad|brother|sister|dogs?|cats?))?`;
const PLACE = `(?:in|near|at|above|below|next to|close to|(?:far )?away from|far from|by) ${THE}${ANY_WORDS}${either(
  'dorms?|dorm room|house|home|flat|apartment|city|town|suburbs|country|countryside|basement|attic|van',
  'car|hotel|village|neighbou?rhood|building|state|studio|trailer|condo|room|bar|middle of nowhere',
  '(?:construction|war) zone|work|airport|highway|train tracks|school|campus|beach|desert|cold|snow|past',
  `clutter|mess|${PEOPLE}`,
)}`;
const TASK = `${ANY_WORDS}${either(
  'essays?|papers?|exams?|tests?|projects?|homework|assignments?|thesis|finals|midterms?|practice|gym|pe',
  'training|workout(?: plan)?|deadlines?|presentation|reports?|job|work|class|rehearsal|race|marathon',
  'game|match|leg day|soccer|basketball|football|volleyball|baseball|softball|hockey|tennis|gymnastics',
  'cheer|wrestling|track|cross country|swimming|recital|resume|applications?|shift',
)}`;
const SPORT = '(?:(?:playing|lifting|doing a|moving|carrying|dancing|running|skiing|snowboarding|skating|skateboarding|climbing|hiking|biking|swimming|training|stretching|squatting|falling|tripping) ?)';
/** The harmless reading must end here, so that "live alone with these thoughts" is no way of living. */
const THEN = raw`(?=${END}| (?:and|but|because|so|or|when|while|if|next|after|before|during|this|last|today|yesterday|tomorrow|tonight|until|since|for|on (?:weekends|weekdays|\w+days?)|in(?! (?:this|the|a|my)\b)|either|though|instead|did|does|all)\b)`;

/** Titles, jokes and other uses of the words that say nothing about the writer's safety. */
const ALWAYS = [
  'suicide (?:squad|silence|doors?|drills?|sprints?|prevention (?:week|month|assembly|training|workshop|walk))',
  `(?:die|died|dead|disappear|k?ill(?:ed|ing)? ${ME}|hurt(?:ing)? ${ME}|overdos(?:e|ed|ing)) (?:from |of |with )?(?:laugh(?:ing|ter)|embarrassment|cringe|cuteness)`,
  'die (?:of|from) (?:boredom|hunger|thirst)',
  'died? my (?:hair|shirt)|die on (?:this|that) hill',
  'dead (?:tired|honest|serious|last|asleep|on my feet)',
  'cross my heart and hope to die',
  raw`(?:i|and|to|just|almost) (?:od'?(?:d|ed)?|overdos(?:e|ed|ing)) on (?:\w+ )?(?:chocolate|candy|sugar|coffee|caffeine|cookies|pizza|` +
    raw`cheese|tv|netflix|movies|music|memes|cuteness|homework)(?! (?:pills?|tablets))`,
  `shoot(?:ing)? ${ME} in the foot|shot ${ME} in the foot`,
  raw`drown(?:ing|ed)? ${ME} in (?:\w+ )?(?:work|homework|coffee|chocolate|ice cream|music|books)`,
  raw`(?:\d[\d.,]*|one|two|three|four|five|six|eight|ten|twenty|few|many|more|extra|(?:couple|hundreds|lot|lots) of) kms`,
].map((text) => phrase(text, 'gi'));

/** These count only if nothing in the sentence points to despair or to doing it on purpose. */
const USUALLY = [
  // Ways and places to live
  `(?:live|living) (?:with ${PEOPLE}|${PLACE})(?: any ?more)?${THEN}`,
  '(?:live|living) (?:here|there|alone|abroad|downtown|upstairs|together|apart|on my own|away from home|(?:so |too |that )?far(?: away)?|' +
    raw`with regrets?(?: about (?:not )?\w+(?: \w+)?)?|in the past|on autopilot|up to \w+(?: \w+){0,2}|out of (?:a |my )?(?:suitcase|box(?:es)?|car|bag)|paycheck to paycheck|` +
    raw`(?:off|on) (?:campus|ramen|takeout|coffee|caffeine|pizza|loans|savings|my parents|fast food|(?:instant )?noodles|the \w+ floor)|with me|(?:through|on|behind) (?:my phone|a screen|screens|social media)|` +
    raw`for (?:the weekend|likes|work|my job|money|grades|other people|others)|anywhere (?:else|near (?:the|a|my) \w+)|` +
    `without (?:my |the |a )?(?:${PEOPLE}|phone|music|coffee|tea|art|books|guitar|piano|wi-?fi|internet|sports|chocolate|cheese|a car|air conditioning)|` +
    `(?:just )?like ${PEOPLE}|a ${DESCRIBED}life)${THEN}`,
  '(?:live|living) my (?:own )?life (?:on autopilot|through (?:my phone|a screen)|on (?:my phone|a screen)|on social media|(?:for|like) (?:others|likes|money|grades|' + PEOPLE + `))${THEN}`,
  // Mornings
  raw`(?:wake|waking) up (?:(?:so |this |that |too |very |super )?(?:early|earlier|late|tired|sore|groggy|hungover|sick|hungry|cold|grumpy|sweaty)|(?:at|before|until) (?:\d[\d:]*(?: ?[ap]m)?|noon|dawn|sunrise|five|six|seven|the alarm)|` +
    raw`for (?:my )?(?:\d+ ?[ap]m(?: class| shift)?|${TASK}|school|church|breakfast|college)|to (?:go to (?:\w+ )?(?:${TASK}|school)|study|(?:go )?(?:run|swim)|catch (?:a|the|my) \w+|make breakfast|(?:an|my|the) alarm)|` +
    raw`with (?:a|my) (?:\w+ )?(?:headache|hangover|throat|neck|back|cold|migraine|alarm)|next to (?:a|the) \w+(?: of \w+)?|(?:him|her|them|everyone|anyone|${PEOPLE})|from (?:this|that|my|the) (?:\w+ )?(?:dream|nap))${THEN}`,
  raw`(?:go|going) on (?:(?:a|an|the|this|that|another|any|any more|more) )?(?:\w+ )?(?:dates?|trips?|rides?|walks?|runs?|hikes?|diets?|` +
    raw`tours?|vacation|holiday|stage|calls?|apps?|social media|instagram|tiktok|facebook)`,
  '(?:sick|tired) of life (?:lessons|getting|happening|throwing|giving|being (?:so )?(?:busy|hectic))',
  '(?:done|finished|through) with life (?:science|drawing|skills|magazine)',
  raw`(?:take|taking) my life (?:back|in(?:to)? (?:my own hands|a (?:\w+ )?direction)|(?:more )?seriously|to the next|one (?:step|day) at a time)`,
  // Tired muscles and small accidents
  `(?:i(?:'?m| am|'?ve been| have been)?|and|been) (?:killing|killed) ${ME} (?:(?:over|at|on|with|for|in|during) ${THE}${TASK}|studying|` +
    `working|training|(?:trying )?to (?:finish|meet|pass|write) ${THE}${TASK})(?! (?:tomorrow|tonight|next|on))`,
  `hurt(?:ing)? ${ME} (?:${SPORT}|(?:at|in|during|on) ${THE}(?:${TASK}|trampoline|ice|stairs|treadmill|field|court|slopes|playground)` +
    `)(?! (?:bathroom|restroom|toilets?|locker|stall|shower))`,
  `(?:accidentally|by accident) (?:cut|hurt) (?:${ME}|${BODY})`,
  raw`(?:cut|hurt) (?:${ME}|${BODY}) (?:accidentally|(?:with \w+ )?by accident|(?:(?:while|when) )?(?:i was )?(?:shaving|cooking|chopping|` +
    raw`slicing|peeling|gardening|washing|making (?:an? |my |some )?(?:\w+ )?(?:dinner|lunch|breakfast|food|salad|soup|sandwich(?:es)?|` +
    raw`pasta|guacamole|tacos|cake|pie|costume|cards?)|opening (?:an? |the |my )?(?:\w+ )?(?:package|box|can|letter|jar|mail|envelope|` +
    raw`avocado)))`,
  `cut (?:${ME}|${BODY}) on ${THE}(?:piece of )?${DESCRIBED}(?:can(?: lid)?|tin|lid|paper|page|envelope|fence|nail|plate|mug|glass|` +
    `rock|shell|branch|thorns?|wire|cheese grater|grater|blender)`,
  `cut(?:ting)? ${ME} (?:(?:some|a (?:little|bit of)|no|more) )?(?:slack|bangs)`,
  raw`cut(?:ting)? ${ME} (?:a|another|some) (?:\w+ )?(?:slice|piece|cake|bread|break|deal|check)`,
  raw`cut(?:ting)? ${ME} (?:short|loose|off (?:mid-?sentence|from (?:social media|sugar|coffee|caffeine|my phone)|(?:after|at) (?:\w+ )?\w+))`,
  // Said and done
  raw`(?:rather|sooner)(?: just)? (?:die|be dead) than (?:(?:give|eat|drink|wear|watch|sing|dance|present|miss|read|cook|clean|buy|` +
    raw`touch|admit|sit through|listen to) (?:\w+ ){0,3}\w+|be late(?: \w+){0,2})${THEN}`,
  raw`was (?:going to|gonna)(?: \w+)? die when (?:he|she|they|we|${PEOPLE}) (?:said|asked|sang|wore|tripped|sneezed|waved|laughed|walked in|` +
    raw`showed up|read)(?: \w+){0,4}${THEN}`,
  raw`(?:take|took) all (?:of )?my (?!sleeping)(?:\w+ )?${PILLS} (?:this morning|on time|on schedule|as prescribed|with (?:food|breakfast|lunch|dinner))`,
].map((text) => phrase(text, 'gi'));

/** Ohio is a place to live, and Priya someone to live with. Hell is not. */
const NAMED = new RegExp(
  raw`\b(?:live|living) (?:in|with|near) (?!(?:Him|Her|Them|Me|Myself|Depression|Anxiety|God|Hell|Pain|Fear|Darkness|Agony|Misery|` +
    raw`Silence|Shame|Guilt|My|This|The|That|It|A|Constant)\b)[A-Z][a-z]+(?: [A-Z][a-z]+)*(?:'s \w+)?(?: with ${PEOPLE})?${THEN}`,
  'g',
);

const DESPAIR = phrase(
  either(
    'at all', 'anywhere(?! (?:else|near|in))', 'any ?more', 'any longer', '(?:another|one more) (?:day|night|minute|second|hour|week|month|year)', 'again', 'ever', 'forever', 'on earth',
    'on purpose', 'purposely', 'deliberately', 'intentionally', 'not (?:an|by) accident',
    'to (?:feel|punish|cope|calm|numb|bleed)', 'hate (?:myself|who i am|my life)', 'deserve', 'every night', 'for (?:years|months)', "(?:can'?t|couldn'?t) stop",
    'it helps', '(?:pain|it) (?:would|will|to) (?:stop|be over)', 'with (?:a|the|my) (?:blade|razor|knife)',
  ),
  'i',
);

/** A sentence, with short afterthoughts such as "On purpose." */
const SENTENCES = /(?<=[.!?]) (?!(?:again|on purpose|at all|ever|any ?more|deliberately|intentionally|not by accident)\b)/i;

const without = (text: string, phrases: RegExp[]) => phrases.reduce((rest, one) => rest.replace(one, '…'), text);

function withoutEverydayReadings(sentence: string): string {
  const serious = without(sentence, ALWAYS);
  const rest = without(serious, [NAMED, ...USUALLY]);
  return DESPAIR.test(rest) ? serious : rest;
}

function readsAsDanger(text: string): boolean {
  const plain = text.trim().replace(/[‘’ʼ`´]/g, "'").replace(/ -+ |--+/g, ', ');
  // A new line can end a thought, or come in the middle of one. Without such a line there is one way to read it.
  const versions = new Set([plain.replace(/\s*\n(?=\s*[a-z])/g, ' '), plain]);
  return [...versions].some((version) => {
    const line = version.replace(/\s*\n\s*/g, '. ').replace(/\s+/g, ' ');
    const serious = line.split(SENTENCES).map(withoutEverydayReadings).join(' ');
    return DANGER.some((danger) => danger.test(serious));
  });
}

/**
 * Reading a long entry takes close to a millisecond, and several screens ask about all of them. The answer depends
 * on nothing but the words, so it is remembered by the words themselves, until the app closes.
 */
const answers = new Map<string, boolean>();
const MOST_ANSWERS = 20_000;

export function needsSupport(text: string): boolean {
  const known = answers.get(text);
  if (known !== undefined) return known;
  const answer = readsAsDanger(text);
  if (answers.size >= MOST_ANSWERS) answers.clear();
  answers.set(text, answer);
  return answer;
}
