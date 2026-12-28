import type { CSSProperties } from 'react';
import type { LifeItem } from '../core/life.ts';
import { CAIRN, cairnStones, SHELF, shelfBooks, TRACK, trackCount, trackLaps, trackLength, trackPath } from '../core/objects.ts';

/** A resolution as a thing. `added` says that something was just counted, so that it comes in with a move. */
interface Props {
  item: LifeItem;
  today: string;
  added: boolean;
}

const LANE = trackPath();
const ROUND = trackLength();

/** Eight weeks, once round from the finish line. Each time fills a stretch of the lane. */
export function Track({ item, today, added }: Props) {
  const laps = trackLaps(item, today);
  const { done, of, weeks } = trackCount(item, today);
  const newest = laps.findLastIndex((lap) => lap.full > 0);
  const { width, height, band } = TRACK;
  const end = laps[newest] && laps[newest].from + laps[newest].length * laps[newest].full;
  return (
    <span className="track">
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {laps.map((lap, i) => (
          <g key={i} strokeWidth={band - (lap.before ? 14 : 2)}>
            <path className={lap.before ? 'lap is-before' : lap.thisWeek ? 'lap is-now' : 'lap'} d={LANE} strokeDasharray={`${lap.length} ${ROUND}`} strokeDashoffset={-lap.from} />
            {lap.full > 0 && (
              <path
                className={i === newest && added ? 'lap is-full is-new' : 'lap is-full'}
                d={LANE}
                style={{ '--long': lap.length * lap.full } as CSSProperties}
                strokeDasharray={`${lap.length * lap.full} ${ROUND}`}
                strokeDashoffset={-lap.from}
              />
            )}
          </g>
        ))}
        <path className="track-line" d={`M${width / 2} 0V${band}`} />
        {added && end !== undefined && <circle className="runner" r="5" style={{ offsetPath: `path('${LANE}')`, '--end': `${(end / ROUND) * 100}%` } as CSSProperties} />}
      </svg>
      <span className="track-words" aria-hidden="true">
        <b>
          {done} of {of}
        </b>
        <span className="life small">{weeks === 1 ? 'this week' : `in ${weeks} weeks`}</span>
      </span>
    </span>
  );
}

/** Books for what is done, the newest one leaning, and gaps for the ones to come. */
export function Shelf({ item, added }: Props) {
  const books = shelfBooks(item);
  const rows = (books.at(-1)?.row ?? 0) + 1;
  const newest = books.findLastIndex(({ done }) => done);
  return (
    <svg className="bookshelf" viewBox={`0 0 ${SHELF.width} ${rows * (SHELF.height + 8)}`} aria-hidden="true">
      {books.map((book, i) => {
        const place = `translate(${book.x}px, ${book.row * (SHELF.height + 8) + SHELF.height}px) rotate(${-book.lean}deg)`;
        return (
          <g key={i} style={{ transform: place }}>
            {book.done ? (
              <g className={i === newest && added ? 'book is-new' : 'book'} data-cover={book.cover}>
                <rect y={-book.height} width={book.width} height={book.height} rx="1.8" />
                <path d={`M4 ${-book.height + 13}H${book.width - 4}M4 -13H${book.width - 4}${book.width > 24 ? `M4 ${-book.height + 18}H${book.width - 4}` : ''}`} />
              </g>
            ) : (
              <rect className="book-gap" x="1.5" y={-book.height + 1} width={book.width - 3} height={book.height - 1} rx="1.8" />
            )}
          </g>
        );
      })}
      {Array.from({ length: rows }, (_, row) => (
        <rect key={row} className="board" y={row * (SHELF.height + 8) + SHELF.height} width={SHELF.width} height="4.5" rx="1" />
      ))}
    </svg>
  );
}

/** Stones piled along a path, and the outlines of those to come. */
export function Cairn({ item, added }: Props) {
  const { stones } = cairnStones(item);
  const newest = stones.findLastIndex(({ full }) => full > 0);
  const top = Math.max(...stones.map(({ up, height }) => up + height / 2));
  return (
    <svg className="cairn" viewBox={`0 ${CAIRN.height - top - 14} ${CAIRN.width} ${top + 18}`} aria-hidden="true">
      <path className="ground" d={`M6 ${CAIRN.height}Q${CAIRN.width / 2} ${CAIRN.height - 3} ${CAIRN.width - 6} ${CAIRN.height}`} />
      {stones.map((stone, i) => (
        <g key={i} transform={`translate(${stone.x} ${CAIRN.height - 1 - stone.up}) rotate(${stone.turn})`}>
          {stone.full < 1 && <path className="stone-gap" d={stone.path} />}
          {stone.full > 0 && (
            <g className={i === newest && added ? 'stone is-new' : 'stone'} data-tone={stone.tone}>
              <g transform={stone.full < 1 ? partly(stone.full, stone.height) : undefined}>
              <path d={stone.path} />
              {stone.vein && <path className="stone-vein" d={stone.vein} />}
              <path className="stone-light" d={`M${-stone.width * 0.3} ${-stone.height * 0.32}Q${-stone.width * 0.1} ${-stone.height * 0.44} ${stone.width * 0.16} ${-stone.height * 0.38}`} />
              </g>
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}

/** A smaller stone on the same spot, which grows into its outline. */
const partly = (full: number, height: number) => {
  const size = 0.25 + 0.7 * Math.sqrt(full);
  return `translate(0 ${((1 - size) * height) / 2}) scale(${size})`;
};
