import { needsSupport } from './care.ts';
import type { Headline } from './headlines.ts';
import { dayPlan, weekDates, type Kind, type Occurrence } from './schedule.ts';

/**
 * A week that hangs like a mobile: work on one arm and life on the other. Each disc weighs as much as its hours, and
 * the hook sits where the share of life that the user aims for would hang level. Nothing here knows about the screen.
 */

export interface Group {
  key: string;
  kind: Kind;
  title: string;
  minutes: number;
  events: Occurrence[];
  /** How many small groups this one holds, or 0 for a group of its own. */
  others: number;
  /** Only an idea so far. It weighs nothing. */
  idea?: boolean;
}

/** One side shows this many discs. If there are more, the small ones hang as one. */
export const MOST_DISCS = 4;

const nameOf = (title: string) => title.trim().toLocaleLowerCase('en-US');
/** Words of danger are never put on a disc. */
export const discName = (title: string) => (needsSupport(title) ? 'Something else' : title.trim());
export const keyOf = (kind: Kind, title: string) => `${kind}:${nameOf(title)}`;

/** The hours of a week by title, longest first. Counts the same events as `weekTotals`. */
export function groupWeek(all: Occurrence[], monday: string): Group[] {
  const groups = new Map<string, Group>();
  for (const date of weekDates(monday)) {
    for (const block of dayPlan(all, date).blocks) {
      if (block.kind === 'phone' || block.openEnded) continue;
      const title = discName(block.title);
      const key = keyOf(block.kind, title);
      const group = groups.get(key) ?? { key, kind: block.kind, title, minutes: 0, events: [], others: 0 };
      group.minutes += block.end - block.start;
      // What runs past midnight is one event in two pieces.
      if (!group.events.some((one) => one.eventId === block.eventId && one.date === block.date)) {
        group.events.push(all.find((one) => one.eventId === block.eventId && one.date === block.date) ?? block);
      }
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => b.minutes - a.minutes || (a.key < b.key ? -1 : 1));
}

/** Gathers the small ones of one side, so that no more than `most` are left. */
export function gather(groups: Group[], most = MOST_DISCS): Group[] {
  if (groups.length <= most) return groups;
  const small = groups.slice(most - 1);
  const sum = small.reduce((minutes, one) => minutes + one.minutes, 0);
  const events = small.flatMap((one) => one.events).sort((a, b) => (a.date === b.date ? a.start - b.start : a.date < b.date ? -1 : 1));
  const { kind } = groups[0]!;
  return [...groups.slice(0, most - 1), { key: `${kind}/others`, kind, title: `${small.length} others`, minutes: sum, events, others: small.length }];
}

/** The share of life that hangs level. Without a goal it is half. Very uneven goals still leave room for an arm. */
export const levelShare = (goal: number): number => (goal > 0 ? Math.max(0.15, Math.min(0.85, goal / 100)) : 0.5);

export type Lean = Kind | 'level' | 'empty';

/** Closer than this to level reads as level. */
const LEVEL = 0.03;
export function leanOf(work: number, life: number, goal: number): Lean {
  if (work + life === 0) return 'empty';
  const off = life / (work + life) - levelShare(goal);
  return Math.abs(off) <= LEVEL ? 'level' : off < 0 ? 'work' : 'life';
}

/** `weeks`: how far away the week is. This one is 0, the next one is 1. */
export function mobileLine(lean: Lean, weeks: number): Headline {
  const week = weeks === 0 ? 'This week' : weeks === 1 ? 'Next week' : weeks === -1 ? 'Last week' : 'That week';
  if (lean === 'empty') return weeks < 0 ? { lead: 'Nothing was hung', accent: 'on this week.' } : { lead: 'Nothing hangs', accent: 'here yet.' };
  if (lean === 'level') return { lead: week, accent: weeks < 0 ? 'hung level.' : 'hangs level.' };
  return { lead: `${week} ${weeks < 0 ? 'leaned' : 'is leaning'}`, accent: `toward ${lean}.` };
}

const percent = (part: number, whole: number) => Math.round((100 * part) / whole);
const NUMBERS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

/** "Two hours takes life from 15% to 19% of your week." */
export function answerLine(minutes: number, work: number, life: number): string {
  const hours = minutes / 60;
  const long = minutes < 60 ? `${minutes} minutes` : hours === 1 ? 'An hour' : NUMBERS[hours] ? `${NUMBERS[hours]} hours` : `${Math.round(hours * 10) / 10} hours`;
  const [before, after] = [work + life && percent(life, work + life), percent(life + minutes, work + life + minutes)];
  if (work + life === 0) return `${long} would be the first thing on it.`;
  return before === after ? `${long} would leave life at about ${after}% of your week.` : `${long} takes life from ${before}% to ${after}% of your week.`;
}

/* How it is built */

interface Point {
  x: number;
  y: number;
}

/** A disc and its words. */
export interface Disc extends Group {
  r: number;
  /** The title in one or two lines, cut to the room there is. */
  name: string[];
  /** Whether the name fits inside. If not it stands below. */
  inside: boolean;
  /** Half the width of the name below. */
  half: number;
}

/**
 * One stiff piece of wire that turns around its start. An arm has two ends, left and right. A string has one, and
 * may carry a disc in the middle of which it seems to end. Angles are measured from how it is drawn here, and never
 * from the piece above: a string at 0 hangs straight down wherever it hangs.
 */
export interface Link {
  id: string;
  /** What it hangs from. The first one hangs from the hook. */
  parent: number;
  end: 0 | 1;
  ends: Point[];
  /** Where the middle of the disc is. */
  center: Point | null;
  disc: Disc | null;
  /** Minutes at each end, with everything below. */
  weights: number[];
}

export interface Mobile {
  hook: Point;
  links: Link[];
  /** The angle of every link once it is still. */
  rest: number[];
  width: number;
  height: number;
}

/** How the width of a name is measured, which only the screen knows. */
export type Measure = (text: string) => number;
export interface Room {
  width: number;
  height: number;
}

const BIGGEST = 47;
const SMALLEST = 15;
/** Air between two discs, and between a disc and the name below it. */
export const AIR = 8;
export const NAME = { gap: 3, height: 13.5 };
const DROOP = 0.09;
/** The furthest an arm can tip, and how soon it gets there. A bent wire resists more the further it goes. */
const MOST_TIP = 0.7;
const GIVE = 0.13;

export const isArm = (link: Link) => link.ends.length === 2;
const total = (weights: number[]) => weights.reduce((a, b) => a + b, 0);
const span = ({ ends }: Link) => ends[1]!.x - ends[0]!.x;
/** How hard the weights turn an arm, from -1 to 1. */
const leverage = (link: Link) => {
  const all = total(link.weights);
  return all > 0 ? (link.weights[0]! * link.ends[0]!.x + link.weights[1]! * link.ends[1]!.x) / (all * span(link)) : 0;
};
const resistance = (angle: number) => GIVE * Math.tan(Math.max(-1.5, Math.min(1.5, (angle * Math.PI) / 2 / MOST_TIP)));
/** Where the weights and the wire hold each other. */
export const restOf = (link: Link): number => (isArm(link) ? ((2 * MOST_TIP) / Math.PI) * Math.atan(leverage(link) / GIVE) : 0);

export const turn = ({ x, y }: Point, angle: number): Point => {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};
const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });

