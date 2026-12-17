import type { MuscleRow } from './muscles.js';
import {
  RECOVERY,
  estimateRecovery,
  formatRecovery,
  isRecovered,
  type RecoveryEstimate,
  type SorenessInput,
  type TrainedSet,
} from './recovery.js';
import { formatSets, heatStep, muscleStats, setsPerMuscle, type MuscleSet } from './volume.js';

const CHEST = 1;
const TRICEPS = 9;
const QUADS = 15;
const bench: MuscleRow[] = [
  { muscleGroupId: CHEST, role: 'primary' },
  { muscleGroupId: TRICEPS, role: 'secondary' },
];

describe('setsPerMuscle', () => {
  const base: MuscleSet = {
    localDate: '2026-11-03',
    setType: 'working',
    exerciseMuscles: bench,
    variationMuscles: [],
  };

  it('counts primary as 1 and secondary as 0.5, skipping warm-ups and other weeks', () => {
    const totals = setsPerMuscle(
      [
        base,
        base,
        { ...base, setType: 'warmup' },
        { ...base, localDate: '2026-10-25' },
        { ...base, localDate: '2026-11-10' },
      ],
      '2026-11-02',
      '2026-11-08',
    );
    expect(totals.get(CHEST)).toBe(2);
    expect(totals.get(TRICEPS)).toBe(1);
  });

  it('uses a variation’s own muscles instead of the exercise’s', () => {
    const totals = setsPerMuscle(
      [{ ...base, variationMuscles: [{ muscleGroupId: QUADS, role: 'primary' }] }],
      '2026-11-02',
      '2026-11-08',
    );
    expect([...totals.keys()]).toEqual([QUADS]);
  });
});

describe('heatStep', () => {
  it.each([
    [0, 0],
    [4.5, 1],
    [5, 2],
    [9.5, 2],
    [10, 3],
    [20, 3],
    [20.5, 4],
  ])('default guide: %d sets → step %d', (sets, step) => {
    expect(heatStep(sets, 10, 20)).toBe(step);
  });
  it.each([
    [3.5, 1],
    [4, 2],
    [7.5, 2],
    [8, 3],
    [16, 3],
    [16.5, 4],
  ])('guide 8–16: %d sets → step %d', (sets, step) => {
    expect(heatStep(sets, 8, 16)).toBe(step);
  });
});

describe('muscleStats and formatSets', () => {
  it('lists every muscle, most sets first, then by id', () => {
    const stats = muscleStats(
      new Map([
        [CHEST, 12],
        [TRICEPS, 12],
        [QUADS, 3],
      ]),
      [QUADS, TRICEPS, CHEST, 4],
      10,
      20,
    );
    expect(stats.map((s) => [s.muscleGroupId, s.sets, s.step])).toEqual([
      [CHEST, 12, 3],
      [TRICEPS, 12, 3],
      [QUADS, 3, 1],
      [4, 0, 0],
    ]);
  });
  it('formats whole and half sets', () => {
    expect(formatSets(14)).toBe('14');
    expect(formatSets(7.5)).toBe('7.5');
  });
});

