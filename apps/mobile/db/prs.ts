// Personal records on the phone (US5, FR-041–042, flows.md 3 and 8). Records
// are rebuilt from a variation's sets after every change, so edits, deletes
// and back-dating stay correct. Row ids are deterministic (prRecordId), so a
// rebuild updates rows in place on every device.
import type { Transaction } from '@powersync/react-native';
import { prRecordId, rebuildPRs, type PrRecord, type WeightUnit } from '@lymbr/shared';
import { nowIso } from './database';

type Tx = Transaction;

interface StoredRecord {
  id: string;
  record_type: string;
  unit_group: string;
  set_id: string | null;
  session_id: string;
  weight_kg: number | null;
  stack_level: number | null;
  reps: number | null;
  volume_kg: number | null;
  stack_volume: number | null;
  achieved_on: string;
  superseded_at: string | null;
  improved: number;
  deleted_at: string | null;
}

const same = (a: StoredRecord, r: PrRecord) =>
  a.deleted_at === null &&
  a.record_type === r.recordType &&
  a.unit_group === r.unitGroup &&
  a.set_id === r.setId &&
  a.session_id === r.sessionId &&
  a.weight_kg === r.weightKg &&
  a.stack_level === r.stackLevel &&
  a.reps === r.reps &&
  a.volume_kg === r.volumeKg &&
  a.stack_volume === r.stackVolume &&
  a.achieved_on === r.achievedOn &&
  a.superseded_at === r.supersededAt &&
  !!a.improved === r.improved;

/** Rebuilds one variation's records and returns them (oldest first). */
export async function rebuildVariationPRs(
  tx: Tx,
  ownerId: string,
  variationId: string,
): Promise<PrRecord[]> {
  const sets = await tx.getAll<{
    id: string;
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
    `SELECT s.id, s.session_id, ss.local_date, s.completed_at, s.set_type, s.weight_value, s.weight_unit,
       s.weight_kg, s.reps, ss.status
     FROM sets s JOIN sessions ss ON ss.id = s.session_id
     WHERE s.variation_id = ? AND s.owner_id = ? AND s.deleted_at IS NULL AND ss.deleted_at IS NULL`,
    [variationId, ownerId],
  );
  const records = rebuildPRs(
    sets.map((s) => ({
      id: s.id,
      sessionId: s.session_id,
      localDate: s.local_date,
      completedAt: s.completed_at,
      setType: s.set_type,
      weightValue: s.weight_value,
      weightUnit: s.weight_unit,
      weightKg: s.weight_kg,
      reps: s.reps,
      sessionFinished: s.status === 'finished',
    })),
  );

  const stored = await tx.getAll<StoredRecord>(
    'SELECT * FROM personal_records WHERE variation_id = ? AND owner_id = ?',
    [variationId, ownerId],
  );
  const byId = new Map(stored.map((r) => [r.id, r]));
  const keep = new Set<string>();
  const now = nowIso();
  for (const r of records) {
    const id = prRecordId(ownerId, variationId, r);
    keep.add(id);
    const values = [
      r.recordType,
      r.unitGroup,
      r.setId,
      r.sessionId,
      r.weightKg,
      r.stackLevel,
      r.reps,
      r.volumeKg,
      r.stackVolume,
      r.achievedOn,
      r.supersededAt,
      r.improved ? 1 : 0,
    ];
    const existing = byId.get(id);
    if (!existing) {
      await tx.execute(
        `INSERT INTO personal_records (id, owner_id, variation_id, record_type, unit_group, set_id, session_id,
           weight_kg, stack_level, reps, volume_kg, stack_volume, achieved_on, superseded_at, improved,
           created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, ownerId, variationId, ...values, now, now],
      );
    } else if (!same(existing, r)) {
      await tx.execute(
        `UPDATE personal_records SET record_type = ?, unit_group = ?, set_id = ?, session_id = ?, weight_kg = ?,
           stack_level = ?, reps = ?, volume_kg = ?, stack_volume = ?, achieved_on = ?, superseded_at = ?,
           improved = ?, deleted_at = NULL WHERE id = ?`,
        [...values, id],
      );
    }
  }
  for (const r of stored) {
    if (!keep.has(r.id) && r.deleted_at === null) {
      await tx.execute('UPDATE personal_records SET deleted_at = ? WHERE id = ?', [now, r.id]);
    }
  }
  return records;
}

/** Rebuilds every variation used in a session (finish, delete, re-date). */
export async function rebuildSessionPRs(tx: Tx, ownerId: string, sessionId: string) {
  const variations = await tx.getAll<{ variation_id: string }>(
    'SELECT DISTINCT variation_id FROM sets WHERE session_id = ?',
    [sessionId],
  );
  const all: PrRecord[] = [];
  for (const v of variations) all.push(...(await rebuildVariationPRs(tx, ownerId, v.variation_id)));
  return all;
}