/** Where every link starts. */
export function startsOf(hook: Point, links: Link[], angles: ArrayLike<number>): Point[] {
  const starts: Point[] = [];
  links.forEach((link, i) => {
    const above = links[link.parent];
    starts[i] = above ? plus(starts[link.parent]!, turn(above.ends[link.end]!, angles[link.parent]!)) : hook;
  });
  return starts;
}
export const centerOf = (link: Link, start: Point, angle: number): Point => plus(start, turn(link.center!, angle));

function shorten(text: string, room: number, measure: Measure): string {
  if (measure(text) <= room) return text;
  let short = text;
  while (short && measure(`${short}…`) > room) short = short.slice(0, -1).trimEnd();
  return short ? `${short}…` : '';
}

/** Two lines at most, broken between words if that is possible. */
function lines(title: string, room: number, measure: Measure): string[] {
  if (measure(title) <= room) return [title];
  const words = title.split(/\s+/);
  let count = words.length;
  while (count > 1 && measure(words.slice(0, count).join(' ')) > room) count--;
  if (count === words.length) count = 1;
  const rest = words.slice(count).join(' ');
  return [shorten(words.slice(0, count).join(' '), room, measure), ...(rest ? [shorten(rest, room, measure)] : [])].filter(Boolean);
}

function makeDisc(group: Group, scale: number, measure: Measure): Disc {
  const r = Math.max(SMALLEST, Math.min(BIGGEST, scale * Math.sqrt(group.minutes)));
  // The name is a little below the middle, where the disc is not at its widest.
  const room = 2 * Math.sqrt(Math.max(0, r * r - 18 * 18)) - 6;
  const inside = !group.idea && r >= 24 && measure(group.title) <= room;
  const name = inside ? [group.title] : lines(group.title, Math.max(62 + 12 * Math.min(1, scale), 2 * r - 8), measure);
  return { ...group, r, name, inside, half: inside ? 0 : Math.max(0, ...name.map(measure)) / 2 };
}
const wide = (disc: Disc) => Math.max(disc.r, disc.half);
const nameHeight = (disc: Disc) => disc.name.length * NAME.height;
const deep = (disc: Disc) => disc.r + (disc.inside ? 0 : NAME.gap + nameHeight(disc));

