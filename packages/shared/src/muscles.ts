// Muscles an exercise, variation or plan trains (US2, US3 scenario 3).
// A variation with its own muscle rows overrides its exercise's muscles.

export type Role = 'primary' | 'secondary';

export interface MuscleRow {
  muscleGroupId: number;
  role: Role;
}

export function variationMuscles(
  exerciseMuscles: MuscleRow[],
  variationOverride: MuscleRow[],
): MuscleRow[] {
  return variationOverride.length > 0 ? variationOverride : exerciseMuscles;
}

export interface MuscleSummary {
  primary: number[];
  secondary: number[];
}

/** Union of muscles; a muscle primary anywhere counts as primary. */
export function combineMuscles(groups: MuscleRow[][]): MuscleSummary {
  const primary = new Set<number>();
  const secondary = new Set<number>();
  for (const rows of groups) {
    for (const row of rows) {
      if (row.role === 'primary') primary.add(row.muscleGroupId);
      else secondary.add(row.muscleGroupId);
    }
  }
  for (const id of primary) secondary.delete(id);
  const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
  return { primary: sorted(primary), secondary: sorted(secondary) };
}
