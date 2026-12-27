import { useNav } from '../app.ts';
import type { Entry } from '../core/journal.ts';
import { phrase, type Link } from '../core/patterns.ts';
import { TOP } from '../core/ratings.ts';
import { inSentence, oneDecimal } from './series.ts';

const MOST = 5;

/** What the words in the journal tend to go with. Never why. */
export function GoesWith({ links, entries }: { links: Link[]; entries: Entry[] }) {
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
            {links.slice(0, MOST).map((link) => (
              <li key={`${link.theme.id} ${link.measure.id}`}>
                <Sentence link={link} about={phrase(link.theme, entries)} />
                <Pair with={link.withTheme} without={link.without} />
              </li>
            ))}
          </ul>
          <p className="pair-key" aria-hidden="true">
            <span>
              <i className="on" /> days it came up
            </span>
            <span>
              <i /> other days
            </span>
          </p>
          <p className="muted small">These came on the same days. That does not say why.</p>
        </>
      )}
    </section>
  );
}

function Sentence({ link: { theme, measure, withTheme, without, days }, about }: { link: Link; about: string }) {
  const nav = useNav();
  return (
    <p className="question">
      On days you wrote about{' '}
      <button className="word-link" onClick={() => nav.open({ name: 'word', theme: theme.id, measureId: measure.id })}>
        {about}
      </button>
      , your average for {inSentence(measure.name)} was {oneDecimal(withTheme)}. On other days you wrote,{' '}
      {oneDecimal(without)}.{' '}
      <small>
        ({days} {days === 1 ? 'day' : 'days'})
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
