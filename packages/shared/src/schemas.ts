// Validation at the edges (rules.md section 4): every form and every row
// written locally is checked with these schemas first.
import { z } from 'zod';
import { isValidLocalDate, isValidTime } from './dates.js';

export const weightUnitSchema = z.enum(['kg', 'lb', 'stack']);
export const massUnitSchema = z.enum(['kg', 'lb']);
export const trackingTypeSchema = z.enum([
  'weight_reps',
  'reps_only',
  'duration',
  'distance',
  'duration_distance',
]);
export const setTypeSchema = z.enum(['warmup', 'working', 'drop', 'failure']);
export const visibilitySchema = z.enum(['private', 'friends']);
export const muscleRoleSchema = z.enum(['primary', 'secondary']);

export type TrackingType = z.infer<typeof trackingTypeSchema>;
export type SetType = z.infer<typeof setTypeSchema>;
export type Visibility = z.infer<typeof visibilitySchema>;
export type MuscleRole = z.infer<typeof muscleRoleSchema>;

export const localDateSchema = z
  .string()
  .refine(isValidLocalDate, { message: 'Enter a date as YYYY-MM-DD.' });
export const timeSchema = z.string().refine(isValidTime, { message: 'Enter a time as HH:MM.' });

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, 'Use 3–20 characters: letters, numbers or _.');

// Onboarding and settings (FR-003). Every field is optional: each step can
// be skipped.
export const heightCmSchema = z
  .number()
  .min(50, 'Height looks too low.')
  .max(300, 'Height looks too high.');
export const bodyWeightValueSchema = z
  .number()
  .gt(0, 'Weight must be more than 0.')
  .max(1000, 'Weight looks too high.');
export const weeklyGoalSchema = z.number().int().min(1).max(14);
export const weekStartSchema = z.number().int().min(0).max(6);

export const bodyMetricInputSchema = z
  .object({
    measuredOn: localDateSchema,
    weightValue: bodyWeightValueSchema.nullable(),
    weightUnit: massUnitSchema,
    heightCm: heightCmSchema.nullable(),
  })
  .refine((v) => v.weightValue !== null || v.heightCm !== null, {
    message: 'Enter a weight or a height.',
  });
export type BodyMetricInput = z.infer<typeof bodyMetricInputSchema>;

// Sets (FR-033). What is required depends on the variation's tracking type.
const smallCount = z.number().int().min(0).max(1000);

export const setInputSchema = z
  .object({
    trackingType: trackingTypeSchema,
    setType: setTypeSchema,
    weightValue: z.number().min(0).max(9999).nullable(),
    weightUnit: weightUnitSchema.nullable(),
    reps: smallCount.nullable(),
    repsLeft: smallCount.nullable(),
    repsRight: smallCount.nullable(),
    durationSeconds: z.number().int().min(0).max(86400).nullable(),
    distanceM: z.number().min(0).max(1_000_000).nullable(),
    rpe: z
      .number()
      .min(1)
      .max(10)
      .refine((n) => Number.isInteger(n * 2), 'RPE goes in half steps.')
      .nullable(),
    rir: z.number().int().min(0).max(10).nullable(),
    note: z.string().max(500).nullable(),
  })
  .superRefine((s, ctx) => {
    const issue = (message: string, path: string) =>
      ctx.addIssue({ code: 'custom', message, path: [path] });
    if (s.weightValue !== null && s.weightUnit === null) issue('Choose a unit.', 'weightUnit');
    if (s.rpe !== null && s.rir !== null) issue('Use RPE or RIR, not both.', 'rir');
    const hasReps = s.reps !== null || (s.repsLeft !== null && s.repsRight !== null);
    switch (s.trackingType) {
      case 'weight_reps':
        if (!hasReps) issue('Enter reps.', 'reps');
        break;
      case 'reps_only':
        if (!hasReps) issue('Enter reps.', 'reps');
        if (s.weightValue !== null) issue('This exercise has no weight.', 'weightValue');
        break;
      case 'duration':
        if (s.durationSeconds === null) issue('Enter a time.', 'durationSeconds');
        break;
      case 'distance':
        if (s.distanceM === null) issue('Enter a distance.', 'distanceM');
        break;
      case 'duration_distance':
        if (s.durationSeconds === null && s.distanceM === null) {
          issue('Enter a time or a distance.', 'durationSeconds');
        }
        break;
    }
  });
export type SetInput = z.infer<typeof setInputSchema>;