interface Size {
  scale: number;
  /** How much longer the strings are than they have to be. */
  stretch: number;
}

/** One side: a disc on a string, or an arm with two rows of discs below each other. */
function side(kind: Kind, end: 0 | 1, groups: Group[], { scale, stretch }: Size, hanger: number, measure: Measure): Link[] {
  const discs = groups.map((group) => makeDisc(group, scale, measure));
  const links: Link[] = [];
  const string = (id: string, parent: number, at: 0 | 1, length: number, disc: Disc | null, weight: number): number =>
    links.push({
      id, parent, end: at, disc, weights: [weight],
      center: disc && { x: 0, y: length + disc.r },
      ends: [{ x: 0, y: length + (disc ? 2 * disc.r : 0) }],
    });
  const heavy = (some: Disc[]) => some.reduce((sum, one) => sum + (one.idea ? 0 : one.minutes), 0);
  /** Strings from top to bottom. The parent of the first one is given, counted from the start of this side. */
  const row = (column: Disc[], parent: number, at: 0 | 1, first: number) =>
    column.forEach((disc, i) => {
      const above = column[i - 1];
      const length = above ? deep(above) - above.r + 13 + stretch * 0.4 : first;
      parent = string(disc.key, parent, i === 0 ? at : 0, length, disc, heavy(column.slice(i))) - 1;
    });

  const real = discs.filter(({ idea }) => !idea);
  const ideas = discs.filter(({ idea }) => idea);
  if (real.length < 2) {
    row([...real, ...ideas], -1, end, hanger + 26 + stretch);
    if (links.length === 0) string(`${kind} string`, -1, end, 18, null, 0);
    return links;
  }
  // The longest one hangs on the outside, and the next two on the inside.
  const outer = real.filter((_, i) => i % 4 === 0 || i % 4 === 3);
  const inner = real.filter((_, i) => i % 4 === 1 || i % 4 === 2);
  (outer.length < inner.length ? outer : inner).push(...ideas);
  const columns = end === 0 ? [outer, inner] : [inner, outer];
  const weights = columns.map(heavy);
  const apart = Math.max(...columns[0]!.map(wide)) + Math.max(...columns[1]!.map(wide)) + AIR + 4;
  // It hangs close to where the two rows hold each other, as somebody who bends wire would find it.
  const share = Math.max(0.24, Math.min(0.76, weights[1]! / total(weights)));
  string(`${kind} string`, -1, end, hanger, null, total(weights));
  const lift = DROOP * apart;
  links.push({
    id: `${kind} arm`, parent: 0, end: 0, disc: null, center: null, weights,
    ends: [{ x: -apart * share, y: lift * share * 1.6 }, { x: apart * (1 - share), y: lift * (1 - share) * 1.6 }],
  });
  const long = (column: Disc[]) => (column === outer ? 30 + stretch : 16 + stretch * 0.3);
  row(columns[0]!, 1, 0, long(columns[0]!));
  row(columns[1]!, 1, 1, long(columns[1]!));
  return links;
}

