// Weekly goals, nutrition and recovery check-ins (US10, US15, US9). All
// private and offline. Goal and nutrition rows use deterministic ids, so the
// same week or day is one row on every device.
import { uuidV5, weekStartOf, weeklyGoalId, type NutritionInput } from '@lymbr/shared';
import { db, newId, nowIso } from './database';

// Goals ------------------------------------------------------------------------------

/**
 * Sets the weekly goal from this week on (FR-090). Earlier weeks keep the goal
 * they had, so changing it never rewrites a past streak.
 */
export async function setWeeklyGoal(
  userId: string,
  goal: number | null,
  today: string,
  weekStart: number,
) {
  const effectiveFrom = weekStartOf(today, weekStart);
  const id = weeklyGoalId(userId, effectiveFrom);
  await db.writeTransaction(async (tx) => {
    const existing = await tx.getOptional<{ id: string }>(
      'SELECT id FROM weekly_goals WHERE id = ?',
      [id],
    );
    if (existing) {
      await tx.execute('UPDATE weekly_goals SET goal = ?, deleted_at = NULL WHERE id = ?', [
        goal,
        id,
      ]);
    } else {
      await tx.execute(
        `INSERT INTO weekly_goals (id, owner_id, goal, effective_from, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, userId, goal, effectiveFrom, nowIso(), nowIso()],
      );
    }
    await tx.execute('UPDATE profiles SET weekly_goal = ? WHERE id = ?', [goal, userId]);
  });
}

/**
 * Accounts made before weekly_goals existed only have profiles.weekly_goal:
 * record it once, from the week the user finished onboarding.
 */
export async function ensureGoalHistory(
  userId: string,
  goal: number,
  since: string,
  weekStart: number,
) {
  const any = await db.getOptional<{ id: string }>('SELECT id FROM weekly_goals LIMIT 1');
  if (any) return;
  const effectiveFrom = weekStartOf(since, weekStart);
  await db.execute(
    `INSERT INTO weekly_goals (id, owner_id, goal, effective_from, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [weeklyGoalId(userId, effectiveFrom), userId, goal, effectiveFrom, nowIso(), nowIso()],
  );
}

// Nutrition (FR-111) ----------------------------------------------------------------

export const nutritionLogId = (userId: string, date: string) =>
  uuidV5(`nutrition|${userId}|${date}`);

export async function saveNutrition(userId: string, n: NutritionInput) {
  const id = nutritionLogId(userId, n.logDate);
  const values = [n.calories, n.proteinG, n.carbsG, n.fatG, n.note];
  await db.writeTransaction(async (tx) => {
    const existing = await tx.getOptional<{ id: string }>(
      'SELECT id FROM nutrition_logs WHERE id = ?',
      [id],
    );
    if (existing) {
      await tx.execute(
        `UPDATE nutrition_logs SET calories = ?, protein_g = ?, carbs_g = ?, fat_g = ?, note = ?, deleted_at = NULL
         WHERE id = ?`,
        [...values, id],
      );
    } else {
      await tx.execute(
        `INSERT INTO nutrition_logs (id, owner_id, log_date, calories, protein_g, carbs_g, fat_g, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, n.logDate, ...values, nowIso(), nowIso()],
      );
    }
  });
}

export async function deleteNutrition(id: string) {
  await db.execute('UPDATE nutrition_logs SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL', [
    nowIso(),
    id,
  ]);
}

// Recovery (FR-073–074) ---------------------------------------------------------------

/** Readiness for today: one check-in per day, updated if given again. */
export async function saveReadiness(userId: string, readiness: number, today: string) {
  await db.writeTransaction(async (tx) => {
    const todays = await tx.getOptional<{ id: string }>(
      `SELECT id FROM recovery_inputs WHERE deleted_at IS NULL AND readiness IS NOT NULL
       AND substr(recorded_at, 1, 10) >= ? ORDER BY recorded_at DESC LIMIT 1`,
      [today],
    );
    if (todays) {
      await tx.execute('UPDATE recovery_inputs SET readiness = ?, recorded_at = ? WHERE id = ?', [
        readiness,
        nowIso(),
        todays.id,
      ]);
    } else {
      await tx.execute(
        `INSERT INTO recovery_inputs (id, owner_id, recorded_at, readiness, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [newId(), userId, nowIso(), readiness, nowIso(), nowIso()],
      );
    }
  });
}

/** Soreness (0–3) or a manual override for one muscle, recorded now. */
export async function saveMuscleInput(
  userId: string,
  muscleGroupId: number,
  input: { soreness: number | null; override: 'recovered' | 'not_recovered' | null },
) {
  await db.writeTransaction(async (tx) => {
    const inputId = newId();
    const now = nowIso();
    await tx.execute(
      `INSERT INTO recovery_inputs (id, owner_id, recorded_at, readiness, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, ?)`,
      [inputId, userId, now, now, now],
    );
    await tx.execute(
      `INSERT INTO muscle_soreness (id, owner_id, recovery_input_id, muscle_group_id, soreness, override, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId(), userId, inputId, muscleGroupId, input.soreness, input.override, now, now],
    );
  });
}

// Profile preferences ---------------------------------------------------------------------

export async function updatePreferences(
  userId: string,
  fields: {
    streak_visibility?: 'private' | 'friends';
    volume_guide_min?: number;
    volume_guide_max?: number;
    notification_settings?: string;
  },
) {
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (keys.length === 0) return;
  await db.execute(`UPDATE profiles SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [
    ...keys.map((k) => fields[k] ?? null),
    userId,
  ]);
}
