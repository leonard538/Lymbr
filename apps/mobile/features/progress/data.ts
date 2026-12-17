// Local reads for progress, muscles, recovery and streaks. Everything comes
// from the synced SQLite copy, so these screens work offline (FR-120).
import { useQuery } from '@powersync/react-native';
import {
  addDays,
  computeStreak,
  estimateRecovery,
  muscleStats,
  rebuildPRs,
  sessionBests,
  setsPerMuscle,
  weekStartOf,
  weeklyProgress,
  type GoalRow,
  type MuscleRow,
  type MuscleSet,
  type PrRecord,
  type RecoveryEstimate,
  type TrainedSet,
  type WeightUnit,
} from '@lymbr/shared';

export interface MuscleGroup {
  id: number;
  slug: string;
  name: string;
}

export function useMuscleGroups(): MuscleGroup[] {
  const { data } = useQuery<{ id: string; slug: string; name: string }>(
    'SELECT id, slug, name FROM muscle_groups ORDER BY CAST(id AS INTEGER)',
  );
  return data.map((m) => ({ id: Number(m.id), slug: m.slug, name: m.name }));
}

/** `[{"m":1,"r":"primary"}]` from json_group_array → MuscleRow[]. */
export function parseMuscles(json: string | null): MuscleRow[] {
  if (!json) return [];
  return (JSON.parse(json) as { m: number | null; r: 'primary' | 'secondary' }[])
    .filter((x) => x.m !== null)
    .map((x) => ({ muscleGroupId: Number(x.m), role: x.r }));
}

const MUSCLE_JSON = `
  (SELECT json_group_array(json_object('m', CAST(em.muscle_group_id AS INTEGER), 'r', em.role))
     FROM exercise_muscles em WHERE em.exercise_id = v.exercise_id AND em.deleted_at IS NULL) AS exercise_muscles,
  (SELECT json_group_array(json_object('m', CAST(vm.muscle_group_id AS INTEGER), 'r', vm.role))
     FROM variation_muscles vm WHERE vm.variation_id = s.variation_id AND vm.deleted_at IS NULL) AS variation_muscles`;

interface TrainingRow {
  session_id: string;
  local_date: string;
  ended_at: string;
  set_type: string;
  exercise_muscles: string | null;
  variation_muscles: string | null;
}

/** Every set since `from` (any session state), with its muscles. */
export function useTrainingSets(from: string) {
  const { data } = useQuery<TrainingRow>(
    `SELECT s.session_id, ss.local_date, COALESCE(ss.ended_at, s.completed_at) AS ended_at, s.set_type,
       ${MUSCLE_JSON}
     FROM sets s
     JOIN sessions ss ON ss.id = s.session_id
     JOIN variations v ON v.id = s.variation_id
     WHERE s.deleted_at IS NULL AND ss.deleted_at IS NULL AND ss.local_date >= ?`,
    [from],
  );
  return data;
}

export function toMuscleSets(rows: TrainingRow[]): MuscleSet[] {
  return rows.map((r) => ({
    localDate: r.local_date,
    setType: r.set_type,
    exerciseMuscles: parseMuscles(r.exercise_muscles),
    variationMuscles: parseMuscles(r.variation_muscles),
  }));
}

function toTrainedSets(rows: TrainingRow[]): TrainedSet[] {
  return rows.map((r) => ({
    sessionId: r.session_id,
    endedAt: r.ended_at,
    setType: r.set_type,
    exerciseMuscles: parseMuscles(r.exercise_muscles),
    variationMuscles: parseMuscles(r.variation_muscles),
  }));
}

/** This week's sets per muscle and heat steps (FR-071–072). */
export function useWeekMuscles(
  today: string,
  weekStart: number,
  guideMin: number,
  guideMax: number,
) {
  const groups = useMuscleGroups();
  const from = weekStartOf(today, weekStart);
  const to = addDays(from, 6);
  const rows = useTrainingSets(from);
  const totals = setsPerMuscle(toMuscleSets(rows), from, to);
  const stats = muscleStats(
    totals,
    groups.map((g) => g.id),
    guideMin,
    guideMax,
  );
  const bySlug: Record<string, number> = {};
  const byId = new Map(groups.map((g) => [g.id, g]));
  for (const s of stats) {
    const g = byId.get(s.muscleGroupId);
    if (g) bySlug[g.slug] = s.step;
  }
  return { from, to, stats, steps: bySlug, groups: byId };
}

/** Recovery per muscle from the last 10 days of training (FR-073–074). */
export function useRecovery(today: string, now: Date): Map<number, RecoveryEstimate> {
  const rows = useTrainingSets(addDays(today, -10));
  const { data: soreness } = useQuery<{
    muscle_group_id: number;
    soreness: number | null;
    override: 'recovered' | 'not_recovered' | null;
    recorded_at: string;
  }>(
    `SELECT ms.muscle_group_id, ms.soreness, ms.override, ri.recorded_at
     FROM muscle_soreness ms JOIN recovery_inputs ri ON ri.id = ms.recovery_input_id
     WHERE ms.deleted_at IS NULL AND ri.deleted_at IS NULL AND ri.recorded_at >= ?`,
    [addDays(today, -10)],
  );
  const { data: readiness } = useQuery<{ readiness: number; recorded_at: string }>(
    `SELECT readiness, recorded_at FROM recovery_inputs
     WHERE deleted_at IS NULL AND readiness IS NOT NULL AND recorded_at >= ?`,
    [addDays(today, -10)],
  );
  return estimateRecovery(
    toTrainedSets(rows),
    soreness.map((s) => ({
      muscleGroupId: Number(s.muscle_group_id),
      soreness: s.soreness,
      override: s.override,
      recordedAt: s.recorded_at,
    })),
    readiness.map((r) => ({ readiness: r.readiness, recordedAt: r.recorded_at })),
    now,
  );
}

