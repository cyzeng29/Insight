/**
 * Plain phrases that call for the support card at once, even with AI off.
 * This is a small safety net beside the AI's own check. It will miss things.
 */
const DANGER = [
  /\b(kill(ing)?|harm(ing)?|cutting) my ?self\b/i,
  /\b(want(ed|ing)?|going|urge|need|tempted|started|keep|like|about) (to )?hurt(ing)? my ?self\b/i,
  /\bkms\b/i,
  /\bend(ing)? (my (own )?life|it all)\b/i,
  /\btak(e|ing) my (own )?life\b/i,
  /\b(want|wanted|going|ready|wish i could) (to )?(die|be dead|not be alive|not wake up)\b/i,
  /\b(don'?t|do not|didn'?t) want to (be alive|live|exist|wake up)( any ?more)?\b/i,
  /\b(better off|wish i (was|were)) dead\b/i,
  /\bsuicid(e|al)\b/i,
  /\bself[- ]harm(ing|ed)?\b/i,
];

export const needsSupport = (text: string): boolean => {
  const plain = text.replaceAll('’', "'");
  return DANGER.some((phrase) => phrase.test(plain));
};
