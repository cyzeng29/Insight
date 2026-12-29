import { minutesOf, timeOf } from './schedule.ts';

/** The times that something typed can mean, the likely one first: "515p", "17:15", "5:15", "noon". */
export function typedTimes(text: string, after: string | null = null): string[] {
  const plain = text.trim().toLowerCase().replace(/\s+/g, '').replace(/\.(?=m|$)/g, '');
  if (/^noon$/.test(plain)) return ['12:00'];
  if (/^midnight$/.test(plain)) return ['00:00'];
  const found = /^(\d{1,2})(?:[:.h]?(\d{2}))?([ap])?m?$/.exec(plain);
  if (!found || (plain.endsWith('m') && !found[3])) return [];
  const [hour, minute] = [Number(found[1]), Number(found[2] ?? 0)];
  if (hour > 24 || minute > 59 || (hour === 24 && minute > 0)) return [];
  const at = (hours: number) => timeOf(hours * 60 + minute);
  // After noon, or with a zero in front, it can only be meant one way. "0615p" is still the evening.
  if (hour > 12 || hour === 0) return found[3] === 'a' && hour > 12 ? [] : [at(hour)];
  const [morning, evening] = [at(hour % 12), at((hour % 12) + 12)];
  if (found[3]) return [found[3] === 'a' ? morning : evening];
  if (found[1]!.startsWith('0')) return [morning, evening];
  if (after) {
    // An end is the first one after the start.
    const wait = (time: string) => (minutesOf(time) - minutesOf(after) + 1440) % 1440 || 1440;
    return [morning, evening].sort((a, b) => wait(a) - wait(b));
  }
  // Without more, seven to eleven is the morning, and the others are the afternoon.
  return hour >= 7 && hour < 12 ? [morning, evening] : [evening, morning];
}
