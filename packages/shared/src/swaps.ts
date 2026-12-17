// Gym availability and ranked swap suggestions (US8, FR-082–084, flows.md 4).

export interface GymEquipment {
  /** False = equipment never set up: nothing is filtered (US8 scenario 4). */
  configured: boolean;
  equipmentIds: ReadonlySet<string>;
}

export interface SwapCandidate {
  variationId: string;
  exerciseId: string;
  name: string;
  equipmentIds: string[];
  usesBodyweight: boolean;
  primaryMuscles: number[];
  /** When the user last did this variation, or null. */
  lastUsedAt: string | null;
}

/** Bodyweight and equipment-free variations work anywhere. */
export function isAvailable(
  c: Pick<SwapCandidate, 'equipmentIds' | 'usesBodyweight'>,
  gym: GymEquipment | null,
): boolean {
  if (!gym || !gym.configured || c.usesBodyweight || c.equipmentIds.length === 0) return true;
  return c.equipmentIds.every((id) => gym.equipmentIds.has(id));
}

/** Equipment a variation needs that the gym lacks (for "Not at this gym"). */
export function missingEquipment(
  c: Pick<SwapCandidate, 'equipmentIds' | 'usesBodyweight'>,
  gym: GymEquipment | null,
): string[] {
  if (isAvailable(c, gym)) return [];
  return c.equipmentIds.filter((id) => !gym!.equipmentIds.has(id));
}

export interface SwapGroups {
  fromPlan: (SwapCandidate & { available: boolean })[];
  sameExercise: SwapCandidate[];
  sameMuscles: SwapCandidate[];
}

/** Used variations first, most recent first; then by name. */
function byHistory(a: SwapCandidate, b: SwapCandidate): number {
  if (a.lastUsedAt && b.lastUsedAt) return b.lastUsedAt.localeCompare(a.lastUsedAt);
  if (a.lastUsedAt) return -1;
  if (b.lastUsedAt) return 1;
  return a.name.localeCompare(b.name);
}

/**
 * FR-083 order: the plan's alternatives (in the user's order), other
 * variations of the same exercise available here, then other exercises that
 * share a primary muscle and are available here. History ranks higher within
 * a group. Each variation appears once.
 */
export function rankSwaps(input: {
  current: { variationId: string; exerciseId: string; primaryMuscles: number[] };
  alternativeIds: string[];
  candidates: SwapCandidate[];
  gym: GymEquipment | null;
  limit?: number;
}): SwapGroups {
  const { current, alternativeIds, candidates, gym, limit = 15 } = input;
  const byId = new Map(candidates.map((c) => [c.variationId, c]));
  const seen = new Set<string>([current.variationId]);

  const fromPlan: SwapGroups['fromPlan'] = [];
  for (const id of alternativeIds) {
    const c = byId.get(id);
    if (!c || seen.has(id)) continue;
    seen.add(id);
    fromPlan.push({ ...c, available: isAvailable(c, gym) });
  }

  const pick = (match: (c: SwapCandidate) => boolean) => {
    const list = candidates.filter(
      (c) => !seen.has(c.variationId) && match(c) && isAvailable(c, gym),
    );
    list.sort(byHistory);
    const top = list.slice(0, limit);
    for (const c of top) seen.add(c.variationId);
    return top;
  };
  const primary = new Set(current.primaryMuscles);
  const sameExercise = pick((c) => c.exerciseId === current.exerciseId);
  const sameMuscles = pick(
    (c) => c.exerciseId !== current.exerciseId && c.primaryMuscles.some((m) => primary.has(m)),
  );
  return { fromPlan, sameExercise, sameMuscles };
}

/** Equipment a variation uses that a gym hasn't listed yet (FR-084). */
export function equipmentToLearn(
  variationEquipmentIds: string[],
  gymEquipmentIds: ReadonlySet<string>,
): string[] {
  return [...new Set(variationEquipmentIds)].filter((id) => !gymEquipmentIds.has(id));
}