function join(work: Link[], life: Link[], length: number, level: number): Link[] {
  const lift = DROOP * length;
  const weigh = (links: Link[]) => total(links.find(({ parent }) => parent === -1)!.weights);
  const main: Link = {
    id: 'main', parent: -1, end: 0, disc: null, center: null, weights: [weigh(work), weigh(life)],
    ends: [{ x: -length * level, y: lift * level * 1.5 }, { x: length * (1 - level), y: lift * (1 - level) * 1.5 }],
  };
  const shift = (links: Link[], by: number) => links.map((link) => ({ ...link, parent: link.parent === -1 ? 0 : link.parent + by }));
  return [main, ...shift(work, 1), ...shift(life, 1 + work.length)];
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** The room a disc takes with its name. */
const boxOf = (disc: Disc, { x, y }: Point): Box => ({ left: x - wide(disc), right: x + wide(disc), top: y - disc.r, bottom: y + deep(disc) });

/** The curve of an arm: it leaves its hook level, and droops to its ends. */
export const bow = ({ ends }: Link): Point[] => [ends[0]!, { x: ends[0]!.x * 0.5, y: 0 }, { x: 0, y: 0 }, { x: ends[1]!.x * 0.5, y: 0 }, ends[1]!];

function around(hook: Point, links: Link[]) {
  const angles = links.map(restOf);
  const starts = startsOf(hook, links, angles);
  const boxes = links.flatMap((link, i) => (link.disc ? [{ kind: link.disc.kind, ...boxOf(link.disc, centerOf(link, starts[i]!, angles[i]!)) }] : []));
  return { angles, starts, boxes };
}

/** Whether the big arm, once it has tipped, goes through what hangs below it. */
function crosses(links: Link[]): boolean {
  const { angles, boxes } = around({ x: 0, y: 0 }, links);
  const [a, , , , b] = bow(links[0]!).map((point) => turn(point, angles[0]!));
  const height = (x: number) => (x < 0 ? (a!.y * x) / a!.x : (b!.y * x) / b!.x);
  return boxes.some(({ left, right, top }) => [left, right].some((x) => x > a!.x && x < b!.x && top < height(x) + 9));
}

const WALL = 3;
const HOOK = 40;

/** Finds the largest discs with which everything has room, and hangs them up. */
export function buildMobile(groups: Group[], goal: number, { width, height }: Room, measure: Measure): Mobile {
  const level = levelShare(goal);
  const of = (kind: Kind) => [...gather(groups.filter((one) => one.kind === kind && !one.idea)), ...groups.filter((one) => one.kind === kind && one.idea)];
  const longest = Math.max(60, ...groups.map(({ minutes }) => minutes));
  const [work, life] = [of('work'), of('life')];

  const hang = (size: Size): { links: Link[]; box: Box; fits: boolean } => {
    const hangers = { work: 22, life: 22 };
    let links: Link[] = [];
    let box: Box = { left: 0, right: 0, top: 0, bottom: 0 };
    for (let round = 0; round < 24; round++) {
      const sides = [side('work', 0, work, size, hangers.work, measure), side('life', 1, life, size, hangers.life, measure)] as const;
      let length = 150;
      const reach = () => {
        links = join(...sides, length, level);
        const { boxes, starts } = around({ x: 0, y: 0 }, links);
        const [first, second] = [starts[1]!, starts[1 + sides[0].length]!];
        const edge = (kind: Kind, at: Point) => {
          const mine = boxes.filter((one) => one.kind === kind);
          return { left: Math.min(at.x, ...mine.map(({ left }) => left)), right: Math.max(at.x, ...mine.map(({ right }) => right)) };
        };
        const [one, two] = [edge('work', first), edge('life', second)];
        box = {
          left: Math.min(one.left, two.left), right: Math.max(one.right, two.right),
          top: Math.min(first.y, second.y, ...boxes.map(({ top }) => top)), bottom: Math.max(first.y, second.y, ...boxes.map(({ bottom }) => bottom)),
        };
        return { between: two.left - one.right, free: width - 2 * WALL - (box.right - box.left) };
      };
      // First so that the two sides stay clear of each other, then as wide as there is room.
      for (let i = 0; i < 4; i++) length = Math.max(110, length + (AIR + 6 - reach().between) * 1.02);
      for (let i = 0; i < 4; i++) length = Math.min(Math.max(length, 235), length + Math.max(0, reach().free) * 0.98);
      reach();
      if (!crosses(links)) break;
      // Only a longer string takes the light side clear of the arm.
      hangers[restOf(links[0]!) < 0 ? 'life' : 'work'] += 6;
    }
    const lift = Math.max(HOOK, 8 - box.top);
    return { links, box, fits: box.right - box.left <= width - 2 * WALL + 0.5 && lift + box.bottom <= height - 2 };
  };

  let scale = Math.min(3, BIGGEST / Math.sqrt(longest));
  let found = hang({ scale, stretch: 0 });
  while (!found.fits && scale > 0.4) found = hang({ scale: (scale *= 0.95), stretch: 0 });
  // What height is left goes to the strings.
  for (let stretch = 8; stretch <= 72; stretch += 8) {
    const longer = hang({ scale, stretch });
    if (!longer.fits) break;
    found = longer;
  }
  const { links, box } = found;
  const lift = Math.max(HOOK, 8 - box.top);
  const spare = Math.max(0, height - 2 - lift - box.bottom);
  const hook = { x: (width - box.left - box.right) / 2, y: lift + Math.min(30, spare * 0.4) };
  return { hook, links, rest: links.map(restOf), width, height };
}

/* How it moves */

/** One step, in seconds. Always the same, so that it moves alike on every screen. */
export const STEP = 1 / 120;
const GRAVITY = 1250;
/** What the air takes. */
const DRAG = 1.1;
const FASTEST = 9;

export interface Motion {
  angle: Float64Array;
  speed: Float64Array;
  /** Discs pass each other. Only while they change places, or to get out of a tangle. */
  loose: boolean;
  /** How long it has been stuck, in steps. */
  stuck: number;
}
export interface Pull {
  /** The link of the disc. */
  link: number;
  /** Where the finger wants its middle to be. */
  to: Point;
}
/** Air that moves one disc. */
export interface Push {
  link: number;
  x: number;
  y: number;
}

export const still = (angles: ArrayLike<number>): Motion => ({ angle: Float64Array.from(angles), speed: new Float64Array(angles.length), loose: false, stuck: 0 });

/** What the wire itself weighs, next to all that hangs from it. It keeps an empty string from flying off. */
const wireOf = (links: Link[]) => Math.max(1, total(links[0]!.weights)) * 0.012;

/**
 * How the middle of every disc moves when one of the links above it turns. All of the physics follows from this: a
 * link is as slow as what hangs from it is heavy, and whatever moves one disc is felt by all the others.
 */
interface Hold {
  link: number;
  /** From the start of this link to what hangs on it. */
  x: number;
  y: number;
}
function holds(links: Link[], i: number, angle: ArrayLike<number>): Hold[] {
  const list: Hold[] = [];
  let at = links[i]!.center ?? links[i]!.ends[0]!;
  for (let link = i; link >= 0; ) {
    list.push({ link, ...turn(at, angle[link]!) });
    const { parent, end } = links[link]!;
    if (parent < 0) break;
    at = links[parent]!.ends[end]!;
    link = parent;
  }
  return list;
}

/** The weight that every turn has to move, prepared so that `give` can be asked again and again (Cholesky). */
class Weight {
  private readonly n: number;
  private readonly low: Float64Array;
  constructor(n: number, matrix: Float64Array) {
    this.n = n;
    this.low = matrix;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = matrix[i * n + j]!;
        for (let k = 0; k < j; k++) sum -= matrix[i * n + k]! * matrix[j * n + k]!;
        matrix[i * n + j] = i === j ? Math.sqrt(Math.max(sum, 1e-9)) : sum / matrix[j * n + j]!;
      }
    }
  }
  /** How all of it gives way to these forces. */
  give(force: Float64Array): Float64Array {
    const { n, low } = this;
    const out = force.slice();
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < i; k++) out[i]! -= low[i * n + k]! * out[k]!;
      out[i]! /= low[i * n + i]!;
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let k = i + 1; k < n; k++) out[i]! -= low[k * n + i]! * out[k]!;
      out[i]! /= low[i * n + i]!;
    }
    return out;
  }
}

