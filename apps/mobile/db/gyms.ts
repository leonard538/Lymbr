// Gyms (US8, FR-080–084): a name and the equipment there. A gym whose
// equipment was never set up filters nothing. Rows are soft deleted; a
// re-added item revives its old row (one row per gym and equipment).
import type { Transaction } from '@powersync/react-native';
import { equipmentToLearn } from '@lymbr/shared';
import { db, newId, nowIso } from './database';

type Tx = Transaction;

export async function createGym(userId: string, name: string): Promise<string> {
  const id = newId();
  await db.execute(
    `INSERT INTO gyms (id, owner_id, name, equipment_configured, created_at, updated_at)
     VALUES (?, ?, ?, 0, ?, ?)`,
    [id, userId, name.trim(), nowIso(), nowIso()],
  );
  return id;
}

async function setEquipment(
  tx: Tx,
  userId: string,
  gymId: string,
  equipmentIds: string[],
  learned: boolean,
) {
  const rows = await tx.getAll<{ id: string; equipment_id: string; deleted_at: string | null }>(
    'SELECT id, equipment_id, deleted_at FROM gym_equipment WHERE gym_id = ?',
    [gymId],
  );
  const byEquipment = new Map(rows.map((r) => [r.equipment_id, r]));
  const now = nowIso();
  for (const equipmentId of equipmentIds) {
    const row = byEquipment.get(equipmentId);
    if (!row) {
      await tx.execute(
        `INSERT INTO gym_equipment (id, owner_id, gym_id, equipment_id, learned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [newId(), userId, gymId, equipmentId, learned ? 1 : 0, now, now],
      );
    } else if (row.deleted_at) {
      await tx.execute('UPDATE gym_equipment SET deleted_at = NULL, learned = ? WHERE id = ?', [
        learned ? 1 : 0,
        row.id,
      ]);
    }
  }
}

/** Saves the gym editor: name, and exactly these equipment items. */
export async function saveGym(userId: string, gymId: string, name: string, equipmentIds: string[]) {
  await db.writeTransaction(async (tx) => {
    await tx.execute('UPDATE gyms SET name = ?, equipment_configured = 1 WHERE id = ?', [
      name.trim(),
      gymId,
    ]);
    const wanted = new Set(equipmentIds);
    await tx.execute(
      `UPDATE gym_equipment SET deleted_at = ? WHERE gym_id = ? AND deleted_at IS NULL
       AND equipment_id NOT IN (${equipmentIds.map(() => '?').join(',') || "''"})`,
      [nowIso(), gymId, ...wanted],
    );
    // Items ticked by hand are no longer "learned".
    await setEquipment(tx, userId, gymId, [...wanted], false);
    if (wanted.size > 0) {
      await tx.execute(
        `UPDATE gym_equipment SET learned = 0 WHERE gym_id = ? AND learned = 1 AND deleted_at IS NULL
         AND equipment_id IN (${[...wanted].map(() => '?').join(',')})`,
        [gymId, ...wanted],
      );
    }
  });
}

export async function deleteGym(gymId: string) {
  await db.writeTransaction(async (tx) => {
    const now = nowIso();
    await tx.execute(
      'UPDATE gym_equipment SET deleted_at = ? WHERE gym_id = ? AND deleted_at IS NULL',
      [now, gymId],
    );
    await tx.execute('UPDATE gyms SET deleted_at = ? WHERE id = ?', [now, gymId]);
  });
}

/** Custom equipment the user adds (always theirs; never library rows). */
export async function createCustomEquipment(userId: string, name: string): Promise<string> {
  const id = newId();
  await db.execute(
    'INSERT INTO equipment (id, owner_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [id, userId, name.trim(), nowIso(), nowIso()],
  );
  return id;
}

export async function setSessionGym(sessionId: string, gymId: string | null) {
  await db.writeTransaction(async (tx) => {
    await tx.execute('UPDATE sessions SET gym_id = ? WHERE id = ?', [gymId, sessionId]);
    if (gymId) await tx.execute('UPDATE gyms SET last_used_at = ? WHERE id = ?', [nowIso(), gymId]);
  });
}

/** FR-084: using a variation at a gym marks its equipment as available there. */
export async function learnGymEquipment(
  tx: Tx,
  userId: string,
  sessionId: string,
  variationId: string,
) {
  const session = await tx.getOptional<{ gym_id: string | null }>(
    'SELECT gym_id FROM sessions WHERE id = ?',
    [sessionId],
  );
  if (!session?.gym_id) return;
  const needed = await tx.getAll<{ equipment_id: string }>(
    'SELECT equipment_id FROM variation_equipment WHERE variation_id = ? AND deleted_at IS NULL',
    [variationId],
  );
  if (needed.length === 0) return;
  const have = await tx.getAll<{ equipment_id: string }>(
    'SELECT equipment_id FROM gym_equipment WHERE gym_id = ? AND deleted_at IS NULL',
    [session.gym_id],
  );
  const missing = equipmentToLearn(
    needed.map((n) => n.equipment_id),
    new Set(have.map((h) => h.equipment_id)),
  );
  if (missing.length > 0) await setEquipment(tx, userId, session.gym_id, missing, true);
}

/** The default gym for a new session: the one used last (FR-082). */
export async function lastUsedGymId(): Promise<string | null> {
  const row = await db.getOptional<{ id: string }>(
    `SELECT id FROM gyms WHERE deleted_at IS NULL
     ORDER BY last_used_at IS NULL, last_used_at DESC, created_at DESC LIMIT 1`,
  );
  return row?.id ?? null;
}
