import {
  entriesFromPlan,
  entriesFromSession,
  formatTarget,
  planChangesFromSession,
  summarizeSession,
  swapEntry,
  type PlanEntryLike,
  type SessionEntryLike,
} from './session.js';

// Push Day: Smith incline (alt: DB incline), machine press, cable fly.
const plan: PlanEntryLike[] = [
  {
    id: 'p2',
    position: 1,
    exerciseId: 'chestpress',
    preferredVariationId: 'machine',
    targetSets: 3,
    targetRepsMin: 10,
    targetRepsMax: 12,
    alternativeVariationIds: [],
  },
  {
    id: 'p1',
    position: 0,
    exerciseId: 'incline',
    preferredVariationId: 'smith',
    targetSets: 3,
    targetRepsMin: 8,
    targetRepsMax: 10,
    alternativeVariationIds: ['db', 'barbell'],
  },
  {
    id: 'p3',
    position: 2,
    exerciseId: 'fly',
    preferredVariationId: 'cable',
    targetSets: null,
    targetRepsMin: null,
    targetRepsMax: null,
    alternativeVariationIds: [],
  },
];

const fromPlan = (over: Partial<SessionEntryLike>[] = []): SessionEntryLike[] =>
  entriesFromPlan(plan).map((seed, i) => ({
    id: `s${i}`,
    position: seed.position,
    exerciseId: seed.exerciseId,
    variationId: seed.variationId,
    planEntryId: seed.planEntryId,
    swappedFromVariationId: null,
    origin: 'planned',
    status: 'pending',
    ...over[i],
  }));

describe('starting a session', () => {
  it('copies the plan in order with its targets (US1 scenario 1)', () => {
    const seeds = entriesFromPlan(plan);
    expect(seeds.map((s) => s.variationId)).toEqual(['smith', 'machine', 'cable']);
    expect(seeds[0]).toMatchObject({
      position: 0,
      planEntryId: 'p1',
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
    });
  });

  it('repeats a past session without its skipped entries', () => {
    const seeds = entriesFromSession([
      { ...fromPlan()[1]!, position: 1, setCount: 3 },
      { ...fromPlan()[0]!, position: 0, setCount: 0 },
      { ...fromPlan()[2]!, status: 'skipped', setCount: 0 },
    ]);
    expect(seeds.map((s) => [s.variationId, s.targetSets, s.planEntryId])).toEqual([
      ['smith', null, null],
      ['machine', 3, null],
    ]);
  });
});

describe('swapEntry', () => {
  it('remembers the plan variation', () => {
    const entry = {
      variationId: 'smith',
      swappedFromVariationId: null,
      origin: 'planned' as const,
    };
    const once = swapEntry(entry, 'db');
    expect(once).toEqual({ variationId: 'db', swappedFromVariationId: 'smith' });
    expect(swapEntry({ ...entry, ...once }, 'barbell')).toEqual({
      variationId: 'barbell',
      swappedFromVariationId: 'smith',
    });
    expect(swapEntry({ ...entry, ...once }, 'smith')).toEqual({
      variationId: 'smith',
      swappedFromVariationId: null,
    });
  });

  it('never marks an added entry as swapped', () => {
    expect(
      swapEntry({ variationId: 'a', swappedFromVariationId: null, origin: 'added' }, 'b'),
    ).toEqual({
      variationId: 'b',
      swappedFromVariationId: null,
    });
  });
});

describe('planChangesFromSession', () => {
  it('finds nothing to save when the session followed the plan', () => {
    expect(planChangesFromSession(plan, fromPlan()).hasChanges).toBe(false);
  });

  it('does not save skips (they stay in the plan)', () => {
    expect(planChangesFromSession(plan, fromPlan([{}, {}, { status: 'skipped' }])).hasChanges).toBe(
      false,
    );
  });

  it('makes a swapped variation preferred and keeps the old one as first alternative', () => {
    const changes = planChangesFromSession(
      plan,
      fromPlan([{ variationId: 'db', swappedFromVariationId: 'smith' }]),
    );
    expect(changes.hasChanges).toBe(true);
    expect(changes.updates[0]).toEqual({
      planEntryId: 'p1',
      position: 0,
      exerciseId: 'incline',
      preferredVariationId: 'db',
      alternativeVariationIds: ['smith', 'barbell'],
    });
  });

  it('takes the new exercise when the swap crossed exercises', () => {
    const changes = planChangesFromSession(
      plan,
      fromPlan([{}, {}, { exerciseId: 'pecdeck', variationId: 'pecdeck-machine' }]),
    );
    expect(changes.updates[2]).toMatchObject({
      exerciseId: 'pecdeck',
      preferredVariationId: 'pecdeck-machine',
      alternativeVariationIds: ['cable'],
    });
  });

  it('appends added exercises where they were done and applies the new order', () => {
    const entries = fromPlan([{ position: 1 }, { position: 0 }]);
    entries.push({
      id: 'new',
      position: 3,
      exerciseId: 'dips',
      variationId: 'dip',
      planEntryId: null,
      swappedFromVariationId: null,
      origin: 'added',
      status: 'done',
    });
    const changes = planChangesFromSession(plan, entries);
    expect(changes.hasChanges).toBe(true);
    expect(changes.updates.map((u) => [u.planEntryId, u.position])).toEqual([
      ['p2', 0],
      ['p1', 1],
      ['p3', 2],
    ]);
    expect(changes.additions).toEqual([{ position: 3, exerciseId: 'dips', variationId: 'dip' }]);
  });

  it('keeps plan entries removed during the session at the end', () => {
    const changes = planChangesFromSession(
      plan,
      fromPlan().filter((e) => e.planEntryId !== 'p1'),
    );
    expect(changes.updates.map((u) => [u.planEntryId, u.position])).toEqual([
      ['p2', 0],
      ['p3', 1],
      ['p1', 2],
    ]);
    expect(changes.hasChanges).toBe(true);
  });

  it('ignores duplicates and entries whose plan entry no longer exists', () => {
    const entries = fromPlan();
    entries.push({ ...entries[0]!, id: 'dup', position: 5 });
    entries.push({ ...entries[0]!, id: 'gone', position: 6, planEntryId: 'deleted' });
    const changes = planChangesFromSession(plan, entries);
    expect(changes.updates).toHaveLength(3);
    expect(changes.additions).toHaveLength(0);
    expect(changes.hasChanges).toBe(false);
  });
});

describe('summaries', () => {
  it('counts exercises with sets, sets, swaps and skips', () => {
    const entries = fromPlan([{ swappedFromVariationId: 'smith' }, {}, { status: 'skipped' }]);
    expect(
      summarizeSession(entries, [
        { sessionEntryId: 's0' },
        { sessionEntryId: 's0' },
        { sessionEntryId: 's1' },
      ]),
    ).toEqual({
      exercises: 2,
      sets: 3,
      swapped: 1,
      skipped: 1,
    });
  });

  it('formats targets', () => {
    expect(formatTarget(3, 8, 10)).toBe('3 × 8–10');
    expect(formatTarget(3, 8, 8)).toBe('3 × 8');
    expect(formatTarget(3, null, 12)).toBe('3 × 12');
    expect(formatTarget(1, null, null)).toBe('1 set');
    expect(formatTarget(4, null, null)).toBe('4 sets');
    expect(formatTarget(null, 10, null)).toBe('10 reps');
    expect(formatTarget(null, null, null)).toBeNull();
  });
});
