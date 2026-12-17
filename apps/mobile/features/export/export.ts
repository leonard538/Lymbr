// Data export (US16, FR-130): every set as CSV, or everything the user owns
// as JSON. Built from the phone's copy, so it works offline; the share sheet
// lets the user save or send the file.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { setsToCsv, type ExportSetRow } from '@lymbr/shared';
import { db } from '@/db/database';

/** The user's own rows, table by table. Library rows owned by nobody are left out. */
const OWNED_TABLES = [
  'plans',
  'plan_entries',
  'plan_entry_alternatives',
  'sessions',
  'session_entries',
  'sets',
  'photos',
  'body_metrics',
  'nutrition_logs',
  'recovery_inputs',
  'muscle_soreness',
  'gyms',
  'gym_equipment',
  'weekly_goals',
  'personal_records',
  'exercises',
  'exercise_muscles',
  'variations',
  'variation_equipment',
  'variation_muscles',
  'equipment',
] as const;

async function share(name: string, contents: string, mimeType: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing isn’t available on this device.');
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(contents);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}

export async function readSetRows(): Promise<ExportSetRow[]> {
  const rows = await db.getAll<{
    date: string;
    session_id: string;
    plan: string | null;
    exercise: string;
    variation: string;
    set_number: number;
    set_type: string;
    weight_value: number | null;
    weight_unit: string | null;
    weight_kg: number | null;
    reps: number | null;
    reps_left: number | null;
    reps_right: number | null;
    duration_seconds: number | null;
    distance_m: number | null;
    rpe: number | null;
    rir: number | null;
    note: string | null;
  }>(
    `SELECT ss.local_date AS date, ss.id AS session_id, ss.plan_name_snapshot AS plan,
       x.name AS exercise, v.name AS variation,
       ROW_NUMBER() OVER (PARTITION BY t.session_entry_id ORDER BY t.position, t.created_at) AS set_number,
       t.set_type, t.weight_value, t.weight_unit, t.weight_kg, t.reps, t.reps_left, t.reps_right,
       t.duration_seconds, t.distance_m, t.rpe, t.rir, t.note
     FROM sets t
     JOIN sessions ss ON ss.id = t.session_id
     JOIN session_entries e ON e.id = t.session_entry_id
     JOIN variations v ON v.id = t.variation_id
     JOIN exercises x ON x.id = v.exercise_id
     WHERE t.deleted_at IS NULL AND ss.deleted_at IS NULL AND e.deleted_at IS NULL
     ORDER BY ss.local_date, ss.started_at, e.position, t.position, t.created_at`,
  );
  return rows.map((r) => ({
    date: r.date,
    sessionId: r.session_id,
    plan: r.plan,
    exercise: r.exercise,
    variation: r.variation,
    setNumber: r.set_number,
    setType: r.set_type,
    weightValue: r.weight_value,
    weightUnit: r.weight_unit,
    weightKg: r.weight_kg,
    reps: r.reps,
    repsLeft: r.reps_left,
    repsRight: r.reps_right,
    durationSeconds: r.duration_seconds,
    distanceM: r.distance_m,
    rpe: r.rpe,
    rir: r.rir,
    note: r.note,
  }));
}

export async function exportCsv(date: string): Promise<number> {
  const rows = await readSetRows();
  await share(`lymbr-sets-${date}.csv`, setsToCsv(rows), 'text/csv');
  return rows.length;
}

export async function exportJson(userId: string, date: string): Promise<void> {
  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    format: 'lymbr-export-1',
  };
  out.profile = await db.getOptional('SELECT * FROM profiles WHERE id = ?', [userId]);
  for (const table of OWNED_TABLES) {
    out[table] = await db.getAll(
      `SELECT * FROM ${table} WHERE owner_id = ? AND deleted_at IS NULL`,
      [userId],
    );
  }
  await share(`lymbr-export-${date}.json`, JSON.stringify(out, null, 2), 'application/json');
}
