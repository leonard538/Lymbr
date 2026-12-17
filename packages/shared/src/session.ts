// Session and plan logic (flows.md sections 2, 4, 5 and 10). Pure functions:
// the app reads rows, calls these, then writes the result in one transaction.

export interface PlanEntryLike {
  id: string;
  position: number;
  exerciseId: string;
  preferredVariationId: string;
  targetSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  /** Alternative variation ids in order of preference. */
  alternativeVariationIds: string[];
}

export type EntryOrigin = 'planned' | 'added';
export type EntryStatus = 'pending' | 'done' | 'skipped';

export interface SessionEntryLike {
  id: string;
  position: number;
  exerciseId: string;
  variationId: string;
  planEntryId: string | null;
  swappedFromVariationId: string | null;
  origin: EntryOrigin;
  status: EntryStatus;
}

export interface SessionEntrySeed {
  position: number;
  exerciseId: string;
  variationId: string;
  planEntryId: string | null;
  targetSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
}

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

/** Snapshot of a plan for a new session: every entry, in plan order. */
export function entriesFromPlan(planEntries: PlanEntryLike[]): SessionEntrySeed[] {
  return [...planEntries].sort(byPosition).map((e, i) => ({
    position: i,
    exerciseId: e.exerciseId,
    variationId: e.preferredVariationId,
    planEntryId: e.id,
    targetSets: e.targetSets,
    targetRepsMin: e.targetRepsMin,
    targetRepsMax: e.targetRepsMax,
  }));
}

export interface RepeatSourceEntry extends SessionEntryLike {
  setCount: number;
}

/** "Repeat": the past session's non-skipped entries; target sets = sets done. */
export function entriesFromSession(entries: RepeatSourceEntry[]): SessionEntrySeed[] {
  return [...entries]
    .filter((e) => e.status !== 'skipped')
    .sort(byPosition)
    .map((e, i) => ({
      position: i,
      exerciseId: e.exerciseId,
      variationId: e.variationId,
      planEntryId: null,
      targetSets: e.setCount > 0 ? e.setCount : null,
      targetRepsMin: null,
      targetRepsMax: null,
    }));
}

/** Swapping changes the variation and remembers the plan's original. */
export function swapEntry(
  entry: Pick<SessionEntryLike, 'variationId' | 'swappedFromVariationId' | 'origin'>,
  newVariationId: string,
): { variationId: string; swappedFromVariationId: string | null } {
  if (entry.origin === 'added') {
    return { variationId: newVariationId, swappedFromVariationId: null };
  }
  const original = entry.swappedFromVariationId ?? entry.variationId;
  return {
    variationId: newVariationId,
    swappedFromVariationId: newVariationId === original ? null : original,
  };
}

export interface PlanEntryUpdate {
  planEntryId: string;
  position: number;
  exerciseId: string;
  preferredVariationId: string;
  alternativeVariationIds: string[];
}

export interface PlanEntryAddition {
  position: number;
  exerciseId: string;
  variationId: string;
}

export interface PlanChanges {
  updates: PlanEntryUpdate[];
  additions: PlanEntryAddition[];
  /** True when saving would change the plan at all. */
  hasChanges: boolean;
}

/**
 * Maps a finished session back onto its plan (flows.md section 5, step 3):
 * - swapped variation → preferred; the old preferred moves to the front of the alternatives;
 * - skipped → kept in the plan;
 * - added → appended where it was done;
 * - new order → applied.
 * Plan entries the session no longer has (removed during the session) keep
 * their place at the end: removals happen only in the plan editor.
 */
