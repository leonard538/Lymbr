import { z } from 'zod';
import {
  bodyMetricInputSchema,
  customExerciseInputSchema,
  firstError,
  parseNumberInput,
  planEntryInputSchema,
  planInputSchema,
  sessionDateInputSchema,
  setInputSchema,
  usernameSchema,
  type SetInput,
} from './schemas.js';

const set = (over: Partial<SetInput>): SetInput => ({
  trackingType: 'weight_reps',
  setType: 'working',
  weightValue: 55,
  weightUnit: 'lb',
  reps: 8,
  repsLeft: null,
  repsRight: null,
  durationSeconds: null,
  distanceM: null,
  rpe: null,
  rir: null,
  note: null,
  ...over,
});

const errorOf = (result: { success: boolean; error?: z.ZodError }) =>
  result.success ? null : firstError(result.error!);

describe('setInputSchema', () => {
  it('accepts a normal weight × reps set with RPE', () => {
    expect(setInputSchema.safeParse(set({ rpe: 8.5 })).success).toBe(true);
  });

  it('accepts a bodyweight set with no weight, and left/right reps', () => {
    expect(setInputSchema.safeParse(set({ weightValue: null, weightUnit: null })).success).toBe(
      true,
    );
    expect(setInputSchema.safeParse(set({ reps: null, repsLeft: 8, repsRight: 7 })).success).toBe(
      true,
    );
  });

  it('requires a unit with a weight', () => {
    expect(errorOf(setInputSchema.safeParse(set({ weightUnit: null })))).toBe('Choose a unit.');
  });

  it('rejects RPE and RIR together and RPE off the half steps', () => {
    expect(errorOf(setInputSchema.safeParse(set({ rpe: 8, rir: 2 })))).toBe(
      'Use RPE or RIR, not both.',
    );
    expect(errorOf(setInputSchema.safeParse(set({ rpe: 8.3 })))).toBe('RPE goes in half steps.');
  });

  it('requires reps for weight × reps and reps only', () => {
    expect(errorOf(setInputSchema.safeParse(set({ reps: null })))).toBe('Enter reps.');
    expect(errorOf(setInputSchema.safeParse(set({ reps: null, repsLeft: 5 })))).toBe('Enter reps.');
    expect(
      errorOf(
        setInputSchema.safeParse(
          set({ trackingType: 'reps_only', weightValue: null, weightUnit: null, reps: null }),
        ),
      ),
    ).toBe('Enter reps.');
  });

  it('allows no weight on reps-only variations', () => {
    expect(errorOf(setInputSchema.safeParse(set({ trackingType: 'reps_only' })))).toBe(
      'This exercise has no weight.',
    );
    expect(
      setInputSchema.safeParse(
        set({ trackingType: 'reps_only', weightValue: null, weightUnit: null }),
      ).success,
    ).toBe(true);
  });

  it('checks duration and distance types', () => {
    const none = { weightValue: null, weightUnit: null, reps: null };
    expect(errorOf(setInputSchema.safeParse(set({ ...none, trackingType: 'duration' })))).toBe(
      'Enter a time.',
    );
    expect(
      setInputSchema.safeParse(set({ ...none, trackingType: 'duration', durationSeconds: 60 }))
        .success,
    ).toBe(true);
    expect(errorOf(setInputSchema.safeParse(set({ ...none, trackingType: 'distance' })))).toBe(
      'Enter a distance.',
    );
    expect(
      setInputSchema.safeParse(set({ ...none, trackingType: 'distance', distanceM: 400 })).success,
    ).toBe(true);
    expect(
      errorOf(setInputSchema.safeParse(set({ ...none, trackingType: 'duration_distance' }))),
    ).toBe('Enter a time or a distance.');
    expect(
      setInputSchema.safeParse(set({ ...none, trackingType: 'duration_distance', distanceM: 5000 }))
        .success,
    ).toBe(true);
  });
});