/** Goal progress this week and the streak, computed on the phone (FR-090–092). */
export function useStreak(today: string, weekStart: number) {
  const { data: sessions } = useQuery<{ local_date: string }>(
    "SELECT local_date FROM sessions WHERE status = 'finished' AND deleted_at IS NULL",
  );
  const { data: goalRows } = useQuery<{ effective_from: string; goal: number | null }>(
    'SELECT effective_from, goal FROM weekly_goals WHERE deleted_at IS NULL',
  );
  const goals: GoalRow[] = goalRows.map((g) => ({ effectiveFrom: g.effective_from, goal: g.goal }));
  const dates = sessions.map((s) => s.local_date);
  return {
    week: weeklyProgress(dates, goals, today, weekStart),
    streak: computeStreak(dates, goals, today, weekStart),
    hasGoals: goalRows.length > 0,
  };
}

/** This session's sets with muscles (finish summary body map). */
export function useSessionMuscleSets(sessionId: string): MuscleSet[] {
  const { data } = useQuery<TrainingRow>(
    `SELECT s.session_id, ss.local_date, COALESCE(ss.ended_at, s.completed_at) AS ended_at, s.set_type,
       ${MUSCLE_JSON}
     FROM sets s
     JOIN sessions ss ON ss.id = s.session_id
     JOIN variations v ON v.id = s.variation_id
     WHERE s.deleted_at IS NULL AND s.session_id = ?`,
    [sessionId],
  );
  return toMuscleSets(data);
}

export interface NamedRecord extends PrRecord {
  variationId: string;
  variationName: string;
}

/**
 * New bests from a session. While it is still open, session volume is
 * previewed as if it were finished, so the summary shows every record the
 * Finish button will save (flows.md 5).
 */
export function useSessionBests(sessionId: string): NamedRecord[] {
  const { data } = useQuery<{
    id: string;
    variation_id: string;
    variation_name: string;
    session_id: string;
    local_date: string;
    completed_at: string;
    set_type: string;
    weight_value: number | null;
    weight_unit: WeightUnit | null;
    weight_kg: number | null;
    reps: number | null;
    status: string;
  }>(
    `SELECT s.id, s.variation_id, v.name AS variation_name, s.session_id, ss.local_date, s.completed_at,
       s.set_type, s.weight_value, s.weight_unit, s.weight_kg, s.reps, ss.status
     FROM sets s JOIN sessions ss ON ss.id = s.session_id JOIN variations v ON v.id = s.variation_id
     WHERE s.deleted_at IS NULL AND ss.deleted_at IS NULL
       AND s.variation_id IN (SELECT variation_id FROM sets WHERE session_id = ? AND deleted_at IS NULL)`,
    [sessionId],
  );
  const byVariation = new Map<string, typeof data>();
  for (const row of data) {
    const list = byVariation.get(row.variation_id) ?? [];
    list.push(row);
    byVariation.set(row.variation_id, list);
  }
  const out: NamedRecord[] = [];
  for (const [variationId, rows] of byVariation) {
    const records = rebuildPRs(
      rows.map((s) => ({
        id: s.id,
        sessionId: s.session_id,
        localDate: s.local_date,
        completedAt: s.completed_at,
        setType: s.set_type,
        weightValue: s.weight_value,
        weightUnit: s.weight_unit,
        weightKg: s.weight_kg,
        reps: s.reps,
        sessionFinished: s.status === 'finished' || s.session_id === sessionId,
      })),
    );
    for (const r of sessionBests(records, sessionId)) {
      out.push({ ...r, variationId, variationName: rows[0]!.variation_name });
    }
  }
  return out;
}

/** A personal_records row as the shared PrRecord (for formatRecord). */
export interface PrRow {
  id: string;
  variation_id: string;
  set_id: string | null;
  session_id: string;
  record_type: PrRecord['recordType'];
  unit_group: PrRecord['unitGroup'];
  weight_kg: number | null;
  stack_level: number | null;
  reps: number | null;
  volume_kg: number | null;
  stack_volume: number | null;
  achieved_on: string;
  superseded_at: string | null;
  improved: number;
}

export function recordFromRow(r: PrRow): PrRecord {
  return {
    recordType: r.record_type,
    unitGroup: r.unit_group,
    setId: r.set_id,
    sessionId: r.session_id,
    weightKg: r.weight_kg,
    stackLevel: r.stack_level,
    reps: r.reps,
    volumeKg: r.volume_kg,
    stackVolume: r.stack_volume,
    achievedOn: r.achieved_on,
    achievedAt: r.achieved_on,
    supersededAt: r.superseded_at,
    improved: !!r.improved,
  };
}
