import { csvField, setsToCsv, type ExportSetRow } from './export.js';
import {
  changeSince,
  formatChange,
  progressRangeStart,
  progressSeries,
  type ProgressSet,
} from './progress.js';
import { planFromSession } from './session.js';
import {
  commentBodySchema,
  gymInputSchema,
  nutritionInputSchema,
  readinessSchema,
  volumeGuideSchema,
} from './schemas.js';
import {
  equipmentToLearn,
  isAvailable,
  missingEquipment,
  rankSwaps,
  type SwapCandidate,
} from './swaps.js';
import { LB_TO_KG } from './units.js';

const SMITH = 'smith';
const DB = 'dumbbell';
const BENCH = 'bench';
const CHEST = 1;
const QUADS = 15;

function cand(p: Partial<SwapCandidate> & { variationId: string }): SwapCandidate {
  return {
    exerciseId: 'press',
    name: p.variationId,
    equipmentIds: [],
    usesBodyweight: false,
    primaryMuscles: [CHEST],
    lastUsedAt: null,
    ...p,
  };
}

describe('availability', () => {
  const gymB = { configured: true, equipmentIds: new Set([DB, BENCH]) };
  it('flags variations needing missing equipment', () => {
    const smith = cand({ variationId: 'smith', equipmentIds: [SMITH] });
    expect(isAvailable(smith, gymB)).toBe(false);
    expect(missingEquipment(smith, gymB)).toEqual([SMITH]);
  });
  it('needs every piece of equipment', () => {
    expect(isAvailable(cand({ variationId: 'x', equipmentIds: [DB, SMITH] }), gymB)).toBe(false);
    expect(isAvailable(cand({ variationId: 'y', equipmentIds: [DB, BENCH] }), gymB)).toBe(true);
    expect(missingEquipment(cand({ variationId: 'y', equipmentIds: [DB] }), gymB)).toEqual([]);
  });
  it('does not filter without a gym or with no equipment set up', () => {
    const smith = cand({ variationId: 'smith', equipmentIds: [SMITH] });
    expect(isAvailable(smith, null)).toBe(true);
    expect(isAvailable(smith, { configured: false, equipmentIds: new Set() })).toBe(true);
  });
  it('treats bodyweight and equipment-free variations as available anywhere', () => {
    expect(
      isAvailable(
        cand({ variationId: 'pushup', usesBodyweight: true, equipmentIds: [SMITH] }),
        gymB,
      ),
    ).toBe(true);
    expect(isAvailable(cand({ variationId: 'plank' }), gymB)).toBe(true);
  });
  it('lists equipment a gym can learn', () => {
    expect(equipmentToLearn([DB, SMITH, SMITH], new Set([DB]))).toEqual([SMITH]);
  });
});

describe('rankSwaps', () => {
  const gym = { configured: true, equipmentIds: new Set([DB, BENCH]) };
  const candidates = [
    cand({ variationId: 'smith-incline', equipmentIds: [SMITH] }),
    cand({ variationId: 'db-incline', equipmentIds: [DB, BENCH], lastUsedAt: '2026-10-28' }),
    cand({ variationId: 'machine-incline', equipmentIds: ['machine'] }),
    cand({ variationId: 'a-db-flat', equipmentIds: [DB] }),
    cand({ variationId: 'z-db-decline', equipmentIds: [DB], lastUsedAt: '2026-10-01' }),
    cand({ variationId: 'y-db-close', equipmentIds: [DB], lastUsedAt: '2026-10-20' }),
    cand({ variationId: 'pushup', exerciseId: 'pushup', usesBodyweight: true }),
    cand({ variationId: 'cable-fly', exerciseId: 'fly', equipmentIds: ['cable'] }),
    cand({ variationId: 'squat', exerciseId: 'squat', primaryMuscles: [QUADS] }),
  ];
  const current = { variationId: 'smith-incline', exerciseId: 'press', primaryMuscles: [CHEST] };

  it('lists plan alternatives first in the user’s order, with availability', () => {
    const r = rankSwaps({
      current,
      alternativeIds: ['machine-incline', 'db-incline', 'gone', 'db-incline'],
      candidates,
      gym,
    });
    expect(r.fromPlan.map((c) => [c.variationId, c.available])).toEqual([
      ['machine-incline', false],
      ['db-incline', true],
    ]);
    expect(r.sameExercise.map((c) => c.variationId)).toEqual([
      'y-db-close',
      'z-db-decline',
      'a-db-flat',
    ]);
    expect(r.sameMuscles.map((c) => c.variationId)).toEqual(['pushup']);
  });

  it('ranks history first within a group and drops the current variation', () => {
    const r = rankSwaps({ current, alternativeIds: [], candidates, gym: null, limit: 3 });
    expect(r.sameExercise.map((c) => c.variationId)).toEqual([
      'db-incline',
      'y-db-close',
      'z-db-decline',
    ]);
    expect(r.sameMuscles.map((c) => c.variationId)).toEqual(['cable-fly', 'pushup']);
  });

  it('keeps only exercises sharing a primary muscle', () => {
    const r = rankSwaps({ current, alternativeIds: [], candidates, gym: null });
    expect(r.sameMuscles.some((c) => c.variationId === 'squat')).toBe(false);
  });
});

