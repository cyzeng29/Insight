import { useState } from 'react';
import { useNav } from '../app.ts';
import type { Entry } from '../core/journal.ts';
import { phrase, type Link } from '../core/patterns.ts';
import { TOP } from '../core/ratings.ts';
import { inSentence, oneDecimal } from './series.ts';

/** How many are there before "Show more". */
const FIRST = 3;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** What the words in the journal tend to go with. Never why. */
export function GoesWith({ links, entries }: { links: Link[]; entries: Entry[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? links : links.slice(0, FIRST);
  return (
    <section className="paper taped goes-with" aria-labelledby="goes-with">
      <h2 id="goes-with" className="eyebrow">
        What tends to go together
      </h2>
      {links.length === 0 ? (
        <p className="question">Nothing clear yet. This page fills in as you write and rate more days.</p>
      ) : (
        <>
          <ul>
            {shown.map((link) => (
              <li key={`${link.theme.id} ${link.measure.id}`}>
                <Sentence link={link} about={phrase(link.theme, entries)} />
                <Pair with={link.withTheme} without={link.without} />
              </li>
            ))}
          </ul>
          {links.length > FIRST && (
            <button className="soft-link" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show ${links.length - FIRST} more`}
            </button>
          )}
          <p className="pair-key" aria-hidden="true">
            <span>
              <i className="on" /> days you wrote about it
            </span>
            <span>
              <i /> other days you wrote
            </span>
          </p>
          <p className="muted small">They tend to come together. That does not say why.</p>
        </>
      )}
    </section>
  );
}

function Sentence({ link, about }: { link: Link; about: string }) {
  const nav = useNav();
  const { theme, measure, withTheme, without, when } = link;
  // The page of a word puts each entry at the number of its own day. For the night after, that would be the wrong one.
  const measureId = when === 'same day' ? measure.id : undefined;
  return (
    <p className="question">
      {when === 'same day' ? 'On' : 'After'} days you wrote about{' '}
      <button className="word-link" onClick={() => nav.open({ name: 'word', theme: theme.id, measureId })}>
        {about}
      </button>
      , your average for {inSentence(measure.name)} was {oneDecimal(withTheme)}. {when === 'same day' ? 'On' : 'After'} other days you wrote,{' '}
      {oneDecimal(without)}.{' '}
      <small>
        ({days(link.days)}, and {days(link.otherDays)} without)
      </small>
    </p>
  );
}

/** Both averages on a line from 0 to 10. The full dot is the days with the theme. */
function Pair({ with: on, without }: { with: number; without: number }) {
  const x = (value: number) => 6 + (value / TOP) * 288;
  return (
    <svg className="pair-mark" viewBox="0 0 300 14" aria-hidden="true">
      <path d="M 6 7 H 294 M 6 4 V 10 M 150 5 V 9 M 294 4 V 10" className="pair-line" />
      <path d={`M ${x(on)} 7 H ${x(without)}`} className="pair-between" />
      <circle cx={x(without)} cy="7" r="4" className="pair-off" />
      <circle cx={x(on)} cy="7" r="5" className="pair-on" />
    </svg>
  );
}
