// Every write the app makes. Each runs in one local SQLite transaction, works
// offline, and is uploaded later by the connector. Deletes are soft
// (rules.md section 2). Sessions never read from plans after they start.
import type { Transaction } from '@powersync/react-native';
import {
  addDays,
  bodyweightOn,
  celebrationsForSet,
  sessionBests,
  computeSetWeightKg,
  entriesFromPlan,
  entriesFromSession,
  localDate as toLocalDate,
  planFromSession,
  swapEntry,
  toKg,
  zonedTimeToInstant,
  type MassUnit,
  type PlanChanges,
  type PlanEntryLike,
  type PrRecord,
  type SessionEntrySeed,
  type SetType,
  type TrackingType,
  type WeightUnit,
} from '@lymbr/shared';
import { db, newId, nowIso } from './database';
import { learnGymEquipment } from './gyms';
import { rebuildSessionPRs, rebuildVariationPRs } from './prs';

type Tx = Transaction;

const bool = (b: boolean) => (b ? 1 : 0);

async function softDelete(tx: Tx, table: string, where: string, params: unknown[]) {
  await tx.execute(`UPDATE ${table} SET deleted_at = ? WHERE deleted_at IS NULL AND ${where}`, [
    nowIso(),
    ...params,
  ]);
}

// Profile ----------------------------------------------------------------------

export interface ProfileFields {
  display_name?: string;
  default_unit?: MassUnit;
  display_unit?: MassUnit;
  week_start?: number;
  timezone?: string;
  weekly_goal?: number | null;
  onboarded_at?: string;
}

/** Non-username profile fields sync like any other change (api.md 4.1). */
export async function updateProfile(userId: string, fields: ProfileFields) {
  const keys = Object.keys(fields) as (keyof ProfileFields)[];
  if (keys.length === 0) return;
  await db.execute(`UPDATE profiles SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [
    ...keys.map((k) => fields[k] ?? null),
    userId,
  ]);
}

// Body metrics --------------------------------------------------------------------

export async function addBodyMetric(
  userId: string,
  m: {
    measuredOn: string;
    weightValue: number | null;
    weightUnit: MassUnit;
    heightCm: number | null;
    sessionId?: string | null;
  },
) {
  const id = newId();
  await db.execute(
    `INSERT INTO body_metrics (id, owner_id, measured_on, weight_value, weight_unit, weight_kg, height_cm, session_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      m.measuredOn,
      m.weightValue,
      m.weightValue === null ? null : m.weightUnit,
      m.weightValue === null ? null : toKg(m.weightValue, m.weightUnit),
      m.heightCm,
      m.sessionId ?? null,
      nowIso(),
      nowIso(),
    ],
  );
  return id;
}

export async function deleteBodyMetric(id: string) {
  await db.writeTransaction((tx) => softDelete(tx, 'body_metrics', 'id = ?', [id]));
}

// Library ---------------------------------------------------------------------------

export interface VariationFields {
  name: string;
  trackingType: TrackingType;
  defaultUnit: WeightUnit | null;
  equipmentIds: string[];
  usesBodyweight: boolean;
  isAssisted: boolean;
  isUnilateral: boolean;
}

async function insertVariation(
  tx: Tx,
  userId: string,
  exerciseId: string,
  v: VariationFields,
  muscleOverride: { primary: number[]; secondary: number[] } | null,
) {
  const id = newId();
  const now = nowIso();
  await tx.execute(
    `INSERT INTO variations (id, owner_id, exercise_id, source, name, tracking_type, default_unit,
       uses_bodyweight, is_assisted, is_unilateral, is_active, created_at, updated_at)
     VALUES (?, ?, ?, 'custom', ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [
      id,
      userId,
      exerciseId,
      v.name.trim(),
      v.trackingType,
      v.defaultUnit,
      bool(v.usesBodyweight),
      bool(v.isAssisted),
      bool(v.isUnilateral),
      now,
      now,
    ],
  );
  for (const equipmentId of new Set(v.equipmentIds)) {
    await tx.execute(
      `INSERT INTO variation_equipment (id, owner_id, variation_id, equipment_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [newId(), userId, id, equipmentId, now, now],
    );
  }
  if (muscleOverride) {
    const rows = [
      ...muscleOverride.primary.map((m) => [m, 'primary'] as const),
      ...muscleOverride.secondary
        .filter((m) => !muscleOverride.primary.includes(m))
        .map((m) => [m, 'secondary'] as const),
    ];
    for (const [muscle, role] of rows) {
      await tx.execute(
        `INSERT INTO variation_muscles (id, owner_id, variation_id, muscle_group_id, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [newId(), userId, id, String(muscle), role, now, now],
      );
    }
  }
  return id;
}

/** A fully custom exercise with its first variation (US2 scenario 5). */
export async function createCustomExercise(
  userId: string,
  input: {
    name: string;
    category: string | null;
    primaryMuscleIds: number[];
    secondaryMuscleIds: number[];
    variation: VariationFields;
  },
) {
  return db.writeTransaction(async (tx) => {
    const exerciseId = newId();
    const now = nowIso();
    await tx.execute(
      `INSERT INTO exercises (id, owner_id, source, name, category, is_active, created_at, updated_at)
       VALUES (?, ?, 'custom', ?, ?, 1, ?, ?)`,
      [exerciseId, userId, input.name.trim(), input.category, now, now],
    );
    const roles = [
      ...input.primaryMuscleIds.map((m) => [m, 'primary'] as const),
      ...input.secondaryMuscleIds
        .filter((m) => !input.primaryMuscleIds.includes(m))
        .map((m) => [m, 'secondary'] as const),
    ];
    for (const [muscle, role] of roles) {
      await tx.execute(
        `INSERT INTO exercise_muscles (id, owner_id, exercise_id, muscle_group_id, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [newId(), userId, exerciseId, String(muscle), role, now, now],
      );
    }
    const variationId = await insertVariation(tx, userId, exerciseId, input.variation, null);
    return { exerciseId, variationId };
  });
}

