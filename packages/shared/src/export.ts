// Data export (US16, FR-130): CSV with one row per set. Weights keep the
// value and unit as entered, plus weight_kg.

export interface ExportSetRow {
  date: string;
  sessionId: string;
  plan: string | null;
  exercise: string;
  variation: string;
  setNumber: number;
  setType: string;
  weightValue: number | null;
  weightUnit: string | null;
  weightKg: number | null;
  reps: number | null;
  repsLeft: number | null;
  repsRight: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  rpe: number | null;
  rir: number | null;
  note: string | null;
}

const COLUMNS: [keyof ExportSetRow, string][] = [
  ['date', 'date'],
  ['sessionId', 'session_id'],
  ['plan', 'plan'],
  ['exercise', 'exercise'],
  ['variation', 'variation'],
  ['setNumber', 'set_number'],
  ['setType', 'set_type'],
  ['weightValue', 'weight_value'],
  ['weightUnit', 'weight_unit'],
  ['weightKg', 'weight_kg'],
  ['reps', 'reps'],
  ['repsLeft', 'reps_left'],
  ['repsRight', 'reps_right'],
  ['durationSeconds', 'duration_seconds'],
  ['distanceM', 'distance_m'],
  ['rpe', 'rpe'],
  ['rir', 'rir'],
  ['note', 'note'],
];

/** RFC 4180 field: quoted when it holds a comma, quote or line break. */
export function csvField(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function setsToCsv(rows: ExportSetRow[]): string {
  const lines = [COLUMNS.map(([, header]) => header).join(',')];
  for (const row of rows) lines.push(COLUMNS.map(([key]) => csvField(row[key])).join(','));
  return lines.join('\r\n') + '\r\n';
}
