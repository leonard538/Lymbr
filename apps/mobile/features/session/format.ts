import {
  formatDistance,
  formatDuration,
  formatNumber,
  formatWeight,
  type WeightUnit,
} from '@lymbr/shared';

export interface SetSummaryRow {
  set_type: string;
  weight_value: number | null;
  weight_unit: string | null;
  reps: number | null;
  reps_left: number | null;
  reps_right: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
}

export function formatReps(s: SetSummaryRow): string | null {
  if (s.reps !== null) return String(s.reps);
  if (s.reps_left !== null || s.reps_right !== null)
    return `${s.reps_left ?? 0}L/${s.reps_right ?? 0}R`;
  return null;
}

export function formatWeightOf(s: SetSummaryRow): string | null {
  if (s.weight_value === null || s.weight_unit === null) return null;
  return formatWeight(s.weight_value, s.weight_unit as WeightUnit);
}

/** One set: `55 lb × 8`, `× 12`, `1:30 · 400 m`. */
export function formatSet(s: SetSummaryRow): string {
  const parts: string[] = [];
  const weight = formatWeightOf(s);
  const reps = formatReps(s);
  if (weight && reps) parts.push(`${weight} × ${reps}`);
  else if (weight) parts.push(weight);
  else if (reps) parts.push(`× ${reps}`);
  if (s.duration_seconds !== null) parts.push(formatDuration(s.duration_seconds));
  if (s.distance_m !== null) parts.push(formatDistance(s.distance_m));
  return parts.join(' · ') || '—';
}

/** A session's sets: `50 lb × 10, 10, 9` when the weight repeats. Warm-ups marked W. */
export function formatSetSummary(sets: SetSummaryRow[]): string {
  const groups: string[] = [];
  let lastWeight: string | null | undefined;
  for (const s of sets) {
    const weight = formatWeightOf(s);
    const reps = formatReps(s);
    const prefix = s.set_type === 'warmup' ? 'W ' : '';
    if (weight !== null && weight === lastWeight && reps && !prefix) {
      groups[groups.length - 1] += `, ${reps}`;
    } else {
      groups.push(prefix + formatSet(s));
    }
    lastWeight = prefix ? undefined : weight;
  }
  return groups.join('; ');
}

export const setTypeLetter: Record<string, string> = {
  warmup: 'W',
  drop: 'D',
  failure: 'F',
  working: '',
};

export const setTypeNames: Record<string, string> = {
  warmup: 'Warm-up',
  working: 'Working',
  drop: 'Drop set',
  failure: 'Failure',
};

export { formatNumber };
