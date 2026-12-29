/** Local calendar dates, written as YYYY-MM-DD. */

export type Clock = () => Date;

const pad = (n: number) => String(n).padStart(2, '0');

export const localDate = (at: Date): string => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

/** Noon avoids the hours that go missing when clocks change. */
export function toDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year!, month! - 1, day!, 12);
}

export function addDays(date: string, days: number): string {
  const at = toDate(date);
  at.setDate(at.getDate() + days);
  return localDate(at);
}

/** Counts days on the calendar. A day of 23 or 25 hours is one day. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);

export const formatDate = (date: string, options: Intl.DateTimeFormatOptions): string =>
  toDate(date).toLocaleDateString('en-US', options);

export function greeting(at: Date): string {
  const hour = at.getHours();
  // After midnight it is neither the evening before nor a new morning.
  if (hour < 5) return 'Hello';
  if (hour < 12) return 'Morning';
  return hour < 18 ? 'Afternoon' : 'Evening';
}

/** True for a real date written as YYYY-MM-DD. */
export const isDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && localDate(toDate(value)) === value;
