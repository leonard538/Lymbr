// Dates by timezone (rules.md section 2: local_date and timezone as logged).
// Local dates are plain `YYYY-MM-DD` strings.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

function parts(instant: Date, timeZone: string): Record<string, number> {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(instant)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The calendar date of `instant` in `timeZone`. */
export function localDate(instant: Date, timeZone: string): string {
  const p = parts(instant, timeZone);
  return `${p.year}-${pad(p.month!)}-${pad(p.day!)}`;
}

/** `HH:MM` of `instant` in `timeZone`. */
export function localTime(instant: Date, timeZone: string): string {
  const p = parts(instant, timeZone);
  return `${pad(p.hour!)}:${pad(p.minute!)}`;
}

export function isValidLocalDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function isValidTime(value: string): boolean {
  return TIME_RE.test(value);
}

function splitDate(value: string): [number, number, number] {
  if (!isValidLocalDate(value)) throw new Error(`Invalid date: ${value}`);
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return [y, m, d];
}

export function addDays(value: string, days: number): string {
  const [y, m, d] = splitDate(value);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(value: string): number {
  const [y, m, d] = splitDate(value);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function offsetMs(instantMs: number, timeZone: string): number {
  const p = parts(new Date(instantMs), timeZone);
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * The instant at which the wall clock in `timeZone` shows `date` `time`.
 * Used for back-dated sessions. Handles DST by re-checking the offset.
 */
export function zonedTimeToInstant(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = splitDate(date);
  const t = TIME_RE.exec(time);
  if (!t) throw new Error(`Invalid time: ${time}`);
  const guess = Date.UTC(y, m - 1, d, Number(t[1]), Number(t[2]));
  const first = offsetMs(guess, timeZone);
  const second = offsetMs(guess - first, timeZone);
  return new Date(guess - second);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function weekdayName(day: number): string {
  return WEEKDAYS[day] ?? '';
}

/** `Monday, 2 November` (design.md 8.1). */
export function formatLongDate(value: string): string {
  const [, m, d] = splitDate(value);
  return `${weekdayName(dayOfWeek(value))}, ${d} ${MONTHS[m - 1]}`;
}

/** `Mon, 2 Nov 2026`. */
export function formatShortDate(value: string): string {
  const [y, m, d] = splitDate(value);
  return `${weekdayName(dayOfWeek(value)).slice(0, 3)}, ${d} ${MONTHS[m - 1]!.slice(0, 3)} ${y}`;
}

/** Days as letters for schedule toggles, Monday first or Sunday first. */
export function orderedWeekdays(weekStart: number): number[] {
  return Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
}
