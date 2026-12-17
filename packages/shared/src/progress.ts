// Progression charts (US7, FR-060–063). One series per variation and unit
// group: kg/lb and machine stack levels are never merged into one line.
import { addDays } from './dates.js';
import { formatNumber, fromKg, type MassUnit, type WeightUnit } from './units.js';

export type ProgressRange = 'week' | 'month' | '3m' | 'year' | 'all';
export type ProgressMetric = 'top' | 'volume';

const RANGE_DAYS: Record<Exclude<ProgressRange, 'all'>, number> = {
  week: 7,
  month: 30,
  '3m': 91,
  year: 365,
};

/** First date in the range, or null for all time. */
export function progressRangeStart(range: ProgressRange, today: string): string | null {
  return range === 'all' ? null : addDays(today, -(RANGE_DAYS[range] - 1));
}

export interface ProgressSet {
  variationId: string;
  sessionId: string;
  localDate: string;
  setType: string;
  weightValue: number | null;
  weightUnit: WeightUnit | null;
  weightKg: number | null;
  reps: number | null;
}

export interface SeriesPoint {
  date: string;
  sessionId: string;
  value: number;
}

export interface Series {
  variationId: string;
  unitGroup: 'mass' | 'stack';
  points: SeriesPoint[];
}

/**
 * Per variation and unit group, one point per session: the top weight, or the
 * volume (weight × reps). Mass values are in `unit`; stack values are levels.
 * Warm-ups are left out. `from` null = no lower bound.
 */
export function progressSeries(
  sets: ProgressSet[],
  metric: ProgressMetric,
  unit: MassUnit,
  from: string | null,
  to: string,
): Series[] {
  const perSession = new Map<
    string,
    { series: string; date: string; sessionId: string; value: number }
  >();
  for (const s of sets) {
    if (s.setType === 'warmup' || s.localDate > to || (from !== null && s.localDate < from))
      continue;
    const stack = s.weightUnit === 'stack';
    const load = stack ? s.weightValue : s.weightKg === null ? null : fromKg(s.weightKg, unit);
    if (load === null) continue;
    const value = metric === 'top' ? load : load * (s.reps ?? 0);
    const series = `${s.variationId}|${stack ? 'stack' : 'mass'}`;
    const key = `${series}|${s.sessionId}`;
    const cur = perSession.get(key);
    if (!cur) perSession.set(key, { series, date: s.localDate, sessionId: s.sessionId, value });
    else cur.value = metric === 'top' ? Math.max(cur.value, value) : cur.value + value;
  }
  const bySeries = new Map<string, Series>();
  for (const p of perSession.values()) {
    let series = bySeries.get(p.series);
    if (!series) {
      const [variationId, group] = p.series.split('|') as [string, 'mass' | 'stack'];
      series = { variationId, unitGroup: group, points: [] };
      bySeries.set(p.series, series);
    }
    series.points.push({ date: p.date, sessionId: p.sessionId, value: p.value });
  }
  const result = [...bySeries.values()];
  for (const s of result)
    s.points.sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
  return result;
}

export interface Change {
  absolute: number;
  /** Null when the first value is 0. */
  percent: number | null;
}

/** First point to last point; null with fewer than two points. */
export function changeSince(series: Series): Change | null {
  if (series.points.length < 2) return null;
  const first = series.points[0]!.value;
  const last = series.points[series.points.length - 1]!.value;
  return { absolute: last - first, percent: first === 0 ? null : ((last - first) / first) * 100 };
}

const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '');

/** `+7.5 kg` for top weight, `+12%` for volume, `+1 stack` for stack levels. */
export function formatChange(
  change: Change,
  metric: ProgressMetric,
  group: 'mass' | 'stack',
  unit: MassUnit,
): string {
  if (metric === 'volume' && change.percent !== null) {
    return `${sign(change.percent)}${formatNumber(Math.abs(change.percent), 0)}%`;
  }
  const label = group === 'stack' ? 'stack' : unit;
  return `${sign(change.absolute)}${formatNumber(Math.abs(change.absolute), 1)} ${label}`;
}
