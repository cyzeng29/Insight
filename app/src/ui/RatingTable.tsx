import { formatDate } from '../core/dates.ts';
import type { Measure } from '../core/ratings.ts';
import { color } from './Flower.tsx';

interface Props {
  measures: Measure[];
  dates: string[];
  numbers: Map<string, Map<string, number>>;
}

/** The same numbers as the lines, newest first. Days without any are left out. */
export function RatingTable({ measures, dates, numbers }: Props) {
  const rated = dates.filter((date) => measures.some(({ id }) => numbers.get(id)?.has(date))).reverse();
  return (
    <div className="rating-table" tabIndex={0} role="region" aria-label="Ratings by day">
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {measures.map((measure) => (
              <th key={measure.id} scope="col">
                <i className="spot" style={{ background: color(measure) }} />
                {measure.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rated.map((date) => (
            <tr key={date}>
              <th scope="row">{formatDate(date, { month: 'short', day: 'numeric' })}</th>
              {measures.map(({ id }) => (
                <td key={id}>
                  {numbers.get(id)?.get(date) ?? (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="hidden">not rated</span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
