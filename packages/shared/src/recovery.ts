// Recovery estimate (US9, FR-073–074, flows.md 9). A transparent guide, not
// medical advice: every adjustment is listed as a reason.
import { variationMuscles, type MuscleRow } from './muscles.js';
import { PRIMARY_WEIGHT, SECONDARY_WEIGHT } from './volume.js';

export interface RecoveryRules {
  baseHours: number;
  highHours: number;
  highVolumeSets: number;
  perSorenessLevelHours: number;
  floorHours: number;
  readinessHours: Record<number, number>;
}

/** FR-074 defaults. */
export const RECOVERY: RecoveryRules = {
  baseHours: 48,
  highHours: 72,
  highVolumeSets: 6,
  perSorenessLevelHours: 24,
  floorHours: 24,
  readinessHours: { 1: 24, 2: 12, 3: 0, 4: -6, 5: -12 },
};

export type RecoveryOverride = 'recovered' | 'not_recovered';

export interface TrainedSet {
  sessionId: string;
  /** When the session ended (or the set was done, for an open session). */
  endedAt: string;
  setType: string;
  exerciseMuscles: MuscleRow[];
  variationMuscles: MuscleRow[];
}

export interface SorenessInput {
  muscleGroupId: number;
  soreness: number | null;
  override: RecoveryOverride | null;
  recordedAt: string;
}

export interface ReadinessInput {
  readiness: number;
  recordedAt: string;
}

export interface RecoveryEstimate {
  muscleGroupId: number;
  lastTrainedAt: string;
  windowHours: number;
  hoursLeft: number;
  manual: RecoveryOverride | null;
  reasons: string[];
}

const HOUR = 3_600_000;
const signed = (h: number) => (h >= 0 ? `+${h} h` : `−${-h} h`);

function latestAfter<T extends { recordedAt: string }>(items: T[], after: string): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.recordedAt < after) continue;
    if (!best || item.recordedAt > best.recordedAt) best = item;
  }
  return best;
}

/**
 * Per trained muscle: the window after its most recent session and the hours
 * left. Soreness, readiness and overrides count only when recorded after that
 * session, so last week's soreness doesn't stretch today's estimate.
 */
export function estimateRecovery(
  sets: TrainedSet[],
  soreness: SorenessInput[],
  readiness: ReadinessInput[],
  now: Date,
  rules: RecoveryRules = RECOVERY,
): Map<number, RecoveryEstimate> {
  // Weighted sets and failure sets per (muscle, session).
  type Training = { muscleGroupId: number; endedAt: string; sets: number; failure: number };
  const perSession = new Map<string, Training>();
  for (const set of sets) {
    if (set.setType === 'warmup') continue;
    for (const m of variationMuscles(set.exerciseMuscles, set.variationMuscles)) {
      const key = `${m.muscleGroupId}|${set.sessionId}`;
      const entry = perSession.get(key) ?? {
        muscleGroupId: m.muscleGroupId,
        endedAt: set.endedAt,
        sets: 0,
        failure: 0,
      };
      entry.sets += m.role === 'primary' ? PRIMARY_WEIGHT : SECONDARY_WEIGHT;
      if (set.setType === 'failure') entry.failure += 1;
      perSession.set(key, entry);
    }
  }
  // The most recent session per muscle decides the window.
  const latest = new Map<number, Training>();
  for (const t of perSession.values()) {
    const cur = latest.get(t.muscleGroupId);
    if (!cur || t.endedAt > cur.endedAt) latest.set(t.muscleGroupId, t);
  }

  const result = new Map<number, RecoveryEstimate>();
  for (const [muscleGroupId, t] of latest) {
    const reasons: string[] = [];
    let window: number;
    if (t.failure > 0) {
      window = rules.highHours;
      reasons.push(`${t.failure} ${t.failure === 1 ? 'set' : 'sets'} to failure: ${window} h`);
    } else if (t.sets >= rules.highVolumeSets) {
      window = rules.highHours;
      reasons.push(`High volume (${t.sets} sets): ${window} h`);
    } else {
      window = rules.baseHours;
      reasons.push(`Moderate volume (${t.sets} sets): ${window} h`);
    }

    const mine = soreness.filter((s) => s.muscleGroupId === muscleGroupId);
    const sore = latestAfter(
      mine.filter((s) => s.soreness !== null),
      t.endedAt,
    );
    if (sore && sore.soreness! > 1) {
      const add = (sore.soreness! - 1) * rules.perSorenessLevelHours;
      window += add;
      reasons.push(`Soreness ${sore.soreness}: ${signed(add)}`);
    }
    const ready = latestAfter(readiness, t.endedAt);
    const readyAdd = ready ? (rules.readinessHours[ready.readiness] ?? 0) : 0;
    if (ready && readyAdd !== 0) {
      window += readyAdd;
      reasons.push(`Readiness ${ready.readiness}: ${signed(readyAdd)}`);
    }
    if (window < rules.floorHours) {
      window = rules.floorHours;
      reasons.push(`Never under ${rules.floorHours} h`);
    }

    const elapsed = (now.getTime() - new Date(t.endedAt).getTime()) / HOUR;
    let hoursLeft = Math.max(0, window - elapsed);
    const override = latestAfter(
      mine.filter((s) => s.override !== null),
      t.endedAt,
    );
    const manual = override?.override ?? null;
    if (manual === 'recovered') {
      hoursLeft = 0;
      reasons.splice(0, reasons.length, 'Marked by you');
    } else if (manual === 'not_recovered') {
      reasons.push('Marked not recovered by you');
    }
    result.set(muscleGroupId, {
      muscleGroupId,
      lastTrainedAt: t.endedAt,
      windowHours: window,
      hoursLeft,
      manual,
      reasons,
    });
  }
  return result;
}

/** `Ready`, `About 5 h`, `About 2 days`, `Not recovered`. */
export function formatRecovery(estimate: RecoveryEstimate | undefined): string {
  if (!estimate) return '–';
  if (estimate.manual === 'not_recovered') return 'Not recovered';
  const h = estimate.hoursLeft;
  if (h <= 0) return 'Ready';
  if (h < 24) return `About ${Math.ceil(h)} h`;
  const days = Math.round(h / 24);
  return `About ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Ready means no hours left and not marked otherwise. */
export function isRecovered(estimate: RecoveryEstimate | undefined): boolean {
  return !estimate || (estimate.manual !== 'not_recovered' && estimate.hoursLeft <= 0);
}
