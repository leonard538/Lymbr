// Personal records (US5, FR-041, flows.md 3 and 8). PRs are always rebuilt
// from a variation's sets, never patched by hand, so edits, deletes and
// back-dating stay correct. Warm-ups never count. kg and lb are compared in
// kg; machine stack levels are compared only with other stack levels.
import { formatNumber, fromKg, type MassUnit, type WeightUnit } from './units.js';
import { uuidV5 } from './uuid.js';

export type RecordType = 'heaviest' | 'rep_at_weight' | 'session_volume';
export type UnitGroup = 'mass' | 'stack';

export interface PrSet {
  id: string;
  sessionId: string;
  /** The session's local date; orders history. */
  localDate: string;
  completedAt: string;
  setType: string;
  weightValue: number | null;
  weightUnit: WeightUnit | null;
  weightKg: number | null;
  reps: number | null;
  /** Session volume is judged once the session is finished (flows.md 5). */
  sessionFinished: boolean;
}

export interface PrRecord {
  recordType: RecordType;
  unitGroup: UnitGroup;
  /** Null for session volume. */
  setId: string | null;
  sessionId: string;
  weightKg: number | null;
  stackLevel: number | null;
  reps: number | null;
  volumeKg: number | null;
  stackVolume: number | null;
  achievedOn: string;
  /** completedAt of the set (or the session's last set) that made it. */
  achievedAt: string;
  /** When it was beaten; null = current record. */
  supersededAt: string | null;
  /** True when it beat an earlier record. The first record is not celebrated. */
  improved: boolean;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

function bySetOrder(a: PrSet, b: PrSet): number {
  return (
    a.localDate.localeCompare(b.localDate) ||
    a.completedAt.localeCompare(b.completedAt) ||
    a.id.localeCompare(b.id)
  );
}

/** The load a set is compared on, or null when it has none. */
function loadOf(set: PrSet): { group: UnitGroup; value: number } | null {
  if (set.weightUnit === 'stack') {
    return set.weightValue === null ? null : { group: 'stack', value: set.weightValue };
  }
  return set.weightKg === null ? null : { group: 'mass', value: round3(set.weightKg) };
}

const counts = (set: PrSet) => set.setType !== 'warmup' && (set.reps === null || set.reps > 0);

/** Full PR history for one variation, oldest first. Idempotent. */
export function rebuildPRs(sets: PrSet[]): PrRecord[] {
  const ordered = [...sets].sort(bySetOrder);
  const records: PrRecord[] = [];
  const current = new Map<string, PrRecord>();

  const offer = (key: string, record: PrRecord, beats: (prev: PrRecord) => boolean) => {
    const prev = current.get(key);
    if (prev && !beats(prev)) return;
    if (prev) prev.supersededAt = record.achievedAt;
    record.improved = prev !== undefined;
    records.push(record);
    current.set(key, record);
  };

  // Sessions in the order they first appear in history.
  const sessions: PrSet[][] = [];
  const bySession = new Map<string, PrSet[]>();
  for (const set of ordered) {
    let list = bySession.get(set.sessionId);
    if (!list) {
      list = [];
      bySession.set(set.sessionId, list);
      sessions.push(list);
    }
    list.push(set);
  }

  for (const sessionSets of sessions) {
    const volume = { mass: 0, stack: 0 };
    for (const set of sessionSets) {
      const load = loadOf(set);
      if (!load || !counts(set)) continue;
      const base = {
        unitGroup: load.group,
        sessionId: set.sessionId,
        weightKg: load.group === 'mass' ? load.value : null,
        stackLevel: load.group === 'stack' ? load.value : null,
        volumeKg: null,
        stackVolume: null,
        achievedOn: set.localDate,
        achievedAt: set.completedAt,
        supersededAt: null,
        improved: false,
      };
      offer(
        `heaviest:${load.group}`,
        { ...base, recordType: 'heaviest', setId: set.id, reps: set.reps },
        (prev) => load.value > (prev.weightKg ?? prev.stackLevel)!,
      );
      if (set.reps !== null) {
        offer(
          `reps:${load.group}:${load.value}`,
          { ...base, recordType: 'rep_at_weight', setId: set.id, reps: set.reps },
          (prev) => set.reps! > prev.reps!,
        );
        if (load.value > 0) volume[load.group] += load.value * set.reps;
      }
    }

    const last = sessionSets[sessionSets.length - 1]!;
    if (!last.sessionFinished) continue;
    for (const group of ['mass', 'stack'] as const) {
      const total = round2(volume[group]);
      if (total <= 0) continue;
      offer(
        `volume:${group}`,
        {
          recordType: 'session_volume',
          unitGroup: group,
          setId: null,
          sessionId: last.sessionId,
          weightKg: null,
          stackLevel: null,
          reps: null,
          volumeKg: group === 'mass' ? total : null,
          stackVolume: group === 'stack' ? total : null,
          achievedOn: last.localDate,
          achievedAt: last.completedAt,
          supersededAt: null,
          improved: false,
        },
        (prev) => total > (prev.volumeKg ?? prev.stackVolume)!,
      );
    }
  }
  return records;
}

/** Records a just-saved set earned that deserve a celebration. */
export function celebrationsForSet(records: PrRecord[], setId: string): PrRecord[] {
  return records.filter((r) => r.setId === setId && r.improved);
}

/** New bests from a session, shown on the finish summary. */
export function sessionBests(records: PrRecord[], sessionId: string): PrRecord[] {
  return records.filter((r) => r.sessionId === sessionId && r.improved);
}

/** Stable id per record, so a rebuild updates rows instead of duplicating them. */
export function prRecordId(ownerId: string, variationId: string, r: PrRecord): string {
  return uuidV5(
    `pr|${ownerId}|${variationId}|${r.recordType}|${r.unitGroup}|${r.setId ?? r.sessionId}`,
  );
}

const typeLabels: Record<RecordType, string> = {
  heaviest: 'Heaviest',
  rep_at_weight: 'Reps',
  session_volume: 'Volume',
};

/** `Heaviest 55 lb`, `Reps 8 at 24.95 kg`, `Volume Stack 240`. */
export function formatRecord(r: PrRecord, unit: MassUnit): string {
  const label = typeLabels[r.recordType];
  const load =
    r.unitGroup === 'stack'
      ? `Stack ${formatNumber(r.stackLevel ?? r.stackVolume!)}`
      : `${formatNumber(fromKg(r.weightKg ?? r.volumeKg!, unit), 1)} ${unit}`;
  if (r.recordType === 'rep_at_weight') return `${label} ${r.reps} at ${load}`;
  return `${label} ${load}`;
}