/** A custom variation under any exercise, library or custom (US2 scenario 3). */
export async function createCustomVariation(
  userId: string,
  exerciseId: string,
  v: VariationFields & { primaryMuscleIds: number[]; secondaryMuscleIds: number[] },
) {
  return db.writeTransaction((tx) =>
    insertVariation(
      tx,
      userId,
      exerciseId,
      v,
      v.primaryMuscleIds.length > 0
        ? { primary: v.primaryMuscleIds, secondary: v.secondaryMuscleIds }
        : null,
    ),
  );
}

async function exerciseOf(tx: Tx, variationId: string): Promise<string> {
  const row = await tx.get<{ exercise_id: string }>(
    'SELECT exercise_id FROM variations WHERE id = ?',
    [variationId],
  );
  return row.exercise_id;
}

// Plans ---------------------------------------------------------------------------------

export async function createPlan(userId: string, name: string) {
  const id = newId();
  await db.execute(
    `INSERT INTO plans (id, owner_id, name, visibility, schedule_days, reminder_enabled, created_at, updated_at)
     VALUES (?, ?, ?, 'private', '[]', 0, ?, ?)`,
    [id, userId, name.trim(), nowIso(), nowIso()],
  );
  return id;
}

export async function updatePlan(
  planId: string,
  p: {
    name: string;
    notes: string | null;
    scheduleDays: number[];
    reminderEnabled: boolean;
    reminderTime: string | null;
  },
) {
  await db.execute(
    `UPDATE plans SET name = ?, notes = ?, schedule_days = ?, reminder_enabled = ?, reminder_time = ? WHERE id = ?`,
    [
      p.name.trim(),
      p.notes,
      JSON.stringify([...new Set(p.scheduleDays)].sort()),
      bool(p.reminderEnabled),
      p.reminderTime,
      planId,
    ],
  );
}

export async function setPlanArchived(planId: string, archived: boolean) {
  await db.execute('UPDATE plans SET archived_at = ? WHERE id = ?', [
    archived ? nowIso() : null,
    planId,
  ]);
}

/** Soft-deletes a plan and its entries. Past sessions keep their snapshot (FR-022). */
export async function deletePlan(planId: string) {
  await db.writeTransaction(async (tx) => {
    await softDelete(
      tx,
      'plan_entry_alternatives',
      'plan_entry_id IN (SELECT id FROM plan_entries WHERE plan_id = ?)',
      [planId],
    );
    await softDelete(tx, 'plan_entries', 'plan_id = ?', [planId]);
    await softDelete(tx, 'plans', 'id = ?', [planId]);
  });
}

export async function duplicatePlan(userId: string, planId: string) {
  return db.writeTransaction(async (tx) => {
    const plan = await tx.get<{ name: string; notes: string | null; schedule_days: string | null }>(
      'SELECT name, notes, schedule_days FROM plans WHERE id = ?',
      [planId],
    );
    const copyId = newId();
    const now = nowIso();
    await tx.execute(
      `INSERT INTO plans (id, owner_id, name, notes, visibility, schedule_days, reminder_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'private', '[]', 0, ?, ?)`,
      [copyId, userId, `${plan.name} (copy)`.slice(0, 80), plan.notes, now, now],
    );
    const entries = await tx.getAll<{
      id: string;
      position: number;
      exercise_id: string;
      preferred_variation_id: string;
      target_sets: number | null;
      target_reps_min: number | null;
      target_reps_max: number | null;
      notes: string | null;
    }>('SELECT * FROM plan_entries WHERE plan_id = ? AND deleted_at IS NULL ORDER BY position', [
      planId,
    ]);
    for (const e of entries) {
      const entryId = newId();
      await tx.execute(
        `INSERT INTO plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id,
           target_sets, target_reps_min, target_reps_max, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entryId,
          userId,
          copyId,
          e.position,
          e.exercise_id,
          e.preferred_variation_id,
          e.target_sets,
          e.target_reps_min,
          e.target_reps_max,
          e.notes,
          now,
          now,
        ],
      );
      const alts = await tx.getAll<{ variation_id: string; position: number }>(
        'SELECT variation_id, position FROM plan_entry_alternatives WHERE plan_entry_id = ? AND deleted_at IS NULL',
        [e.id],
      );
      for (const a of alts) {
        await tx.execute(
          `INSERT INTO plan_entry_alternatives (id, owner_id, plan_entry_id, variation_id, position, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [newId(), userId, entryId, a.variation_id, a.position, now, now],
        );
      }
    }
    return copyId;
  });
}

