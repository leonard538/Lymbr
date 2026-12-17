// Working sets per muscle (US9, FR-071–072). A primary muscle gets 1 set per
// working set, a secondary muscle 0.5. Warm-ups never count.
import { variationMuscles, type MuscleRow } from './muscles.js';

export const PRIMARY_WEIGHT = 1;
export const SECONDARY_WEIGHT = 0.5;
export const DEFAULT_GUIDE = { min: 10, max: 20 } as const;

export interface MuscleSet {
  localDate: string;
  setType: string;
  exerciseMuscles: MuscleRow[];
  /** A variation's own muscles, when set, replace the exercise's. */
  variationMuscles: MuscleRow[];
}

/** Weighted set count per muscle group for sets dated within [from, to]. */
export function setsPerMuscle(sets: MuscleSet[], from: string, to: string): Map<number, number> {
  const totals = new Map<number, number>();
  for (const set of sets) {
    if (set.setType === 'warmup' || set.localDate < from || set.localDate > to) continue;
    for (const m of variationMuscles(set.exerciseMuscles, set.variationMuscles)) {
      const add = m.role === 'primary' ? PRIMARY_WEIGHT : SECONDARY_WEIGHT;
      totals.set(m.muscleGroupId, (totals.get(m.muscleGroupId) ?? 0) + add);
    }
  }
  return totals;
}

export type HeatStep = 0 | 1 | 2 | 3 | 4;

/** design.md 3.1: steps relative to the user's guide range. */
export function heatStep(sets: number, guideMin: number, guideMax: number): HeatStep {
  if (sets <= 0) return 0;
  if (sets < guideMin / 2) return 1;
  if (sets < guideMin) return 2;
  if (sets <= guideMax) return 3;
  return 4;
}

export interface MuscleStat {
  muscleGroupId: number;
  sets: number;
  step: HeatStep;
}

/** Every muscle group, most sets first, then by id. */
export function muscleStats(
  totals: Map<number, number>,
  muscleGroupIds: number[],
  guideMin: number,
  guideMax: number,
): MuscleStat[] {
  return muscleGroupIds
    .map((id) => {
      const sets = totals.get(id) ?? 0;
      return { muscleGroupId: id, sets, step: heatStep(sets, guideMin, guideMax) };
    })
    .sort((a, b) => b.sets - a.sets || a.muscleGroupId - b.muscleGroupId);
}

/** `14`, `7.5`. */
export function formatSets(sets: number): string {
  return Number.isInteger(sets) ? String(sets) : sets.toFixed(1);
}