describe('bodyMetricInputSchema', () => {
  const metric = {
    measuredOn: '2026-12-01',
    weightValue: 72.4,
    weightUnit: 'kg' as const,
    heightCm: null,
  };

  it('accepts a weight or a height', () => {
    expect(bodyMetricInputSchema.safeParse(metric).success).toBe(true);
    expect(
      bodyMetricInputSchema.safeParse({ ...metric, weightValue: null, heightCm: 180 }).success,
    ).toBe(true);
  });

  it('needs at least one value and a real date', () => {
    expect(errorOf(bodyMetricInputSchema.safeParse({ ...metric, weightValue: null }))).toBe(
      'Enter a weight or a height.',
    );
    expect(errorOf(bodyMetricInputSchema.safeParse({ ...metric, measuredOn: '2026-02-30' }))).toBe(
      'Enter a date as YYYY-MM-DD.',
    );
  });
});

describe('customExerciseInputSchema', () => {
  const input = {
    name: 'Hammer Strength Chest Press',
    category: 'Chest',
    primaryMuscleIds: [1],
    secondaryMuscleIds: [9],
    variation: {
      name: 'Hammer Strength Chest Press',
      trackingType: 'weight_reps' as const,
      defaultUnit: null,
      equipmentIds: [],
      usesBodyweight: false,
      isAssisted: false,
      isUnilateral: false,
    },
  };

  it('needs at least one primary muscle (US2 scenario 5)', () => {
    expect(customExerciseInputSchema.safeParse(input).success).toBe(true);
    expect(errorOf(customExerciseInputSchema.safeParse({ ...input, primaryMuscleIds: [] }))).toBe(
      'Choose at least one primary muscle.',
    );
    expect(errorOf(customExerciseInputSchema.safeParse({ ...input, name: '  ' }))).toBe(
      'Enter a name.',
    );
  });
});

describe('plans', () => {
  const plan = {
    name: 'Push Day',
    notes: null,
    scheduleDays: [1, 4],
    reminderEnabled: false,
    reminderTime: null,
  };

  it('accepts an unscheduled plan and a scheduled reminder', () => {
    expect(planInputSchema.safeParse({ ...plan, scheduleDays: [] }).success).toBe(true);
    expect(
      planInputSchema.safeParse({ ...plan, reminderEnabled: true, reminderTime: '07:30' }).success,
    ).toBe(true);
  });

  it('needs days and a time for a reminder', () => {
    expect(errorOf(planInputSchema.safeParse({ ...plan, reminderEnabled: true }))).toBe(
      'A reminder needs at least one day and a time.',
    );
    expect(
      errorOf(
        planInputSchema.safeParse({
          ...plan,
          scheduleDays: [],
          reminderEnabled: true,
          reminderTime: '07:30',
        }),
      ),
    ).toBe('A reminder needs at least one day and a time.');
  });

  it('checks the rep range', () => {
    const entry = { targetSets: 3, targetRepsMin: 8, targetRepsMax: 10, notes: null };
    expect(planEntryInputSchema.safeParse(entry).success).toBe(true);
    expect(planEntryInputSchema.safeParse({ ...entry, targetRepsMin: null }).success).toBe(true);
    expect(planEntryInputSchema.safeParse({ ...entry, targetRepsMax: null }).success).toBe(true);
    expect(errorOf(planEntryInputSchema.safeParse({ ...entry, targetRepsMin: 12 }))).toBe(
      'The lowest reps must not be above the highest.',
    );
  });
});

describe('small helpers', () => {
  it('normalises usernames', () => {
    expect(usernameSchema.parse('  Ana_1 ')).toBe('ana_1');
    expect(usernameSchema.safeParse('a').success).toBe(false);
  });

  it('validates a back-dated session', () => {
    expect(
      sessionDateInputSchema.safeParse({ localDate: '2026-12-01', startTime: '18:00' }).success,
    ).toBe(true);
    expect(
      errorOf(sessionDateInputSchema.safeParse({ localDate: '2026-12-01', startTime: '6pm' })),
    ).toBe('Enter a time as HH:MM.');
  });

  it('falls back to a generic message', () => {
    expect(firstError(new z.ZodError([]))).toBe('Check the values and try again.');
  });

  it('parses typed numbers', () => {
    expect(parseNumberInput(' ')).toBeNull();
    expect(parseNumberInput('72,5')).toBe(72.5);
    expect(parseNumberInput('abc')).toBeNaN();
  });
});