async function nextPosition(tx: Tx, table: string, column: string, id: string): Promise<number> {
  const row = await tx.get<{ n: number | null }>(
    `SELECT MAX(position) AS n FROM ${table} WHERE ${column} = ? AND deleted_at IS NULL`,
    [id],
  );
  return (row.n ?? -1) + 1;
}

export async function addPlanEntry(userId: string, planId: string, variationId: string) {
  return db.writeTransaction(async (tx) => {
    const id = newId();
    const exerciseId = await exerciseOf(tx, variationId);
    await tx.execute(
      `INSERT INTO plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id, target_sets, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 3, ?, ?)`,
      [
        id,
        userId,
        planId,
        await nextPosition(tx, 'plan_entries', 'plan_id', planId),
        exerciseId,
        variationId,
        nowIso(),
        nowIso(),
      ],
    );
    return id;
  });
}

export async function updatePlanEntry(
  entryId: string,
  e: {
    targetSets: number | null;
    targetRepsMin: number | null;
    targetRepsMax: number | null;
    notes: string | null;
  },
) {
  await db.execute(
    'UPDATE plan_entries SET target_sets = ?, target_reps_min = ?, target_reps_max = ?, notes = ? WHERE id = ?',
    [e.targetSets, e.targetRepsMin, e.targetRepsMax, e.notes, entryId],
  );
}

/** Changes the preferred variation in the plan editor. */
export async function setPlanEntryVariation(entryId: string, variationId: string) {
  await db.writeTransaction(async (tx) => {
    await tx.execute(
      'UPDATE plan_entries SET exercise_id = ?, preferred_variation_id = ? WHERE id = ?',
      [await exerciseOf(tx, variationId), variationId, entryId],
    );
    await softDelete(tx, 'plan_entry_alternatives', 'plan_entry_id = ? AND variation_id = ?', [
      entryId,
      variationId,
    ]);
  });
}

export async function removePlanEntry(entryId: string) {
  await db.writeTransaction(async (tx) => {
    await softDelete(tx, 'plan_entry_alternatives', 'plan_entry_id = ?', [entryId]);
    await softDelete(tx, 'plan_entries', 'id = ?', [entryId]);
  });
}

/** Swap positions with the neighbour above (-1) or below (+1). */
async function move(tx: Tx, table: string, parentColumn: string, id: string, direction: -1 | 1) {
  const row = await tx.get<{ parent: string }>(
    `SELECT ${parentColumn} AS parent FROM ${table} WHERE id = ?`,
    [id],
  );
  const rows = await tx.getAll<{ id: string }>(
    `SELECT id FROM ${table} WHERE ${parentColumn} = ? AND deleted_at IS NULL ORDER BY position, created_at`,
    [row.parent],
  );
  const index = rows.findIndex((r) => r.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= rows.length) return false;
  const order = rows.map((r) => r.id);
  [order[index], order[target]] = [order[target]!, order[index]!];
  for (let i = 0; i < order.length; i++) {
    await tx.execute(`UPDATE ${table} SET position = ? WHERE id = ? AND position IS NOT ?`, [
      i,
      order[i],
      i,
    ]);
  }
  return true;
}

export async function movePlanEntry(entryId: string, direction: -1 | 1) {
  await db.writeTransaction((tx) => move(tx, 'plan_entries', 'plan_id', entryId, direction));
}