export function planChangesFromSession(
  planEntries: PlanEntryLike[],
  sessionEntries: SessionEntryLike[],
): PlanChanges {
  const planById = new Map(planEntries.map((e) => [e.id, e]));
  const used = new Set<string>();
  const updates: PlanEntryUpdate[] = [];
  const additions: PlanEntryAddition[] = [];
  let position = 0;

  for (const entry of [...sessionEntries].sort(byPosition)) {
    const planEntry = entry.planEntryId ? planById.get(entry.planEntryId) : undefined;
    if (planEntry && !used.has(planEntry.id)) {
      used.add(planEntry.id);
      const swapped = entry.variationId !== planEntry.preferredVariationId;
      updates.push({
        planEntryId: planEntry.id,
        position: position++,
        exerciseId: swapped ? entry.exerciseId : planEntry.exerciseId,
        preferredVariationId: entry.variationId,
        alternativeVariationIds: swapped
          ? [
              planEntry.preferredVariationId,
              ...planEntry.alternativeVariationIds.filter(
                (v) => v !== entry.variationId && v !== planEntry.preferredVariationId,
              ),
            ]
          : planEntry.alternativeVariationIds,
      });
    } else if (entry.origin === 'added') {
      additions.push({
        position: position++,
        exerciseId: entry.exerciseId,
        variationId: entry.variationId,
      });
    }
  }

  for (const planEntry of [...planEntries].sort(byPosition)) {
    if (used.has(planEntry.id)) continue;
    updates.push({
      planEntryId: planEntry.id,
      position: position++,
      exerciseId: planEntry.exerciseId,
      preferredVariationId: planEntry.preferredVariationId,
      alternativeVariationIds: planEntry.alternativeVariationIds,
    });
  }

  const hasChanges =
    additions.length > 0 ||
    updates.some((u) => {
      const p = planById.get(u.planEntryId)!;
      return (
        u.preferredVariationId !== p.preferredVariationId ||
        u.position !== [...planEntries].sort(byPosition).indexOf(p)
      );
    });

  return { updates, additions, hasChanges };
}

export interface SessionSummary {
  exercises: number;
  sets: number;
  swapped: number;
  skipped: number;
}

export function summarizeSession(
  entries: Pick<SessionEntryLike, 'id' | 'status' | 'swappedFromVariationId'>[],
  sets: { sessionEntryId: string }[],
): SessionSummary {
  const withSets = new Set(sets.map((s) => s.sessionEntryId));
  return {
    exercises: entries.filter((e) => withSets.has(e.id)).length,
    sets: sets.length,
    swapped: entries.filter((e) => e.swappedFromVariationId !== null).length,
    skipped: entries.filter((e) => e.status === 'skipped').length,
  };
}

/** `3 × 8–10`, `3 sets`, `8–10 reps`, or null when there is no target. */
export function formatTarget(
  sets: number | null,
  repsMin: number | null,
  repsMax: number | null,
): string | null {
  const reps =
    repsMin !== null && repsMax !== null && repsMin !== repsMax
      ? `${repsMin}–${repsMax}`
      : ((repsMin ?? repsMax)?.toString() ?? null);
  if (sets !== null && reps !== null) return `${sets} × ${reps}`;
  if (sets !== null) return `${sets} ${sets === 1 ? 'set' : 'sets'}`;
  if (reps !== null) return `${reps} reps`;
  return null;
}

export interface SaveAsPlanSource {
  position: number;
  exerciseId: string;
  variationId: string;
  status: EntryStatus;
  /** Reps of the entry's working sets (warm-ups left out). */
  workingReps: (number | null)[];
}

export interface PlanEntrySeed {
  position: number;
  exerciseId: string;
  preferredVariationId: string;
  targetSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
}

/**
 * "Save as plan" (US13, flows.md 10): the variations actually used, target
 * sets = working sets done, rep range = lowest to highest reps done.
 */
export function planFromSession(entries: SaveAsPlanSource[]): PlanEntrySeed[] {
  return [...entries]
    .filter((e) => e.status !== 'skipped')
    .sort(byPosition)
    .map((e, i) => {
      const reps = e.workingReps.filter((r): r is number => r !== null && r > 0);
      return {
        position: i,
        exerciseId: e.exerciseId,
        preferredVariationId: e.variationId,
        targetSets: e.workingReps.length > 0 ? e.workingReps.length : null,
        targetRepsMin: reps.length > 0 ? Math.min(...reps) : null,
        targetRepsMax: reps.length > 0 ? Math.max(...reps) : null,
      };
    });
}