describe('estimateRecovery', () => {
  const ended = '2026-11-02T10:00:00.000Z';
  const hoursAfter = (h: number) => new Date(new Date(ended).getTime() + h * 3_600_000);
  const sets = (n: number, p: Partial<TrainedSet> = {}): TrainedSet[] =>
    Array.from({ length: n }, () => ({
      sessionId: 'S1',
      endedAt: ended,
      setType: 'working',
      exerciseMuscles: bench,
      variationMuscles: [],
      ...p,
    }));
  const est = (
    training: TrainedSet[],
    soreness: SorenessInput[] = [],
    readiness: { readiness: number; recordedAt: string }[] = [],
    at = hoursAfter(0),
  ) => estimateRecovery(training, soreness, readiness, at);
  const after = '2026-11-03T08:00:00.000Z';

  it('gives 48 h for a moderate session (5.5 sets for the muscle)', () => {
    const training = [
      ...sets(4),
      ...sets(3, { exerciseMuscles: [{ muscleGroupId: CHEST, role: 'secondary' }] }),
    ];
    const chest = est(training).get(CHEST)!;
    expect(chest.windowHours).toBe(48);
    expect(chest.reasons).toEqual(['Moderate volume (5.5 sets): 48 h']);
  });

  it('gives 72 h for 6 sets (4 primary + 4 secondary)', () => {
    const training = [
      ...sets(4),
      ...sets(4, { exerciseMuscles: [{ muscleGroupId: CHEST, role: 'secondary' }] }),
    ];
    expect(est(training).get(CHEST)!.windowHours).toBe(72);
  });

  it('gives 72 h after any failure set, even at low volume', () => {
    const r = est(sets(1, { setType: 'failure' })).get(CHEST)!;
    expect(r.windowHours).toBe(72);
    expect(r.reasons[0]).toBe('1 set to failure: 72 h');
    expect(est([...sets(2, { setType: 'failure' })]).get(CHEST)!.reasons[0]).toBe(
      '2 sets to failure: 72 h',
    );
  });

  it('ignores warm-ups', () => {
    expect(est(sets(3, { setType: 'warmup' })).size).toBe(0);
  });

  it('adds nothing for soreness 1 and +48 h for soreness 3', () => {
    const s = (soreness: number): SorenessInput => ({
      muscleGroupId: CHEST,
      soreness,
      override: null,
      recordedAt: after,
    });
    expect(est(sets(3), [s(1)]).get(CHEST)!.windowHours).toBe(48);
    const sore = est(sets(3), [s(3)]).get(CHEST)!;
    expect(sore.windowHours).toBe(96);
    expect(sore.reasons).toContain('Soreness 3: +48 h');
  });

  it.each([
    [1, 24, 'Readiness 1: +24 h'],
    [2, 12, 'Readiness 2: +12 h'],
    [3, 0, null],
    [4, -6, 'Readiness 4: −6 h'],
    [5, -12, 'Readiness 5: −12 h'],
  ])('readiness %d changes the window by %d h', (readiness, delta, reason) => {
    const r = est(sets(3), [], [{ readiness, recordedAt: after }]).get(CHEST)!;
    expect(r.windowHours).toBe(48 + delta);
    if (reason) expect(r.reasons).toContain(reason);
    else expect(r.reasons).toHaveLength(1);
  });

  it('treats an unknown readiness value as no change', () => {
    expect(est(sets(3), [], [{ readiness: 9, recordedAt: after }]).get(CHEST)!.windowHours).toBe(
      48,
    );
  });

  it('gives 36 h for the lowest inputs and never goes under 24 h', () => {
    const low = est(
      sets(3),
      [{ muscleGroupId: CHEST, soreness: 0, override: null, recordedAt: after }],
      [{ readiness: 5, recordedAt: after }],
    ).get(CHEST)!;
    expect(low.windowHours).toBe(36);
    const floored = estimateRecovery(
      sets(3),
      [],
      [{ readiness: 5, recordedAt: after }],
      hoursAfter(0),
      {
        ...RECOVERY,
        readinessHours: { 5: -40 },
      },
    ).get(CHEST)!;
    expect(floored.windowHours).toBe(24);
    expect(floored.reasons).toContain('Never under 24 h');
  });

  it('matches the flows.md example: 72 h, soreness 3, readiness 2, trained 36 h ago → 96 h left', () => {
    const r = est(
      sets(1, { setType: 'failure' }),
      [{ muscleGroupId: CHEST, soreness: 3, override: null, recordedAt: after }],
      [{ readiness: 2, recordedAt: after }],
      hoursAfter(36),
    ).get(CHEST)!;
    expect(r.hoursLeft).toBe(96);
    expect(r.reasons).toEqual([
      '1 set to failure: 72 h',
      'Soreness 3: +48 h',
      'Readiness 2: +12 h',
    ]);
  });

  it('counts only inputs recorded after the last session', () => {
    const before = '2026-11-01T08:00:00.000Z';
    const r = est(
      sets(3),
      [{ muscleGroupId: CHEST, soreness: 3, override: 'recovered', recordedAt: before }],
      [{ readiness: 1, recordedAt: before }],
    ).get(CHEST)!;
    expect(r.windowHours).toBe(48);
    expect(r.manual).toBeNull();
  });

  it('uses the latest input and the most recent session', () => {
    const older = sets(10, {
      sessionId: 'S0',
      endedAt: '2026-10-30T10:00:00.000Z',
      setType: 'failure',
    });
    const oldest = sets(2, { sessionId: 'S00', endedAt: '2026-10-20T10:00:00.000Z' });
    const r = est(
      [...older, ...sets(3), ...oldest],
      [
        { muscleGroupId: CHEST, soreness: 3, override: null, recordedAt: after },
        {
          muscleGroupId: CHEST,
          soreness: 2,
          override: null,
          recordedAt: '2026-11-03T09:00:00.000Z',
        },
        {
          muscleGroupId: CHEST,
          soreness: 1,
          override: null,
          recordedAt: '2026-11-03T08:30:00.000Z',
        },
        { muscleGroupId: QUADS, soreness: 3, override: null, recordedAt: after },
      ],
    ).get(CHEST)!;
    expect(r.windowHours).toBe(72); // 48 + soreness 2
    expect(r.lastTrainedAt).toBe(ended);
  });

  it('lets "recovered" win with 0 h left', () => {
    const r = est(sets(3), [
      { muscleGroupId: CHEST, soreness: null, override: 'recovered', recordedAt: after },
    ]).get(CHEST)!;
    expect(r.hoursLeft).toBe(0);
    expect(r.reasons).toEqual(['Marked by you']);
    expect(formatRecovery(r)).toBe('Ready');
  });

  it('keeps "not recovered" after the estimate has expired', () => {
    const r = est(
      sets(3),
      [{ muscleGroupId: CHEST, soreness: null, override: 'not_recovered', recordedAt: after }],
      [],
      hoursAfter(200),
    ).get(CHEST)!;
    expect(r.hoursLeft).toBe(0);
    expect(r.manual).toBe('not_recovered');
    expect(formatRecovery(r)).toBe('Not recovered');
    expect(isRecovered(r)).toBe(false);
  });

  it('gives no estimate for a muscle never trained', () => {
    expect(est(sets(3)).get(QUADS)).toBeUndefined();
    expect(formatRecovery(undefined)).toBe('–');
    expect(isRecovered(undefined)).toBe(true);
  });
});

describe('formatRecovery', () => {
  const e = (hoursLeft: number): RecoveryEstimate => ({
    muscleGroupId: 1,
    lastTrainedAt: '',
    windowHours: 48,
    hoursLeft,
    manual: null,
    reasons: [],
  });
  it.each([
    [0, 'Ready'],
    [4.2, 'About 5 h'],
    [30, 'About 1 day'],
    [50, 'About 2 days'],
  ])('%d h → %s', (h, text) => {
    expect(formatRecovery(e(h))).toBe(text);
  });
  it('treats hours left as not recovered', () => {
    expect(isRecovered(e(3))).toBe(false);
    expect(isRecovered(e(0))).toBe(true);
  });
});