describe('progress', () => {
  const s = (p: Partial<ProgressSet>): ProgressSet => ({
    variationId: 'v1',
    sessionId: 'A',
    localDate: '2026-11-01',
    setType: 'working',
    weightValue: 50,
    weightUnit: 'kg',
    weightKg: 50,
    reps: 10,
    ...p,
  });
  const sets: ProgressSet[] = [
    s({}),
    s({ weightKg: 55, weightValue: 55, reps: 8 }),
    s({ setType: 'warmup', weightKg: 80 }),
    s({ sessionId: 'B', localDate: '2026-11-08', weightKg: 60, weightValue: 60, reps: 5 }),
    s({
      sessionId: 'C',
      localDate: '2026-11-08',
      weightValue: 50,
      weightUnit: 'lb',
      weightKg: 50 * LB_TO_KG,
      reps: null,
    }),
    s({ variationId: 'v2', weightUnit: 'stack', weightValue: 8, weightKg: null }),
    s({
      variationId: 'v2',
      sessionId: 'B',
      localDate: '2026-11-08',
      weightUnit: 'stack',
      weightValue: 9,
      weightKg: null,
    }),
    s({ variationId: 'v3', weightUnit: null, weightValue: null, weightKg: null }),
    s({ sessionId: 'D', localDate: '2026-12-01', weightKg: 100 }),
  ];

  it('gives the range start', () => {
    expect(progressRangeStart('all', '2026-11-30')).toBeNull();
    expect(progressRangeStart('week', '2026-11-30')).toBe('2026-11-24');
    expect(progressRangeStart('3m', '2026-11-30')).toBe('2026-09-01');
  });

  it('builds one series per variation and unit group, never merged', () => {
    const series = progressSeries(sets, 'top', 'kg', null, '2026-11-30');
    expect(series.map((x) => [x.variationId, x.unitGroup])).toEqual([
      ['v1', 'mass'],
      ['v2', 'stack'],
    ]);
    expect(series[0]!.points.map((p) => [p.sessionId, Math.round(p.value * 100) / 100])).toEqual([
      ['A', 55],
      ['B', 60],
      ['C', 22.68],
    ]);
    expect(series[1]!.points.map((p) => p.value)).toEqual([8, 9]);
  });

  it('sums volume and converts to the display unit', () => {
    const [v1] = progressSeries(sets, 'volume', 'lb', '2026-11-01', '2026-11-08');
    expect(Math.round(v1!.points[0]!.value)).toBe(Math.round((500 + 440) / LB_TO_KG));
    expect(v1!.points[2]!.value).toBe(0);
  });

  it('filters by range', () => {
    expect(
      progressSeries(sets, 'top', 'kg', '2026-11-05', '2026-11-30')[0]!.points.map(
        (p) => p.sessionId,
      ),
    ).toEqual(['B', 'C']);
  });

  it('reports change since the start of the range', () => {
    const [v1, v2] = progressSeries(sets, 'top', 'kg', null, '2026-11-08');
    const c1 = changeSince(v1!)!;
    expect(formatChange(c1, 'top', 'mass', 'kg')).toBe('−32.3 kg');
    expect(formatChange(changeSince(v2!)!, 'top', 'stack', 'kg')).toBe('+1 stack');
    expect(formatChange({ absolute: 0, percent: 0 }, 'top', 'mass', 'kg')).toBe('0 kg');
    expect(formatChange({ absolute: 10, percent: 12.4 }, 'volume', 'mass', 'kg')).toBe('+12%');
    expect(formatChange({ absolute: 10, percent: null }, 'volume', 'mass', 'kg')).toBe('+10 kg');
    expect(changeSince({ variationId: 'v', unitGroup: 'mass', points: [] })).toBeNull();
    expect(
      changeSince({
        variationId: 'v',
        unitGroup: 'mass',
        points: [
          { date: '2026-11-01', sessionId: 'a', value: 0 },
          { date: '2026-11-02', sessionId: 'b', value: 5 },
        ],
      }),
    ).toEqual({ absolute: 5, percent: null });
  });
});