export async function addAlternative(userId: string, entryId: string, variationId: string) {
  await db.writeTransaction(async (tx) => {
    const exists = await tx.getOptional(
      `SELECT 1 FROM plan_entry_alternatives WHERE plan_entry_id = ? AND variation_id = ? AND deleted_at IS NULL
       UNION SELECT 1 FROM plan_entries WHERE id = ? AND preferred_variation_id = ?`,
      [entryId, variationId, entryId, variationId],
    );
    if (exists) return;
    await tx.execute(
      `INSERT INTO plan_entry_alternatives (id, owner_id, plan_entry_id, variation_id, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        userId,
        entryId,
        variationId,
        await nextPosition(tx, 'plan_entry_alternatives', 'plan_entry_id', entryId),
        nowIso(),
        nowIso(),
      ],
    );
  });
}

export async function removeAlternative(alternativeId: string) {
  await db.writeTransaction((tx) =>
    softDelete(tx, 'plan_entry_alternatives', 'id = ?', [alternativeId]),
  );
}

// Sessions ------------------------------------------------------------------------------

async function insertEntries(tx: Tx, userId: string, sessionId: string, seeds: SessionEntrySeed[]) {
  const now = nowIso();
  for (const s of seeds) {
    await tx.execute(
      `INSERT INTO session_entries (id, owner_id, session_id, position, exercise_id, variation_id, plan_entry_id,
         origin, status, target_sets, target_reps_min, target_reps_max, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'planned', 'pending', ?, ?, ?, ?, ?)`,
      [
        newId(),
        userId,
        sessionId,
        s.position,
        s.exerciseId,
        s.variationId,
        s.planEntryId,
        s.targetSets,
        s.targetRepsMin,
        s.targetRepsMax,
        now,
        now,
      ],
    );
  }
}

export async function readPlanEntries(
  tx: Tx | typeof db,
  planId: string,
): Promise<PlanEntryLike[]> {
  const entries = await tx.getAll<{
    id: string;
    position: number;
    exercise_id: string;
    preferred_variation_id: string;
    target_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
    alternatives: string | null;
  }>(
    `SELECT pe.*, (SELECT json_group_array(variation_id) FROM
        (SELECT variation_id FROM plan_entry_alternatives a
         WHERE a.plan_entry_id = pe.id AND a.deleted_at IS NULL ORDER BY a.position)) AS alternatives
     FROM plan_entries pe WHERE pe.plan_id = ? AND pe.deleted_at IS NULL ORDER BY pe.position`,
    [planId],
  );
  return entries.map((e) => ({
    id: e.id,
    position: e.position,
    exerciseId: e.exercise_id,
    preferredVariationId: e.preferred_variation_id,
    targetSets: e.target_sets,
    targetRepsMin: e.target_reps_min,
    targetRepsMax: e.target_reps_max,
    alternativeVariationIds: e.alternatives ? (JSON.parse(e.alternatives) as string[]) : [],
  }));
}

export type SessionSource =
  { kind: 'empty' } | { kind: 'plan'; planId: string } | { kind: 'repeat'; sessionId: string };

/**
 * Starts a session (flows.md section 2). With `pastDate` it is back-dated
 * (FR-037): started at that wall-clock time in the user's timezone.
 */
export async function startSession(
  userId: string,
  timezone: string,
  source: SessionSource,
  pastDate?: { localDate: string; startTime: string },
  gym?: string | null,
) {
  return db.writeTransaction(async (tx) => {
    const id = newId();
    // The last-used gym is the default (FR-082).
    const gymId =
      gym !== undefined
        ? gym
        : ((
            await tx.getOptional<{ id: string }>(
              `SELECT id FROM gyms WHERE deleted_at IS NULL
               ORDER BY last_used_at IS NULL, last_used_at DESC, created_at DESC LIMIT 1`,
            )
          )?.id ?? null);
    const startedAt = pastDate
      ? zonedTimeToInstant(pastDate.localDate, pastDate.startTime, timezone)
      : new Date();
    let planId: string | null = null;
    let planName: string | null = null;
    let seeds: SessionEntrySeed[] = [];
    if (source.kind === 'plan') {
      const plan = await tx.get<{ name: string }>('SELECT name FROM plans WHERE id = ?', [
        source.planId,
      ]);
      planId = source.planId;
      planName = plan.name;
      seeds = entriesFromPlan(await readPlanEntries(tx, source.planId));
    } else if (source.kind === 'repeat') {
      const rows = await tx.getAll<{
        id: string;
        position: number;
        exercise_id: string;
        variation_id: string;
        plan_entry_id: string | null;
        swapped_from_variation_id: string | null;
        origin: 'planned' | 'added';
        status: 'pending' | 'done' | 'skipped';
        set_count: number;
      }>(
        `SELECT se.*, (SELECT COUNT(*) FROM sets s WHERE s.session_entry_id = se.id AND s.deleted_at IS NULL) AS set_count
         FROM session_entries se WHERE se.session_id = ? AND se.deleted_at IS NULL`,
        [source.sessionId],
      );
      seeds = entriesFromSession(
        rows.map((r) => ({
          id: r.id,
          position: r.position,
          exerciseId: r.exercise_id,
          variationId: r.variation_id,
          planEntryId: r.plan_entry_id,
          swappedFromVariationId: r.swapped_from_variation_id,
          origin: r.origin,
          status: r.status,
          setCount: r.set_count,
        })),
      );
    }
    await tx.execute(
      `INSERT INTO sessions (id, owner_id, status, plan_id, plan_name_snapshot, source_session_id, gym_id, started_at,
         local_date, timezone, visibility, hide_gym, deviated_from_plan, created_at, updated_at)
       VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, 'private', 0, 0, ?, ?)`,
      [
        id,
        userId,
        planId,
        planName,
        source.kind === 'repeat' ? source.sessionId : null,
        gymId,
        startedAt.toISOString(),
        toLocalDate(startedAt, timezone),
        timezone,
        nowIso(),
        nowIso(),
      ],
    );
    if (gymId) await tx.execute('UPDATE gyms SET last_used_at = ? WHERE id = ?', [nowIso(), gymId]);
    await insertEntries(tx, userId, id, seeds);
    return id;
  });
}

async function markDeviated(tx: Tx, sessionId: string) {
  await tx.execute(
    'UPDATE sessions SET deviated_from_plan = 1 WHERE id = ? AND plan_id IS NOT NULL AND deviated_from_plan = 0',
    [sessionId],
  );
}

export async function addSessionEntry(userId: string, sessionId: string, variationId: string) {
  return db.writeTransaction(async (tx) => {
    const id = newId();
    await tx.execute(
      `INSERT INTO session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'added', 'pending', ?, ?)`,
      [
        id,
        userId,
        sessionId,
        await nextPosition(tx, 'session_entries', 'session_id', sessionId),
        await exerciseOf(tx, variationId),
        variationId,
        nowIso(),
        nowIso(),
      ],
    );
    await markDeviated(tx, sessionId);
    return id;
  });
}

/** Today's Swap: changes only this session's entry, never the plan (FR-031). */
export async function swapSessionEntry(entryId: string, variationId: string) {
  await db.writeTransaction(async (tx) => {
    const entry = await tx.get<{
      session_id: string;
      variation_id: string;
      swapped_from_variation_id: string | null;
      origin: 'planned' | 'added';
    }>(
      'SELECT session_id, variation_id, swapped_from_variation_id, origin FROM session_entries WHERE id = ?',
      [entryId],
    );
    const next = swapEntry(
      {
        variationId: entry.variation_id,
        swappedFromVariationId: entry.swapped_from_variation_id,
        origin: entry.origin,
      },
      variationId,
    );
    await tx.execute(
      'UPDATE session_entries SET exercise_id = ?, variation_id = ?, swapped_from_variation_id = ? WHERE id = ?',
      [await exerciseOf(tx, variationId), next.variationId, next.swappedFromVariationId, entryId],
    );
    await markDeviated(tx, entry.session_id);
  });
}

export async function setEntrySkipped(entryId: string, skipped: boolean) {
  await db.writeTransaction(async (tx) => {
    const entry = await tx.get<{ session_id: string; has_sets: number }>(
      `SELECT session_id, EXISTS (SELECT 1 FROM sets s WHERE s.session_entry_id = se.id AND s.deleted_at IS NULL) AS has_sets
       FROM session_entries se WHERE id = ?`,
      [entryId],
    );
    await tx.execute('UPDATE session_entries SET status = ? WHERE id = ?', [
      skipped ? 'skipped' : entry.has_sets ? 'done' : 'pending',
      entryId,
    ]);
    if (skipped) await markDeviated(tx, entry.session_id);
  });
}

/** Removes an exercise from this session only (its sets go with it). */
export async function removeSessionEntry(entryId: string) {
  await db.writeTransaction(async (tx) => {
    const entry = await tx.get<{ session_id: string; owner_id: string }>(
      'SELECT session_id, owner_id FROM session_entries WHERE id = ?',
      [entryId],
    );
    const used = await tx.getAll<{ variation_id: string }>(
      'SELECT DISTINCT variation_id FROM sets WHERE session_entry_id = ? AND deleted_at IS NULL',
      [entryId],
    );
    await softDelete(tx, 'sets', 'session_entry_id = ?', [entryId]);
    await softDelete(tx, 'session_entries', 'id = ?', [entryId]);
    for (const u of used) await rebuildVariationPRs(tx, entry.owner_id, u.variation_id);
    await markDeviated(tx, entry.session_id);
  });
}

export async function moveSessionEntry(entryId: string, direction: -1 | 1) {
  await db.writeTransaction(async (tx) => {
    const moved = await move(tx, 'session_entries', 'session_id', entryId, direction);
    if (moved) {
      const entry = await tx.get<{ session_id: string }>(
        'SELECT session_id FROM session_entries WHERE id = ?',
        [entryId],
      );
      await markDeviated(tx, entry.session_id);
    }
  });
}

export async function updateEntryNotes(entryId: string, notes: string | null) {
  await db.execute('UPDATE session_entries SET notes = ? WHERE id = ?', [notes, entryId]);
}

export interface SetValues {
  setType: SetType;
  weightValue: number | null;
  weightUnit: WeightUnit | null;
  reps: number | null;
  repsLeft: number | null;
  repsRight: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  rpe: number | null;
  rir: number | null;
  note: string | null;
}

async function weightFor(
  tx: Tx,
  userId: string,
  variationId: string,
  sessionId: string,
  v: SetValues,
) {
  const variation = await tx.get<{ uses_bodyweight: number; is_assisted: number }>(
    'SELECT uses_bodyweight, is_assisted FROM variations WHERE id = ?',
    [variationId],
  );
  let bodyweightKg: number | null = null;
  if (variation.uses_bodyweight || variation.is_assisted) {
    const session = await tx.get<{ local_date: string }>(
      'SELECT local_date FROM sessions WHERE id = ?',
      [sessionId],
    );
    const metrics = await tx.getAll<{
      measured_on: string;
      weight_kg: number | null;
      created_at: string;
    }>(
      'SELECT measured_on, weight_kg, created_at FROM body_metrics WHERE owner_id = ? AND deleted_at IS NULL AND weight_kg IS NOT NULL',
      [userId],
    );
    bodyweightKg = bodyweightOn(
      metrics.map((m) => ({
        measuredOn: m.measured_on,
        weightKg: m.weight_kg,
        createdAt: m.created_at,
      })),
      session.local_date,
    );
  }
  return {
    bodyweightKg,
    weightKg: computeSetWeightKg({
      weightValue: v.weightValue,
      weightUnit: v.weightUnit,
      usesBodyweight: !!variation.uses_bodyweight,
      isAssisted: !!variation.is_assisted,
      bodyweightKg,
    }),
  };
}

/**
 * Saves a set immediately, offline included (US1 scenario 6). Returns the
 * records it set (to celebrate) after rebuilding the variation's PRs.
 */
export async function addSet(
  userId: string,
  entryId: string,
  v: SetValues,
): Promise<{ id: string; celebrations: PrRecord[] }> {
  return db.writeTransaction(async (tx) => {
    const entry = await tx.get<{ session_id: string; variation_id: string }>(
      'SELECT session_id, variation_id FROM session_entries WHERE id = ?',
      [entryId],
    );
    const { weightKg, bodyweightKg } = await weightFor(
      tx,
      userId,
      entry.variation_id,
      entry.session_id,
      v,
    );
    const id = newId();
    await tx.execute(
      `INSERT INTO sets (id, owner_id, session_id, session_entry_id, variation_id, position, set_type, weight_value,
         weight_unit, weight_kg, bodyweight_kg, reps, reps_left, reps_right, duration_seconds, distance_m, rpe, rir,
         note, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        entry.session_id,
        entryId,
        entry.variation_id,
        await nextPosition(tx, 'sets', 'session_entry_id', entryId),
        v.setType,
        v.weightValue,
        v.weightUnit,
        weightKg,
        bodyweightKg,
        v.reps,
        v.repsLeft,
        v.repsRight,
        v.durationSeconds,
        v.distanceM,
        v.rpe,
        v.rir,
        v.note,
        nowIso(),
        nowIso(),
        nowIso(),
      ],
    );
    await tx.execute(
      "UPDATE session_entries SET status = 'done' WHERE id = ? AND status = 'pending'",
      [entryId],
    );
    await learnGymEquipment(tx, userId, entry.session_id, entry.variation_id);
    const records = await rebuildVariationPRs(tx, userId, entry.variation_id);
    return { id, celebrations: celebrationsForSet(records, id) };
  });
}

