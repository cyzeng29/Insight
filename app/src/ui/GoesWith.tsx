import { useState, type CSSProperties, type ReactNode } from 'react';
import { useNav } from '../app.ts';
import type { Entry } from '../core/journal.ts';
import { phrase, type Link } from '../core/patterns.ts';
import { TOP } from '../core/ratings.ts';
import { oneDecimal } from './series.ts';

/** How many are there before "Show more". */
const FIRST = 3;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** What the words in the journal tend to go with. Never why. */
export function GoesWith({ links, entries }: { links: Link[]; entries: Entry[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? links : links.slice(0, FIRST);
  return (
    <section className="glass box goes-with" aria-labelledby="goes-with">
      <h2 id="goes-with">What goes together</h2>
      {links.length === 0 ? (
        <p className="muted small">Nothing clear yet. This fills in as you write and rate more days.</p>
      ) : (
        <>
          <ul>
            {shown.map((link) => (
              <Pair key={`${link.theme.id} ${link.measure.id}`} link={link} about={phrase(link.theme, entries)} />
            ))}
          </ul>
          {links.length > FIRST && (
            <button className="soft-link" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show ${links.length - FIRST} more`}
            </button>
          )}
          <p className="muted small">Averages of the days you rated. A day with only a plan, or a “no”, is left out. They come together, which does not say why.</p>
        </>
      )}
    </section>
  );
}

/** One sentence, and both averages as bars. */
function Pair({ link, about }: { link: Link; about: string }) {
  const nav = useNav();
  const { theme, measure, withTheme, without, when } = link;
  // The page of a word puts each entry at the number of its own day. For the night after, that would be the wrong one.
  const measureId = when === 'same day' ? measure.id : undefined;
  const after = when === 'same day' ? '' : 'after ';
  return (
    <li>
      <p>
        {measure.name} tends to be {withTheme > without ? 'higher' : 'lower'} {after || 'on '}days you wrote about{' '}
        <button className="word-link" onClick={() => nav.open({ name: 'word', theme: theme.id, measureId })}>
          {about}
        </button>
        .
      </p>
      <Bar value={withTheme} on>
        {after}
        {days(link.days)} about it
      </Bar>
      <Bar value={without}>
        {after}
        {link.otherDays} other days you wrote
      </Bar>
    </li>
  );
}

function Bar({ value, on, children }: { value: number; on?: boolean; children: ReactNode }) {
  return (
    <p className={on ? 'pair-bar is-on' : 'pair-bar'}>
      <span>{children}</span> <b>{oneDecimal(value)}</b>
      <i style={{ '--part': value / TOP } as CSSProperties} />
    </p>
  );
}