describe('export', () => {
  const row: ExportSetRow = {
    date: '2026-11-02',
    sessionId: 's1',
    plan: 'Push Day',
    exercise: 'Bench Press',
    variation: 'Dumbbell, "incline"',
    setNumber: 1,
    setType: 'working',
    weightValue: 55,
    weightUnit: 'lb',
    weightKg: 24.948,
    reps: 8,
    repsLeft: null,
    repsRight: null,
    durationSeconds: null,
    distanceM: null,
    rpe: 8,
    rir: null,
    note: 'felt\nstrong',
  };
  it('escapes fields that need it', () => {
    expect(csvField(null)).toBe('');
    expect(csvField(3)).toBe('3');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
  });
  it('writes one row per set with the original value, unit and kg', () => {
    const csv = setsToCsv([row]);
    const [header, line] = csv.split('\r\n');
    expect(header!.split(',')).toContain('weight_kg');
    expect(line).toContain('55,lb,24.948,8');
    expect(line).toContain('"Dumbbell, ""incline"""');
    expect(csv.endsWith('"felt\nstrong"\r\n')).toBe(true);
  });
});

describe('planFromSession', () => {
  it('uses the variations done, sets done and rep range, skipping skipped entries', () => {
    expect(
      planFromSession([
        {
          position: 1,
          exerciseId: 'e2',
          variationId: 'v2',
          status: 'done',
          workingReps: [12, 10, null],
        },
        { position: 0, exerciseId: 'e1', variationId: 'v1', status: 'done', workingReps: [] },
        { position: 2, exerciseId: 'e3', variationId: 'v3', status: 'skipped', workingReps: [8] },
        { position: 3, exerciseId: 'e4', variationId: 'v4', status: 'done', workingReps: [null] },
      ]),
    ).toEqual([
      {
        position: 0,
        exerciseId: 'e1',
        preferredVariationId: 'v1',
        targetSets: null,
        targetRepsMin: null,
        targetRepsMax: null,
      },
      {
        position: 1,
        exerciseId: 'e2',
        preferredVariationId: 'v2',
        targetSets: 3,
        targetRepsMin: 10,
        targetRepsMax: 12,
      },
      {
        position: 2,
        exerciseId: 'e4',
        preferredVariationId: 'v4',
        targetSets: 1,
        targetRepsMin: null,
        targetRepsMax: null,
      },
    ]);
  });
});

describe('new schemas', () => {
  it('validates gyms, nutrition, recovery, guide and comments', () => {
    expect(gymInputSchema.safeParse({ name: 'Gym A', equipmentIds: [] }).success).toBe(true);
    expect(gymInputSchema.safeParse({ name: ' ', equipmentIds: [] }).success).toBe(false);
    const n = {
      logDate: '2026-11-02',
      calories: null,
      proteinG: null,
      carbsG: null,
      fatG: null,
      note: null,
    };
    expect(nutritionInputSchema.safeParse(n).success).toBe(false);
    expect(nutritionInputSchema.safeParse({ ...n, note: '  ' }).success).toBe(false);
    expect(nutritionInputSchema.safeParse({ ...n, note: 'cheat day' }).success).toBe(true);
    expect(nutritionInputSchema.safeParse({ ...n, calories: 2450 }).success).toBe(true);
    expect(nutritionInputSchema.safeParse({ ...n, proteinG: 160 }).success).toBe(true);
    expect(nutritionInputSchema.safeParse({ ...n, carbsG: 200 }).success).toBe(true);
    expect(nutritionInputSchema.safeParse({ ...n, fatG: 70 }).success).toBe(true);
    expect(nutritionInputSchema.safeParse({ ...n, calories: 1.5 }).success).toBe(false);
    expect(readinessSchema.safeParse(6).success).toBe(false);
    expect(volumeGuideSchema.safeParse({ min: 10, max: 20 }).success).toBe(true);
    expect(volumeGuideSchema.safeParse({ min: 20, max: 10 }).success).toBe(false);
    expect(commentBodySchema.safeParse('  ').success).toBe(false);
    expect(commentBodySchema.parse(' Nice! ')).toBe('Nice!');
    expect(commentBodySchema.safeParse('x'.repeat(1001)).success).toBe(false);
  });
});