export async function updateSet(userId: string, setId: string, v: SetValues): Promise<PrRecord[]> {
  return db.writeTransaction(async (tx) => {
    const set = await tx.get<{ session_id: string; variation_id: string }>(
      'SELECT session_id, variation_id FROM sets WHERE id = ?',
      [setId],
    );
    const { weightKg, bodyweightKg } = await weightFor(
      tx,
      userId,
      set.variation_id,
      set.session_id,
      v,
    );
    await tx.execute(
      `UPDATE sets SET set_type = ?, weight_value = ?, weight_unit = ?, weight_kg = ?, bodyweight_kg = ?, reps = ?,
         reps_left = ?, reps_right = ?, duration_seconds = ?, distance_m = ?, rpe = ?, rir = ?, note = ? WHERE id = ?`,
      [
        v.setType,
        v.weightValue,
        v.weightUnit,
        weightKg,
        bodyweightKg,
        v.reps,
        v.repsLeft,
        v.repsRight,
        v.durationSeconds,
        v.distanceM,
        v.rpe,
        v.rir,
        v.note,
        setId,
      ],
    );
    const records = await rebuildVariationPRs(tx, userId, set.variation_id);
    return celebrationsForSet(records, setId);
  });
}

export async function deleteSet(setId: string) {
  await db.writeTransaction(async (tx) => {
    const set = await tx.get<{ session_entry_id: string; owner_id: string; variation_id: string }>(
      'SELECT session_entry_id, owner_id, variation_id FROM sets WHERE id = ?',
      [setId],
    );
    await softDelete(tx, 'sets', 'id = ?', [setId]);
    await rebuildVariationPRs(tx, set.owner_id, set.variation_id);
    await tx.execute(
      `UPDATE session_entries SET status = 'pending' WHERE id = ? AND status = 'done'
       AND NOT EXISTS (SELECT 1 FROM sets WHERE session_entry_id = ? AND deleted_at IS NULL)`,
      [set.session_entry_id, set.session_entry_id],
    );
  });
}

