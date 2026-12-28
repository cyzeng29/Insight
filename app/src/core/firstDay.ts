/**
 * True once something was written or rated before today. Until then the pictures of many days are not offered,
 * because on a first day they would hold only the answers from the welcome.
 */
export const hasPast = (things: { date: string }[], today: string): boolean => things.some(({ date }) => date < today);
