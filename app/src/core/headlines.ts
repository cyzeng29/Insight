/** The sentence at the top of a screen. The accent is set in slanted, colored letters. */
export interface Headline {
  lead: string;
  accent: string;
}

const NUMBERS = ['nothing', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const number = (n: number) => NUMBERS[n] ?? String(n);
/** "once", "twice", "three times". */
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${number(n)} times`);