/** What each piece weighs that is not an arm: a disc, or a string with nothing on it. */
const massOf = (link: Link, wire: number) => (link.disc && !link.disc.idea ? link.disc.minutes : 0) + wire;

function weigh(links: Link[], angle: ArrayLike<number>, wire: number): { weight: Float64Array; bodies: { i: number; mass: number; holds: Hold[] }[] } {
  const n = links.length;
  const weight = new Float64Array(n * n);
  const bodies = links.flatMap((link, i) => (isArm(link) ? [] : [{ i, mass: massOf(link, wire), holds: holds(links, i, angle) }]));
  for (const { mass, holds: list } of bodies) {
    for (const a of list) for (const b of list) weight[a.link * n + b.link]! += mass * (a.x * b.x + a.y * b.y);
  }
  links.forEach((link, i) => {
    if (isArm(link)) weight[i * n + i]! += (0.1 * total(link.weights) + wire) * span(link) ** 2;
  });
  return { weight, bodies };
}

/** Moves everything by one step. */
export function stepMobile(mobile: Mobile, motion: Motion, pull: Pull | null = null, pushes: Push[] = []): void {
  const { hook, links, width } = mobile;
  const { angle, speed } = motion;
  const wire = wireOf(links);
  const { weight, bodies } = weigh(links, angle, wire);
  const force = new Float64Array(links.length);
  const add = (list: Hold[], x: number, y: number) => {
    for (const hold of list) force[hold.link]! += y * hold.x - x * hold.y;
  };

  for (const { mass, holds: list } of bodies) {
    // What goes round pulls outward.
    let [x, y] = [0, 0];
    for (const hold of list) {
      x += mass * hold.x * speed[hold.link]! ** 2;
      y += mass * hold.y * speed[hold.link]! ** 2;
    }
    add(list, x, y);
    // Gravity turns the strings here, and the arms below.
    for (const hold of list) if (!isArm(links[hold.link]!)) force[hold.link]! += mass * GRAVITY * hold.x;
  }
  links.forEach((link, i) => {
    if (isArm(link)) force[i]! += GRAVITY * (total(link.weights) + wire) * span(link) * (leverage(link) - resistance(angle[i]!));
  });
  if (pull) {
    // The hand is strong, but a heavy disc still comes after it slowly.
    const link = links[pull.link]!;
    const now = centerOf(link, startsOf(hook, links, angle)[pull.link]!, angle[pull.link]!);
    const [dx, dy] = [pull.to.x - now.x, pull.to.y - now.y];
    const far = Math.hypot(dx, dy) || 1;
    const own = link.weights[0]! + 4 * wire;
    const hard = Math.min((own * GRAVITY * far) / 17, GRAVITY * (own * 3 + 18 * wire));
    add(bodies.find(({ i }) => i === pull.link)!.holds, (hard * dx) / far, (hard * dy) / far);
  }
  for (const { link, x, y } of pushes) {
    const body = bodies.find(({ i }) => i === link)!;
    add(body.holds, x * body.mass, y * body.mass);
  }

  const heavy = new Weight(links.length, weight);
  const faster = heavy.give(force);
  for (let i = 0; i < links.length; i++) {
    const held = pull?.link === i ? 8 : 0;
    speed[i] = clamp((speed[i]! + faster[i]! * STEP) * Math.exp(-STEP * (DRAG + held)), FASTEST);
    angle[i]! += speed[i]! * STEP;
    const most = isArm(links[i]!) ? MOST_TIP * 0.94 : 1.35;
    if (Math.abs(angle[i]!) > most) {
      angle[i] = Math.sign(angle[i]!) * most;
      speed[i] = 0;
    }
  }
  // Two discs can end up on the wrong side of each other. Then nothing moves, and nothing is where it belongs.
  const { speed: fast, away } = unrest(mobile, motion);
  motion.stuck = !pull && fast < 30 && away > 14 ? motion.stuck + 1 : 0;
  if (motion.stuck > 40) motion.loose = true;
  else if (motion.loose && away < 4) motion.loose = false;
  if (!motion.loose) keepApart(hook, links, width, motion, heavy);
}
const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));

