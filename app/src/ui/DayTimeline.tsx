import { type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { columnsOf, placeOf, samePlace, shiftTo, STEP, stretchTo, type Column, type Place } from '../core/carry.ts';
import { addDays, formatDate } from '../core/dates.ts';
import type { DayPlan, Kind, Occurrence, Span } from '../core/schedule.ts';
import type { Suggestion } from '../core/suggest.ts';
import { clockTime, formatBlock, formatSpan, formatTime, shortSpan } from '../core/words.ts';
import { KIND_NAMES } from './DayList.tsx';
import { PlusIcon } from './icons.tsx';
import type { Carried } from './useCarry.ts';

interface Props {
  plan: DayPlan;
  date: string;
  hours: Span;
  /** Minutes after midnight, if this is today. */
  now: number | null;
  /** The longest free time ahead. */
  free: Span | null;
  idea: Suggestion | null;
  /** Ids of events that were just planned from a sentence. */
  newEvents: string[];
  timeline: RefObject<HTMLDivElement | null>;
  /** What belongs to this day, and moves away with it. */
  layer: RefObject<HTMLDivElement | null>;
  float: RefObject<HTMLDivElement | null>;
  carried: Carried | null;
  /** What the arrow keys are moving, or what waits for an answer. */
  draft: { one: Occurrence; to: Place } | null;
  /** The start of a swipe to another day. */
  onSwipe: (event: PointerEvent) => void;
  onPress: (event: PointerEvent, one: Occurrence, how: Carried['how']) => void;
  onKeys: (one: Occurrence, to: Place) => void;
  onKeysEnd: (kept: boolean) => void;
  onOpen: (one: Occurrence) => void;
  onPhone: () => void;
  onAdd: (start: number, kind: Kind) => void;
  onIdea: (idea: Suggestion) => void;
}

/** How many whole lines of a title fit into an event, in the sizes of week.css. */
const linesIn = (minutes: number, line = 1.016) => Math.max(1, Math.floor(((minutes / 60) * 3.25 - 0.94) / line));

const isPiece = (one: Occurrence, date: string) => one.date !== date;

/** The day on a true scale: an hour is an hour high. Time runs down the middle, with work on the left and life on the right. */
export function DayTimeline(props: Props) {
  const { plan, date, hours, now, free, idea, newEvents, timeline, layer, float, carried, draft } = props;
  const { onSwipe, onPress, onKeys, onKeysEnd, onOpen, onPhone, onAdd, onIdea } = props;
  const top = (minutes: number) => `calc(${(minutes - hours.start) / 60} * var(--hour))`;
  const tall = (minutes: number) => `calc(${minutes / 60} * var(--hour))`;
  const side = (kind: Occurrence['kind']) => (kind === 'life' ? 'life' : 'work');
  const columns = new Map<Occurrence, Column>();
  for (const kind of ['work', 'life']) {
    const blocks = plan.blocks.filter((one) => side(one.kind) === kind);
    columnsOf(blocks).forEach((column, i) => columns.set(blocks[i]!, column));
  }

  const live = carried?.to ?? draft?.to ?? null;
  const here = live && live.date === date && !carried?.over ? live : null;
  const near = (minutes: number, other: number | null | undefined, by = 22) => other != null && Math.abs(minutes - other) < by;
  const marks = here ? [here.start, ...(here.end - here.start >= 30 && here.end <= hours.end ? [here.end] : [])] : [];

  /** The one that the arrow keys move, which can stand beside another date of the same repeat. */
  const isDraft = (one: Occurrence) =>
    !!draft && one.eventId === draft.one.eventId && one.date === draft.to.date && one.start === draft.to.start;

  function addAt(event: MouseEvent, kind: Kind) {
    const lane = event.currentTarget.getBoundingClientRect();
    const minutes = hours.start + ((event.clientY - lane.top) / lane.height) * (hours.end - hours.start);
    onAdd(Math.min(23.5 * 60, Math.max(0, Math.floor(minutes / 30) * 30)), kind);
  }

  function keys(event: KeyboardEvent, one: Occurrence) {
    const mine = isDraft(one) ? draft : null;
    const from = mine?.one ?? one;
    const at = mine?.to ?? placeOf(one);
    const moves: Record<string, () => Place> = {
      ArrowUp: () => (event.shiftKey ? stretchTo(at, at.end - STEP) : shiftTo(at, at.start - STEP)),
      ArrowDown: () => (event.shiftKey ? stretchTo(at, at.end + STEP) : shiftTo(at, at.start + STEP)),
      ArrowLeft: () => (event.shiftKey ? { ...at, date: addDays(at.date, -1) } : { ...at, kind: 'work' as const }),
      ArrowRight: () => (event.shiftKey ? { ...at, date: addDays(at.date, 1) } : { ...at, kind: 'life' as const }),
    };
    const next = moves[event.key]?.();
    if (next) {
      event.preventDefault();
      if (!samePlace(next, at)) onKeys(from, next);
    } else if (mine && (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape')) {
      event.preventDefault();
      onKeysEnd(event.key !== 'Escape');
    }
  }

  const card = (one: Occurrence) => {
    const { at, of } = columns.get(one) ?? { at: 0, of: 1 };
    const kind = side(one.kind);
    const phone = one.kind === 'phone';
    const piece = isPiece(one, date);
    const isNew = newEvents.includes(one.eventId);
    const length = one.end - one.start;
    const label = `${one.title}, ${formatBlock(one)}, ${KIND_NAMES[one.kind]}${isNew ? ', new' : ''}`;
    const lifted = carried?.one.eventId === one.eventId && carried.one.date === one.date;
    const style = { top: top(one.start), height: tall(length), '--at': at, '--of': of, '--lines': linesIn(length, of > 2 ? 0.7875 : of > 1 ? 0.9375 : undefined) } as CSSProperties;
    return (
      <button
        key={`${one.eventId} ${isDraft(one) ? draft!.one.date : one.date}`}
        data-event={one.eventId}
        className={`event ${phone ? 'phone' : kind}${length < 45 ? ' is-short' : ''}${of > 1 ? ' is-narrow' : ''}${of > 2 ? ' is-slim' : ''}${isNew ? ' is-new' : ''}${lifted && carried.how === 'move' ? ' is-away' : ''}${lifted && carried.how === 'size' ? ' is-held' : ''}`}
        style={style}
        aria-label={label}
        aria-describedby={phone || piece ? undefined : 'carry-hint'}
        onPointerDown={phone || piece ? undefined : (event) => onPress(event, one, 'move')}
        onKeyDown={phone || piece ? undefined : (event) => keys(event, one)}
        onBlur={() => isDraft(one) && onKeysEnd(true)}
        onClick={() => (phone ? onPhone() : onOpen(one))}
      >
        <span className="event-title">{one.title}</span>
        <span className="event-more">
          {phone ? 'iPhone, read only' : isNew ? 'new' : one.openEnded ? 'no end time' : formatSpan((one.realEnd ?? one.end) - one.start)}
        </span>
        {!phone && !piece && one.realEnd === undefined && <span className="event-grip" onPointerDown={(event) => onPress(event, one, 'size')} />}
      </button>
    );
  };

  /** Carried to another day that opened meanwhile. It stays in the page, unseen: a finger that began on it must not lose it. */
  const guest = carried && !plan.blocks.some((one) => one.eventId === carried.one.eventId && one.date === carried.one.date) ? carried.one : null;
  const inside = free && idea && idea.start >= free.start && idea.end <= free.end;
  const rest = inside ? (idea.start - free.start >= free.end - idea.end ? { start: free.start, end: idea.start } : { start: idea.end, end: free.end }) : free;
  return (
    <div className={`day-lanes${carried || draft ? ' is-carrying' : ''}`} onPointerDownCapture={onSwipe}>
      <p className="eyebrow work">Work</p>
      <p className="eyebrow life">Life</p>
      <div ref={timeline} className="day-scale" style={{ height: tall(hours.end - hours.start) }}>
        {(['work', 'life'] as const).map((kind) => (
          <div key={kind} className={`lane ${kind}${here?.kind === kind ? ' is-aim' : ''}`} onClick={(event) => addAt(event, kind)} />
        ))}
        {Array.from({ length: (hours.end - hours.start) / 60 + 1 }, (_, i) => hours.start + i * 60).map((minutes) => (
          <span
            key={minutes}
            className={`hour${near(minutes, now) || marks.some((mark) => near(minutes, mark)) ? ' is-gone' : ''}`}
            style={{ top: top(minutes) }}
            aria-hidden="true"
          >
            {hourName(minutes)}
          </span>
        ))}
        <div ref={layer} className="day-layer">
          {free && rest && (
            <div className="free-time" style={{ top: top(free.start), height: tall(free.end - free.start) }}>
              <p style={{ top: tall(rest.start - free.start), height: tall(rest.end - rest.start) }}>{shortSpan(free.end - free.start)} free</p>
            </div>
          )}
          {idea && (
            <button
              className="event life idea"
              style={{ top: top(idea.start), height: tall(idea.end - idea.start), '--at': 0, '--of': 1, '--lines': linesIn(idea.end - idea.start) } as CSSProperties}
              aria-label={`Add ${idea.item.title} at ${formatTime(idea.start)}`}
              onClick={() => onIdea(idea)}
            >
              <span className="event-title">{idea.item.title}</span>
              <PlusIcon />
            </button>
          )}
          {[...plan.blocks, ...(guest ? [guest] : [])].map(card)}
        </div>
        {now !== null && now >= hours.start && now <= hours.end && (
          <div className="now-line" style={{ top: top(now) }} aria-hidden="true">
            <span className={marks.some((mark) => near(now, mark)) ? 'is-gone' : undefined}>{clockTime(now)}</span>
          </div>
        )}
        {here && carried?.how === 'move' && (
          <div className={`event landing ${here.kind}`} style={{ top: top(here.start), height: tall(here.end - here.start), '--at': 0, '--of': 1 } as CSSProperties} />
        )}
        {marks.map((mark, i) => (
          <span key={i} className={`mark ${here!.kind}`} style={{ top: top(mark) }} aria-hidden="true">
            {clockTime(mark)}
          </span>
        ))}
        {carried?.how === 'move' && (
          <div
            ref={float}
            className={`event is-float ${carried.to.kind}${carried.over ? ' is-over' : ''}${carried.to.end - carried.to.start < 45 ? ' is-short' : ''}`}
            style={{ height: tall(Math.min(carried.from.end, hours.end) - carried.from.start), '--at': 0, '--of': 1, '--lines': carried.over ? 1 : linesIn(carried.from.end - carried.from.start) } as CSSProperties}
            aria-hidden="true"
          >
            <i />
            <span className="event-title">{carried.one.title}</span>
            <span className="event-more">{carried.one.openEnded ? 'no end time' : formatSpan(carried.from.end - carried.from.start)}</span>
          </div>
        )}
      </div>
      <p id="carry-hint" hidden>
        Up and down move it by 15 minutes, left and right between work and life. With Shift, they change its length and its day. Enter saves.
      </p>
      <p className="hidden" role="status">
        {draft && `${formatTime(draft.to.start)}${draft.to.openEnded ? '' : ` to ${formatTime(draft.to.end)}`}, ${KIND_NAMES[draft.to.kind]}, ${formatDate(draft.to.date, { weekday: 'long' })}`}
      </p>
    </div>
  );
}

const hourName = (minutes: number) => {
  const hour = Math.floor(minutes / 60) % 24;
  return hour === 12 ? 'noon' : `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
};