/** Finishes a session; session volume records are judged now (flows.md 5). */
export async function finishSession(
  sessionId: string,
  f: { notes: string | null; visibility: 'private' | 'friends'; hideGym?: boolean },
): Promise<PrRecord[]> {
  return db.writeTransaction(async (tx) => {
    await tx.execute(
      `UPDATE sessions SET status = 'finished', ended_at = COALESCE(ended_at, ?), notes = ?, visibility = ?,
         hide_gym = ? WHERE id = ?`,
      [nowIso(), f.notes, f.visibility, bool(!!f.hideGym), sessionId],
    );
    const s = await tx.get<{ owner_id: string }>('SELECT owner_id FROM sessions WHERE id = ?', [
      sessionId,
    ]);
    return sessionBests(await rebuildSessionPRs(tx, s.owner_id, sessionId), sessionId);
  });
}

export async function updateSessionDetails(
  sessionId: string,
  f: { notes: string | null; visibility: 'private' | 'friends'; hideGym?: boolean },
) {
  await db.execute('UPDATE sessions SET notes = ?, visibility = ?, hide_gym = ? WHERE id = ?', [
    f.notes,
    f.visibility,
    bool(!!f.hideGym),
    sessionId,
  ]);
}

/** Back-dates or re-times a session, keeping its duration (FR-037). */
export async function changeSessionDate(
  sessionId: string,
  localDate: string,
  startTime: string,
  timezone: string,
) {
  await db.writeTransaction(async (tx) => {
    const s = await tx.get<{ started_at: string; ended_at: string | null; owner_id: string }>(
      'SELECT started_at, ended_at, owner_id FROM sessions WHERE id = ?',
      [sessionId],
    );
    const start = zonedTimeToInstant(localDate, startTime, timezone);
    const end = s.ended_at
      ? new Date(
          start.getTime() + (Date.parse(s.ended_at) - Date.parse(s.started_at)),
        ).toISOString()
      : null;
    await tx.execute(
      'UPDATE sessions SET started_at = ?, ended_at = ?, local_date = ?, timezone = ? WHERE id = ?',
      [start.toISOString(), end, toLocalDate(start, timezone), timezone, sessionId],
    );
    await rebuildSessionPRs(tx, s.owner_id, sessionId);
  });
}