export interface Clash {
  /** From the first one to the second one. */
  x: number;
  y: number;
  deep: number;
}
/** How far two discs, or the name of one of them, are inside each other. `air` counts as part of them. */
export function clash(a: Disc, at: Point, b: Disc, to: Point, air: number): Clash | null {
  let worst: Clash | null = null;
  const found = (x: number, y: number, deep: number) => {
    if (deep > 0 && (!worst || deep > worst.deep)) worst = { x, y, deep };
  };
  const far = Math.hypot(to.x - at.x, to.y - at.y) || 1;
  found((to.x - at.x) / far, (to.y - at.y) / far, a.r + b.r + air - far);
  const nameAt = (disc: Disc, { x, y }: Point) => ({ x, y: y + disc.r + NAME.gap + nameHeight(disc) / 2 });
  const onName = (disc: Disc, center: Point, other: Disc, middle: Point, way: 1 | -1) => {
    if (other.inside || !other.half) return;
    const name = nameAt(other, middle);
    const near = { x: name.x + clamp(center.x - name.x, other.half), y: name.y + clamp(center.y - name.y, nameHeight(other) / 2) };
    const [x, y] = [near.x - center.x, near.y - center.y];
    const gap = Math.hypot(x, y);
    if (gap > 0.01) found((way * x) / gap, (way * y) / gap, disc.r + air / 2 - gap);
  };
  onName(a, at, b, to, 1);
  onName(b, to, a, at, -1);
  if (!a.inside && !b.inside && a.half && b.half) {
    const [one, two] = [nameAt(a, at), nameAt(b, to)];
    const across = a.half + b.half + air / 2 - Math.abs(two.x - one.x);
    const down = (nameHeight(a) + nameHeight(b)) / 2 - Math.abs(two.y - one.y);
    if (across > 0 && down > 0) across < down * 3 ? found(Math.sign(two.x - one.x) || 1, 0, across) : found(0, Math.sign(two.y - one.y) || 1, down);
  }
  return worst;
}

