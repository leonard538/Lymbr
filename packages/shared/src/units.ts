// Units and weights (rules.md section 2). The only kg/lb constant in the
// codebase; the database function public.lb_to_kg() must match it.

export const LB_TO_KG = 0.45359237;

export type WeightUnit = 'kg' | 'lb' | 'stack';
export type MassUnit = 'kg' | 'lb';

export function toKg(value: number, unit: MassUnit): number {
  return unit === 'lb' ? value * LB_TO_KG : value;
}

export function fromKg(kg: number, unit: MassUnit): number {
  return unit === 'lb' ? kg / LB_TO_KG : kg;
}

export interface SetWeightInput {
  weightValue: number | null;
  weightUnit: WeightUnit | null;
  usesBodyweight: boolean;
  isAssisted: boolean;
  /** Body weight snapshot for bodyweight/assisted variations, if known. */
  bodyweightKg: number | null;
}

/**
 * The comparable load of a set in kg. Same rules as the server trigger
 * public.check_set_weight_kg():
 * - stack sets have no kg value;
 * - bodyweight variations: body weight + added load;
 * - assisted variations: body weight − assistance;
 * - unknown body weight counts as 0 so heavier still sorts higher.
 */
export function computeSetWeightKg(input: SetWeightInput): number | null {
  const { weightValue, weightUnit, usesBodyweight, isAssisted, bodyweightKg } = input;
  if (weightUnit === 'stack') return null;
  const loadKg = weightValue === null || weightUnit === null ? null : toKg(weightValue, weightUnit);
  if (usesBodyweight || isAssisted) {
    if (loadKg === null) return bodyweightKg;
    const base = bodyweightKg ?? 0;
    return isAssisted ? base - loadKg : base + loadKg;
  }
  return loadKg;
}

/** Round for display only: at most `decimals` places, no trailing zeros. */
export function formatNumber(value: number, decimals = 2): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** `55 lb`, `24.95 kg`, `Stack 8` (design.md section 3.2). */
export function formatWeight(value: number, unit: WeightUnit): string {
  if (unit === 'stack') return `Stack ${formatNumber(value)}`;
  return `${formatNumber(value)} ${unit}`;
}

/** Spoken form for screen readers: "55 pounds", "Stack 8". */
export function speakWeight(value: number, unit: WeightUnit): string {
  if (unit === 'stack') return `Stack ${formatNumber(value)}`;
  return `${formatNumber(value)} ${unit === 'kg' ? 'kilograms' : 'pounds'}`;
}

/** Keypad step (design.md section 5.9): 2.5 kg, 5 lb, 1 stack level. */
export function weightStep(unit: WeightUnit): number {
  if (unit === 'kg') return 2.5;
  if (unit === 'lb') return 5;
  return 1;
}

/** Unit for a new set: last used on this variation, then its default, then the user's. */
export function pickUnit(
  lastUsed: WeightUnit | null,
  variationDefault: WeightUnit | null,
  profileDefault: MassUnit,
): WeightUnit {
  return lastUsed ?? variationDefault ?? profileDefault;
}

/** `45` → `0:45`, `125` → `2:05`, `3725` → `1:02:05`. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`;
  return `${minutes}:${seconds}`;
}

/** Parses `m:ss`, `h:mm:ss` or plain seconds. Returns null when invalid. */
export function parseDuration(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

/** `400 m`, `1.25 km`. */
export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${formatNumber(meters / 1000)} km`;
  return `${formatNumber(meters)} m`;
}