/** Deletes a session with everything in it (soft; purged after 30 days). */
export async function deleteSession(sessionId: string) {
  await db.writeTransaction(async (tx) => {
    await softDelete(tx, 'sets', 'session_id = ?', [sessionId]);
    await softDelete(tx, 'session_entries', 'session_id = ?', [sessionId]);
    await softDelete(tx, 'photos', 'session_id = ?', [sessionId]);
    await tx.execute('UPDATE sessions SET cover_photo_id = NULL WHERE id = ?', [sessionId]);
    await softDelete(tx, 'sessions', 'id = ?', [sessionId]);
    const s = await tx.get<{ owner_id: string }>('SELECT owner_id FROM sessions WHERE id = ?', [
      sessionId,
    ]);
    await rebuildSessionPRs(tx, s.owner_id, sessionId);
  });
}

/** "Save to plan" (FR-032): writes the mapped changes in one transaction. */
export async function applyPlanChanges(userId: string, planId: string, changes: PlanChanges) {
  await db.writeTransaction(async (tx) => {
    const now = nowIso();
    for (const u of changes.updates) {
      await tx.execute(
        'UPDATE plan_entries SET position = ?, exercise_id = ?, preferred_variation_id = ? WHERE id = ?',
        [u.position, u.exerciseId, u.preferredVariationId, u.planEntryId],
      );
      const current = await tx.getAll<{ id: string; variation_id: string; position: number }>(
        'SELECT id, variation_id, position FROM plan_entry_alternatives WHERE plan_entry_id = ? AND deleted_at IS NULL ORDER BY position',
        [u.planEntryId],
      );
      const same =
        current.length === u.alternativeVariationIds.length &&
        current.every((c, i) => c.variation_id === u.alternativeVariationIds[i]);
      if (same) continue;
      await softDelete(tx, 'plan_entry_alternatives', 'plan_entry_id = ?', [u.planEntryId]);
      for (const [i, variationId] of u.alternativeVariationIds.entries()) {
        await tx.execute(
          `INSERT INTO plan_entry_alternatives (id, owner_id, plan_entry_id, variation_id, position, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [newId(), userId, u.planEntryId, variationId, i, now, now],
        );
      }
    }
    for (const a of changes.additions) {
      await tx.execute(
        `INSERT INTO plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), userId, planId, a.position, a.exerciseId, a.variationId, now, now],
      );
    }
  });
}

// Photos ---------------------------------------------------------------------------------

export const MAX_PHOTOS = 5;