// Library (FR-013, FR-014).
const name = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter a ${label}.`)
    .max(max, `Keep the ${label} under ${max} characters.`);

export const customExerciseInputSchema = z.object({
  name: name('name', 120),
  category: z.string().trim().max(40).nullable(),
  primaryMuscleIds: z.array(z.number().int()).min(1, 'Choose at least one primary muscle.'),
  secondaryMuscleIds: z.array(z.number().int()),
  variation: z.object({
    name: name('variation name', 120),
    trackingType: trackingTypeSchema,
    defaultUnit: weightUnitSchema.nullable(),
    equipmentIds: z.array(z.string()),
    usesBodyweight: z.boolean(),
    isAssisted: z.boolean(),
    isUnilateral: z.boolean(),
  }),
});
export type CustomExerciseInput = z.infer<typeof customExerciseInputSchema>;

export const customVariationInputSchema = customExerciseInputSchema.shape.variation.extend({
  /** Optional override; empty uses the exercise's muscles. */
  primaryMuscleIds: z.array(z.number().int()),
  secondaryMuscleIds: z.array(z.number().int()),
});
export type CustomVariationInput = z.infer<typeof customVariationInputSchema>;

// Plans (FR-020, FR-021, FR-023).
export const planInputSchema = z
  .object({
    name: name('plan name', 80),
    notes: z.string().max(1000).nullable(),
    scheduleDays: z.array(weekStartSchema).max(7),
    reminderEnabled: z.boolean(),
    reminderTime: timeSchema.nullable(),
  })
  .refine((p) => !p.reminderEnabled || (p.reminderTime !== null && p.scheduleDays.length > 0), {
    message: 'A reminder needs at least one day and a time.',
    path: ['reminderTime'],
  });
export type PlanInput = z.infer<typeof planInputSchema>;

export const planEntryInputSchema = z
  .object({
    targetSets: z.number().int().min(1).max(50).nullable(),
    targetRepsMin: z.number().int().min(1).max(1000).nullable(),
    targetRepsMax: z.number().int().min(1).max(1000).nullable(),
    notes: z.string().max(500).nullable(),
  })
  .refine(
    (e) =>
      e.targetRepsMin === null || e.targetRepsMax === null || e.targetRepsMin <= e.targetRepsMax,
    { message: 'The lowest reps must not be above the highest.', path: ['targetRepsMax'] },
  );
export type PlanEntryInput = z.infer<typeof planEntryInputSchema>;

export const sessionDateInputSchema = z.object({
  localDate: localDateSchema,
  startTime: timeSchema,
});

// Gyms (FR-080).
export const gymInputSchema = z.object({
  name: name('gym name', 60),
  equipmentIds: z.array(z.string()).max(200),
});
export type GymInput = z.infer<typeof gymInputSchema>;

export const customEquipmentNameSchema = name('equipment name', 60);

// Nutrition (FR-111): every field optional, but something must be entered.
export const nutritionInputSchema = z
  .object({
    logDate: localDateSchema,
    calories: z.number().int('Calories are a whole number.').min(0).max(20000).nullable(),
    proteinG: z.number().min(0).max(2000).nullable(),
    carbsG: z.number().min(0).max(2000).nullable(),
    fatG: z.number().min(0).max(2000).nullable(),
    note: z.string().max(500).nullable(),
  })
  .refine(
    (n) =>
      n.calories !== null ||
      n.proteinG !== null ||
      n.carbsG !== null ||
      n.fatG !== null ||
      (n.note !== null && n.note.trim() !== ''),
    { message: 'Enter at least one value.' },
  );
export type NutritionInput = z.infer<typeof nutritionInputSchema>;

// Recovery (FR-073).
export const readinessSchema = z.number().int().min(1).max(5);
export const sorenessSchema = z.number().int().min(0).max(3);

// Volume guide (FR-072): sets per muscle per week.
export const volumeGuideSchema = z
  .object({ min: z.number().int().min(1).max(60), max: z.number().int().min(1).max(60) })
  .refine((g) => g.min < g.max, { message: 'The low end must be below the high end.' });

// Social (api.md 4.4, section 8).
export const commentBodySchema = z
  .string()
  .trim()
  .min(1, 'Write a comment first.')
  .max(1000, 'Comments can be up to 1000 characters.');

/** First error message of a failed parse, for a calm one-line message. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Check the values and try again.';
}

/** Parses a number typed by a user: accepts `,` as decimal mark; blank → null. */
export function parseNumberInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : Number.NaN;
}
