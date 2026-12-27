import type { Entry } from '../core/journal.ts';
import type { Measure, Rating } from '../core/ratings.ts';

export interface LandscapeProps {
  measures: Measure[];
  ratings: Rating[];
  /** Both included. */
  from: string;
  to: string;
  entries: Entry[];
  onEntry: (entryId: string) => void;
}

/** Lab: ratings as a landscape in 3D that can be turned. */
export function Landscape(_props: LandscapeProps) {
  return null;
}