/** Records a photo and queues its upload (FR-036, api.md 5.1). Private by default. */
export async function addPhotoRecord(
  userId: string,
  sessionId: string,
  photoId: string,
  localUri: string,
  size: { width: number; height: number },
) {
  await db.writeTransaction(async (tx) => {
    const count = await tx.get<{ n: number; has_cover: number }>(
      `SELECT COUNT(*) AS n, COALESCE(MAX(is_cover), 0) AS has_cover FROM photos WHERE session_id = ? AND deleted_at IS NULL`,
      [sessionId],
    );
    if (count.n >= MAX_PHOTOS) throw new Error('A session can have at most 5 photos.');
    const storagePath = `${userId}/${sessionId}/${photoId}.jpg`;
    const cover = count.has_cover ? 0 : 1;
    await tx.execute(
      `INSERT INTO photos (id, owner_id, session_id, storage_path, visibility, is_cover, width, height, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'private', ?, ?, ?, ?, ?)`,
      [photoId, userId, sessionId, storagePath, cover, size.width, size.height, nowIso(), nowIso()],
    );
    if (cover)
      await tx.execute('UPDATE sessions SET cover_photo_id = ? WHERE id = ?', [photoId, sessionId]);
    await tx.execute(
      `INSERT INTO photo_uploads (id, photo_id, storage_path, local_uri, status, attempts, created_at)
       VALUES (?, ?, ?, ?, 'pending', 0, ?)`,
      [newId(), photoId, storagePath, localUri, nowIso()],
    );
  });
}

export async function setCoverPhoto(sessionId: string, photoId: string) {
  await db.writeTransaction(async (tx) => {
    // Unset first so the one-cover index never sees two covers.
    await tx.execute(
      'UPDATE photos SET is_cover = 0 WHERE session_id = ? AND is_cover = 1 AND id <> ?',
      [sessionId, photoId],
    );
    await tx.execute('UPDATE photos SET is_cover = 1 WHERE id = ?', [photoId]);
    await tx.execute('UPDATE sessions SET cover_photo_id = ? WHERE id = ?', [photoId, sessionId]);
  });
}

export async function setPhotoVisibility(photoId: string, visibility: 'private' | 'friends') {
  await db.execute('UPDATE photos SET visibility = ? WHERE id = ?', [visibility, photoId]);
}

export async function deletePhoto(sessionId: string, photoId: string) {
  await db.writeTransaction(async (tx) => {
    const photo = await tx.get<{ is_cover: number }>('SELECT is_cover FROM photos WHERE id = ?', [
      photoId,
    ]);
    await tx.execute('UPDATE photos SET is_cover = 0, deleted_at = ? WHERE id = ?', [
      nowIso(),
      photoId,
    ]);
    if (photo.is_cover) {
      const next = await tx.getOptional<{ id: string }>(
        'SELECT id FROM photos WHERE session_id = ? AND deleted_at IS NULL ORDER BY created_at LIMIT 1',
        [sessionId],
      );
      if (next) await tx.execute('UPDATE photos SET is_cover = 1 WHERE id = ?', [next.id]);
      await tx.execute('UPDATE sessions SET cover_photo_id = ? WHERE id = ?', [
        next?.id ?? null,
        sessionId,
      ]);
    }
  });
}

/** Today in the user's timezone, as YYYY-MM-DD. */
export function today(timezone: string): string {
  return toLocalDate(new Date(), timezone);
}

export { addDays };

/** "Save as plan" (US13, flows.md 10): a new plan from what a session did. */
export async function savePlanFromSession(userId: string, sessionId: string, name: string) {
  return db.writeTransaction(async (tx) => {
    const rows = await tx.getAll<{
      position: number;
      exercise_id: string;
      variation_id: string;
      status: 'pending' | 'done' | 'skipped';
      reps: string | null;
    }>(
      `SELECT se.position, se.exercise_id, se.variation_id, se.status,
         (SELECT json_group_array(s.reps) FROM sets s WHERE s.session_entry_id = se.id
            AND s.deleted_at IS NULL AND s.set_type <> 'warmup') AS reps
       FROM session_entries se WHERE se.session_id = ? AND se.deleted_at IS NULL`,
      [sessionId],
    );
    const seeds = planFromSession(
      rows.map((r) => ({
        position: r.position,
        exerciseId: r.exercise_id,
        variationId: r.variation_id,
        status: r.status,
        workingReps: r.reps ? (JSON.parse(r.reps) as (number | null)[]) : [],
      })),
    );
    const planId = newId();
    const now = nowIso();
    await tx.execute(
      `INSERT INTO plans (id, owner_id, name, visibility, reminder_enabled, created_at, updated_at)
       VALUES (?, ?, ?, 'private', 0, ?, ?)`,
      [planId, userId, name.trim().slice(0, 80) || 'New plan', now, now],
    );
    for (const s of seeds) {
      await tx.execute(
        `INSERT INTO plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id,
           target_sets, target_reps_min, target_reps_max, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId(),
          userId,
          planId,
          s.position,
          s.exerciseId,
          s.preferredVariationId,
          s.targetSets === null ? null : Math.min(s.targetSets, 50),
          s.targetRepsMin,
          s.targetRepsMax,
          now,
          now,
        ],
      );
    }
    return planId;
  });
}

/** Private, or visible to every friend (FR-100). Specific shares are separate (plan_shares). */
export async function setPlanVisibility(planId: string, visibility: 'private' | 'friends') {
  await db.execute('UPDATE plans SET visibility = ? WHERE id = ?', [visibility, planId]);
}
