// Body-weight trend (US4, FR-110).
import { addDays } from './dates.js';
import { fromKg, type MassUnit } from './units.js';

export type BodyRange = 'week' | 'month' | 'year' | 'all';

export interface BodyMetricRow {
  measuredOn: string;
  weightKg: number | null;
  /** ISO timestamp; breaks ties when a day has more than one entry. */
  createdAt: string;
}

export interface BodyWeightPoint {
  date: string;
  value: number;
}

const RANGE_DAYS: Record<Exclude<BodyRange, 'all'>, number> = { week: 7, month: 30, year: 365 };

export function rangeStart(range: BodyRange, today: string): string | null {
  return range === 'all' ? null : addDays(today, -(RANGE_DAYS[range] - 1));
}

/** One point per day (the latest entry that day), oldest first, in `unit`. */
export function bodyWeightSeries(
  rows: BodyMetricRow[],
  range: BodyRange,
  today: string,
  unit: MassUnit,
): BodyWeightPoint[] {
  const start = rangeStart(range, today);
  const latestPerDay = new Map<string, BodyMetricRow>();
  for (const row of rows) {
    if (row.weightKg === null) continue;
    if (start !== null && row.measuredOn < start) continue;
    if (row.measuredOn > today) continue;
    const current = latestPerDay.get(row.measuredOn);
    if (!current || row.createdAt > current.createdAt) latestPerDay.set(row.measuredOn, row);
  }
  return [...latestPerDay.values()]
    .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn))
    .map((r) => ({ date: r.measuredOn, value: fromKg(r.weightKg!, unit) }));
}

/** Latest known body weight on or before `date`, for bodyweight sets. */
export function bodyweightOn(rows: BodyMetricRow[], date: string): number | null {
  let best: BodyMetricRow | null = null;
  for (const row of rows) {
    if (row.weightKg === null || row.measuredOn > date) continue;
    if (
      !best ||
      row.measuredOn > best.measuredOn ||
      (row.measuredOn === best.measuredOn && row.createdAt > best.createdAt)
    ) {
      best = row;
    }
  }
  return best ? best.weightKg : null;
}

/** Change from first to last point, e.g. for "−1.2 kg this month". */
export function seriesChange(points: BodyWeightPoint[]): number | null {
  if (points.length < 2) return null;
  return points[points.length - 1]!.value - points[0]!.value;
}
