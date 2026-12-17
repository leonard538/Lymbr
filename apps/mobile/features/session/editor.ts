// Converting between keypad text and set values. Pure, so it is unit-tested.
import {
  firstError,
  formatDuration,
  formatNumber,
  parseDuration,
  parseNumberInput,
  setInputSchema,
  type SetType,
  type TrackingType,
  type WeightUnit,
} from '@lymbr/shared';
import type { SetValues } from '@/db/actions';
import type { KeypadField, KeypadValues } from './Keypad';

export function fieldsFor(tracking: TrackingType): KeypadField[] {
  switch (tracking) {
    case 'weight_reps':
      return ['weight', 'reps'];
    case 'reps_only':
      return ['reps'];
    case 'duration':
      return ['duration'];
    case 'distance':
      return ['distance'];
    case 'duration_distance':
      return ['duration', 'distance'];
  }
}

export interface SetExtras {
  setType: SetType;
  rpe: number | null;
  rir: number | null;
  note: string | null;
  repsLeft: number | null;
  repsRight: number | null;
}

export const defaultExtras: SetExtras = {
  setType: 'working',
  rpe: null,
  rir: null,
  note: null,
  repsLeft: null,
  repsRight: null,
};

export interface StoredSet {
  set_type: string;
  weight_value: number | null;
  weight_unit: string | null;
  reps: number | null;
  reps_left: number | null;
  reps_right: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
  rpe: number | null;
  rir: number | null;
  note: string | null;
}

export function keypadFromSet(s: StoredSet, fallbackUnit: WeightUnit): KeypadValues {
  return {
    weight: s.weight_value === null ? '' : formatNumber(s.weight_value, 3),
    unit: (s.weight_unit as WeightUnit | null) ?? fallbackUnit,
    reps: s.reps === null ? '' : String(s.reps),
    duration: s.duration_seconds === null ? '' : formatDuration(s.duration_seconds),
    distance: s.distance_m === null ? '' : formatNumber(s.distance_m),
  };
}

export function extrasFromSet(s: StoredSet): SetExtras {
  return {
    setType: s.set_type as SetType,
    rpe: s.rpe,
    rir: s.rir,
    note: s.note,
    repsLeft: s.reps_left,
    repsRight: s.reps_right,
  };
}

export const emptyKeypad = (unit: WeightUnit): KeypadValues => ({
  weight: '',
  unit,
  reps: '',
  duration: '',
  distance: '',
});

/** Validates keypad input for a tracking type; returns values or a message. */
export function toSetValues(
  tracking: TrackingType,
  k: KeypadValues,
  extras: SetExtras,
): { ok: true; values: SetValues } | { ok: false; error: string } {
  const fields = fieldsFor(tracking);
  const weightValue = fields.includes('weight') ? parseNumberInput(k.weight) : null;
  const reps = fields.includes('reps') ? parseNumberInput(k.reps) : null;
  const durationSeconds =
    fields.includes('duration') && k.duration.trim() ? parseDuration(k.duration) : null;
  const distanceM = fields.includes('distance') ? parseNumberInput(k.distance) : null;
  if ([weightValue, reps, distanceM].some((n) => n !== null && Number.isNaN(n))) {
    return { ok: false, error: 'Use numbers only.' };
  }
  if (fields.includes('duration') && k.duration.trim() && durationSeconds === null) {
    return { ok: false, error: 'Enter a time like 1:30.' };
  }
  const values: SetValues = {
    setType: extras.setType,
    weightValue,
    weightUnit: weightValue === null ? null : k.unit,
    reps: reps === null ? null : Math.round(reps),
    repsLeft: extras.repsLeft,
    repsRight: extras.repsRight,
    durationSeconds,
    distanceM,
    rpe: extras.rpe,
    rir: extras.rir,
    note: extras.note?.trim() || null,
  };
  const parsed = setInputSchema.safeParse({ ...values, trackingType: tracking });
  return parsed.success ? { ok: true, values } : { ok: false, error: firstError(parsed.error) };
}