/** Discs that would touch turn each other away, and nothing leaves the picture at the sides. */
function keepApart(hook: Point, links: Link[], width: number, { angle, speed }: Motion, heavy: Weight): void {
  const discs = links.flatMap((link, i) => (link.disc ? [i] : []));
  let starts = startsOf(hook, links, angle);
  let clear = true;
  /** Turns the links so that b goes along (x, y) by `deep`, and a the other way. */
  const part = (a: number | null, b: number, x: number, y: number, deep: number) => {
    const way = new Float64Array(links.length);
    for (const hold of holds(links, b, angle)) way[hold.link]! += y * hold.x - x * hold.y;
    if (a !== null) for (const hold of holds(links, a, angle)) way[hold.link]! -= y * hold.x - x * hold.y;
    const give = heavy.give(way);
    let [all, closing] = [0, 0];
    way.forEach((one, i) => {
      all += one * give[i]!;
      closing += one * speed[i]!;
    });
    if (all < 1e-9) return;
    give.forEach((one, i) => {
      angle[i]! += clamp((one * deep) / all, 0.15);
      // They touch softly, and do not bounce much.
      if (closing < 0) speed[i]! -= (one * closing * 1.15) / all;
    });
    starts = startsOf(hook, links, angle);
    clear = false;
  };
  const center = (i: number) => centerOf(links[i]!, starts[i]!, angle[i]!);
  for (let round = 0; round < 14; round++) {
    clear = true;
    discs.forEach((a, n) => {
      for (const b of discs.slice(n + 1)) {
        const hit = clash(links[a]!.disc!, center(a), links[b]!.disc!, center(b), 2);
        if (hit) part(a, b, hit.x, hit.y, hit.deep + 0.05);
      }
      const { r } = links[a]!.disc!;
      const { x } = center(a);
      if (x < r) part(null, a, 1, 0, r - x + 0.05);
      else if (x > width - r) part(null, a, -1, 0, x - width + r + 0.05);
    });
    if (clear) return;
  }
}

/** How fast the quickest end moves, in units a second, and how far the furthest one is from where it will rest. */
export function unrest({ links, rest }: Mobile, { angle, speed }: Motion): { speed: number; away: number } {
  let [fast, away] = [0, 0];
  links.forEach((link, i) => {
    const long = Math.max(...link.ends.map(({ x, y }) => Math.hypot(x, y)));
    fast = Math.max(fast, Math.abs(speed[i]!) * long);
    away = Math.max(away, Math.abs(angle[i]! - rest[i]!) * long);
  });
  return { speed: fast, away };
}

/** The energy it has left: of its movement, and of how far each piece is from where it rests. */
export function energy({ links, rest }: Mobile, { angle, speed }: Motion): number {
  const n = links.length;
  const wire = wireOf(links);
  const { weight, bodies } = weigh(links, angle, wire);
  let sum = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += (speed[i]! * weight[i * n + j]! * speed[j]!) / 2;
  // How high the strings have lifted what they carry.
  for (const { mass, holds: list } of bodies) {
    for (const { link, x, y } of list) if (!isArm(links[link]!)) sum += mass * GRAVITY * (Math.hypot(x, y) - y);
  }
  links.forEach((link, i) => {
    if (!isArm(link)) return;
    // The work it took to bend the arm away from its rest.
    const steps = 24;
    const by = (angle[i]! - rest[i]!) / steps;
    for (let k = 0; k < steps; k++) sum += GRAVITY * (total(link.weights) + wire) * span(link) * by * (resistance(rest[i]! + (k + 0.5) * by) - leverage(link));
  });
  return sum;
}
