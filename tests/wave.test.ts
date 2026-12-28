import { describe, expect, test } from 'vitest';
import { addDays } from '../app/src/core/dates.ts';
import { soundOf } from '../app/src/core/feeling.ts';
import { makeGrains, makeLoose, onDisc, project, REACH, scatter } from '../app/src/core/grains.ts';
import type { Entry } from '../app/src/core/journal.ts';
import type { Measure } from '../app/src/core/ratings.ts';
import { change, says, seats, shapeOf, slope, STEPS, valueAt, waveOf } from '../app/src/core/wave.ts';

const FIRST = '2026-01-05';
let made = 0;
const entry = (text: string, date: string): Entry => ({
  id: `w${++made}`, text, date, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z`, questionId: null, tags: [], aiCheck: 'settled',
});
const daily = (...texts: string[]) => texts.map((text, i) => entry(text, addDays(FIRST, i)));
const level = (text: string) => soundOf(text).level;

describe('how a page sounds', () => {
  test.each(['I am so happy and proud.', 'We laughed all evening.', 'It was not bad at all.', 'I feel less stressed.', 'Slept without worry, calm.'])('light: %s', (text) =>
    expect(level(text)).toBeGreaterThan(0.1),
  );
  test.each(['I am exhausted and anxious.', 'Not happy today.', 'Awful. I cried.', 'It was good, but I am very stressed and sad.', 'I couldn’t relax.'])('heavy: %s', (text) =>
    expect(level(text)).toBeLessThan(-0.1),
  );
  test.each(['Walked to the market and bought pears.', 'Good morning, best friend.', 'Slept late, lights on, back to work.', ''])('says nothing: %s', (text) => expect(Math.abs(level(text))).toBeLessThan(0.25));
  test('strong and weak words', () => {
    expect(level('I am very tired.')).toBeLessThan(level('I am tired.'));
    expect(level('I am a bit tired.')).toBeGreaterThan(level('I am tired.'));
    expect(level('I wish I was happy.')).toBeLessThan(level('I was happy.') / 2);
  });
  test('never leaves the scale', () => expect(level('happy '.repeat(500))).toBeLessThanOrEqual(1));
});

describe('the wave', () => {
  const calm = 'Walked to the market.';
  const heavy = 'Exhausted, stressed and sad about the deadline.';
  const wave = waveOf(daily(calm, calm, calm, calm, calm, heavy, calm, calm, calm, calm), addDays(FIRST, 12));

  test('is flat where nothing changes, and high where it does', () => {
    expect(wave.moments.slice(0, 5).every(({ height }) => height === 0)).toBe(true);
    expect(wave.moments[5]!.height).toBe(1);
    expect(wave.peaks[0]).toBe(wave.moments[5]);
    expect(change(wave.peaks[0]!)).toBe('much heavier');
    expect(says(wave.peaks[0]!)).toBe('Much heavier than the week before');
    expect(wave.peaks[0]!.words).toEqual(['exhausted', 'stressed']);
    expect(says(wave.moments[0]!)).toBe('Your first page');
    expect(says(wave.moments[3]!)).toBe('About the same as the week before');
  });

  test('after a pause it is compared with the last days', () => {
    const late = waveOf([...daily(calm, calm, calm), entry(heavy, '2026-03-01')], '2026-03-01');
    expect(says(late.moments[3]!)).toBe('Much heavier than the days before');
  });

  test('stays calm and names nothing with few days', () => {
    const short = waveOf(daily(calm, heavy, calm), '2026-01-07');
    expect(short.calm).toBe(true);
    expect(short.peaks).toEqual([]);
    expect(short.moments.every(({ height }) => height === 0)).toBe(true);
    expect(waveOf([], '2026-01-07').moments).toEqual([]);
  });

  test('ratings count, and high stress is heavy', () => {
    const stress: Measure = { id: 'stress', name: 'Stress', low: 'Calm', high: 'Thin', better: 'low', slot: 1, hidden: false };
    const entries = daily(calm, calm, calm, calm, calm);
    const rated = entries.map(({ date }, i) => ({ measureId: 'stress', date, value: i === 4 ? 10 : 3 }));
    const last = waveOf(entries, '2026-01-09', [stress], rated).moments[4]!;
    expect(last.shift).toBeLessThan(-0.5);
    // No word made that difference, so none is named.
    expect(last.words).toEqual([]);
  });

  test('two pages of a day are one moment, which opens the one that says more', () => {
    const [plain, strong] = [entry(calm, FIRST), entry(heavy, FIRST)];
    const { moments } = waveOf([strong, plain], FIRST);
    expect(moments).toHaveLength(1);
    expect(moments[0]!.main).toBe(strong);
  });

  test('never repeats a word of danger', () => {
    const { moments } = waveOf(daily(calm, calm, calm, calm, 'Hurt, hopeless and tired.'), '2026-01-09');
    expect(moments[4]!.words).toEqual(['tired']);
  });

  test('the shape is highest at the peak and leans the right way', () => {
    const shape = shapeOf(wave);
    const place = shape.places[5]!;
    expect(valueAt(shape.height, place)).toBeGreaterThan(0.95);
    expect(valueAt(shape.lean, place)).toBeLessThan(-0.5);
    expect(valueAt(shape.height, shape.places[1]!)).toBeLessThan(0.05);
    expect(shape.height).toHaveLength(STEPS + 1);
    const all = seats(shape, 2000, 19);
    expect(all.every((seat) => seat.place >= 0 && seat.place <= 1 && Math.abs(seat.row) <= 1)).toBe(true);
    // More grains where it is high.
    const near = (at: number) => all.filter((seat) => Math.abs(seat.place - at) < 0.03).length;
    expect(near(place)).toBeGreaterThan(2 * near(shape.places[1]!));
    expect(slope(0)).toBe(1);
    expect(slope(1)).toBeLessThan(0.05);
  });

  test('ten years of days are quick to read', () => {
    const many = Array.from({ length: 3650 }, (_, i) => entry(i % 9 ? calm : heavy, addDays('2016-01-05', i)));
    const start = performance.now();
    expect(shapeOf(waveOf(many, '2026-01-05')).places).toHaveLength(3650);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe('the grains', () => {
  const camera = { yaw: 0, pitch: 0 };
  const rows = () => {
    const grains = makeGrains(300);
    for (let i = 0; i < 300; i++) grains.at.set([(i % 30) * 10 - 145, Math.floor(i / 30) * 10 - 45, 0], i * 3);
    return grains;
  };
  test('make way for a finger, and flow back', () => {
    const [grains, loose] = [rows(), makeLoose(300)];
    const finger = { x: 0, y: 0, vx: 0, vy: 0, force: 1 };
    for (let i = 0; i < 40; i++) scatter(grains, loose, finger, camera, 1 / 60);
    let far = 0;
    for (let i = 0; i < 300; i++) {
      const [x, y] = [grains.at[i * 3]!, grains.at[i * 3 + 1]!];
      const moved = Math.hypot(loose.off[i * 3]!, loose.off[i * 3 + 1]!);
      if (Math.hypot(x, y) < REACH * 0.5) expect(moved).toBeGreaterThan(3);
      if (Math.hypot(x, y) > REACH) expect(moved).toBe(0);
      far = Math.max(far, moved);
    }
    expect(far).toBeLessThan(200);
    let moving = true;
    for (let i = 0; i < 400 && moving; i++) moving = scatter(grains, loose, { ...finger, force: 0 }, camera, 1 / 60);
    expect(moving).toBe(false);
    expect(loose.off.every((off) => off === 0)).toBe(true);
  });
  test('stay finite when a phone stutters', () => {
    const [grains, loose] = [rows(), makeLoose(300)];
    for (let i = 0; i < 300; i++) scatter(grains, loose, { x: i % 50, y: 0, vx: 4000, vy: -4000, force: 1 }, camera, 0.04);
    expect(loose.off.every(Number.isFinite)).toBe(true);
  });
  test('nearer is larger, and a disc is filled evenly', () => {
    expect(project(10, 0, 100, camera).scale).toBeGreaterThan(project(10, 0, 0, camera).scale);
    const inside = Array.from({ length: 400 }, (_, i) => onDisc(i, 400)).filter(({ x, y }) => Math.hypot(x, y) < Math.SQRT1_2).length;
    expect(inside).toBeCloseTo(200, -1);
  });
});
