import type { Entry } from './journal.ts';
import type { Measure, Rating } from './ratings.ts';

/** Finding what comes back in the journal, and what it goes with. All of it happens on the phone. */

/** Something the user keeps writing about. */
export interface Theme {
  /** Stays the same for the same word, such as "run" for "ran" and "running". */
  id: string;
  /** As the user mostly writes it. */
  label: string;
  /** Oldest first. */
  entryIds: string[];
}

/** How a measure differs between days with a theme and the other rated days. */
export interface Link {
  theme: Theme;
  measure: Measure;
  /** The average on days with the theme, and on the others. */
  withTheme: number;
  without: number;
  /** How many rated days each average rests on. */
  days: number;
  otherDays: number;
}

/** The themes of these entries, most written about first. Entries flagged for care are left out. */
export function themes(_entries: Entry[], _most = 12): Theme[] {
  return [];
}

/** Differences large and steady enough to mention, clearest first. */
export function links(_entries: Entry[], _measures: Measure[], _ratings: Rating[]): Link[] {
  return [];
}

/** The average of the days around each date, so that a line shows the drift. Null where too little was rated. */
export function smooth(_dates: string[], _byDate: Map<string, number>, _span = 7): (number | null)[] {
  return [];
}
