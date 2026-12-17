// Month grid for the calendar (US6, design.md 8.5).
import { addDays, dayOfWeek } from './dates.js';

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

const pad = (n: number) => String(n).padStart(2, '0');

export interface YearMonth {
  year: number;
  month: number;
}

export function monthOf(date: string): YearMonth {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function monthLabel({ year, month }: YearMonth): string {
  return `${MONTHS[month - 1]} ${year}`;
}

export function firstOfMonth({ year, month }: YearMonth): string {
  return `${year}-${pad(month)}-01`;
}

export function lastOfMonth(ym: YearMonth): string {
  return addDays(firstOfMonth(shiftMonth(ym, 1)), -1);
}

/** Weeks of the month as rows of 7; days outside the month are null. */
export function monthGrid(ym: YearMonth, weekStart: number): (string | null)[][] {
  const first = firstOfMonth(ym);
  const last = lastOfMonth(ym);
  const lead = (dayOfWeek(first) - weekStart + 7) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
