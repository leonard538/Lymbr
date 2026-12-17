// PowerSync client schema: mirrors the synced tables (data-model.md 8.3).
// uuid/text/enum/date/time → text; integer/boolean → integer (0/1);
// numeric → real; arrays and jsonb → JSON text. Smallint keys of
// muscle_groups are text here, so muscle_group_id columns are text too.
import { column, Schema, Table } from '@powersync/react-native';

const std = {
  owner_id: column.text,
  created_at: column.text,
  updated_at: column.text,
  deleted_at: column.text,
};

const profiles = new Table({
  username: column.text,
  display_name: column.text,
  avatar_path: column.text,
  default_unit: column.text,
  display_unit: column.text,
  week_start: column.integer,
  timezone: column.text,
  weekly_goal: column.integer,
  streak_visibility: column.text,
  current_streak_weeks: column.integer,
  best_streak_weeks: column.integer,
  volume_guide_min: column.integer,
  volume_guide_max: column.integer,
  notification_settings: column.text,
  onboarded_at: column.text,
  created_at: column.text,
  updated_at: column.text,
  deleted_at: column.text,
});

const muscle_groups = new Table({ slug: column.text, name: column.text, body_side: column.text });

const equipment = new Table({ ...std, name: column.text, wger_id: column.integer });

const exercises = new Table(
  {
    ...std,
    source: column.text,
    wger_key: column.text,
    name: column.text,
    description: column.text,
    category: column.text,
    image_url: column.text,
    is_active: column.integer,
  },
  { indexes: { name: ['name'] } },
);

const exercise_muscles = new Table(
  { ...std, exercise_id: column.text, muscle_group_id: column.text, role: column.text },
  { indexes: { exercise: ['exercise_id'], muscle: ['muscle_group_id'] } },
);

const variations = new Table(
  {
    ...std,
    exercise_id: column.text,
    source: column.text,
    wger_exercise_id: column.integer,
    name: column.text,
    description: column.text,
    tracking_type: column.text,
    default_unit: column.text,
    uses_bodyweight: column.integer,
    is_assisted: column.integer,
    is_unilateral: column.integer,
    image_url: column.text,
    license_name: column.text,
    license_author: column.text,
    is_active: column.integer,
  },
  { indexes: { exercise: ['exercise_id'] } },
);

const variation_equipment = new Table(
  { ...std, variation_id: column.text, equipment_id: column.text },
  { indexes: { variation: ['variation_id'], equipment: ['equipment_id'] } },
);

const variation_muscles = new Table(
  { ...std, variation_id: column.text, muscle_group_id: column.text, role: column.text },
  { indexes: { variation: ['variation_id'] } },
);

const plans = new Table({
  ...std,
  name: column.text,
  notes: column.text,
  visibility: column.text,
  schedule_days: column.text,
  reminder_enabled: column.integer,
  reminder_time: column.text,
  copied_from_plan_id: column.text,
  copied_from_user_id: column.text,
  archived_at: column.text,
});

const plan_entries = new Table(
  {
    ...std,
    plan_id: column.text,
    position: column.integer,
    exercise_id: column.text,
    preferred_variation_id: column.text,
    target_sets: column.integer,
    target_reps_min: column.integer,
    target_reps_max: column.integer,
    notes: column.text,
  },
  { indexes: { plan: ['plan_id', 'position'] } },
);

const plan_entry_alternatives = new Table(
  { ...std, plan_entry_id: column.text, variation_id: column.text, position: column.integer },
  { indexes: { entry: ['plan_entry_id', 'position'] } },
);

const sessions = new Table(
  {
    ...std,
    status: column.text,
    plan_id: column.text,
    plan_name_snapshot: column.text,
    source_session_id: column.text,
    gym_id: column.text,
    started_at: column.text,
    ended_at: column.text,
    local_date: column.text,
    timezone: column.text,
    notes: column.text,
    visibility: column.text,
    hide_gym: column.integer,
    cover_photo_id: column.text,
    deviated_from_plan: column.integer,
  },
  { indexes: { date: ['local_date'] } },
);

const session_entries = new Table(
  {
    ...std,
    session_id: column.text,
    position: column.integer,
    exercise_id: column.text,
    variation_id: column.text,
    plan_entry_id: column.text,
    swapped_from_variation_id: column.text,
    origin: column.text,
    status: column.text,
    target_sets: column.integer,
    target_reps_min: column.integer,
    target_reps_max: column.integer,
    notes: column.text,
  },
  { indexes: { session: ['session_id', 'position'] } },
);

const sets = new Table(
  {
    ...std,
    session_id: column.text,
    session_entry_id: column.text,
    variation_id: column.text,
    position: column.integer,
    set_type: column.text,
    weight_value: column.real,
    weight_unit: column.text,
    weight_kg: column.real,
    bodyweight_kg: column.real,
    reps: column.integer,
    reps_left: column.integer,
    reps_right: column.integer,
    duration_seconds: column.integer,
    distance_m: column.real,
    rpe: column.real,
    rir: column.integer,
    note: column.text,
    completed_at: column.text,
  },
  {
    indexes: {
      entry: ['session_entry_id', 'position'],
      variation: ['variation_id', 'completed_at'],
    },
  },
);

const photos = new Table(
  {
    ...std,
    session_id: column.text,
    storage_path: column.text,
    visibility: column.text,
    is_cover: column.integer,
    width: column.integer,
    height: column.integer,
  },
  { indexes: { session: ['session_id'] } },
);

const body_metrics = new Table(
  {
    ...std,
    measured_on: column.text,
    weight_value: column.real,
    weight_unit: column.text,
    weight_kg: column.real,
    height_cm: column.real,
    session_id: column.text,
  },
  { indexes: { date: ['measured_on'] } },
);

// Rebuilt on the phone from sets, then synced so friends see PRs (flows.md 8).
const personal_records = new Table(
  {
    ...std,
    variation_id: column.text,
    set_id: column.text,
    session_id: column.text,
    record_type: column.text,
    unit_group: column.text,
    weight_kg: column.real,
    stack_level: column.real,
    reps: column.integer,
    volume_kg: column.real,
    stack_volume: column.real,
    achieved_on: column.text,
    superseded_at: column.text,
    improved: column.integer,
  },
  { indexes: { variation: ['variation_id'], session: ['session_id'], set: ['set_id'] } },
);

const gyms = new Table({
  ...std,
  name: column.text,
  equipment_configured: column.integer,
  last_used_at: column.text,
});

const gym_equipment = new Table(
  { ...std, gym_id: column.text, equipment_id: column.text, learned: column.integer },
  { indexes: { gym: ['gym_id'] } },
);

const nutrition_logs = new Table(
  {
    ...std,
    log_date: column.text,
    calories: column.integer,
    protein_g: column.real,
    carbs_g: column.real,
    fat_g: column.real,
    note: column.text,
  },
  { indexes: { date: ['log_date'] } },
);

const recovery_inputs = new Table({ ...std, recorded_at: column.text, readiness: column.integer });

const muscle_soreness = new Table(
  {
    ...std,
    recovery_input_id: column.text,
    muscle_group_id: column.integer,
    soreness: column.integer,
    override: column.text,
  },
  { indexes: { input: ['recovery_input_id'] } },
);

const weekly_goals = new Table({ ...std, goal: column.integer, effective_from: column.text });

// Local-only tables: never uploaded.

/** Photo files waiting to upload (api.md 5.1): pending → uploaded / failed. */
const photo_uploads = new Table(
  {
    photo_id: column.text,
    storage_path: column.text,
    local_uri: column.text,
    status: column.text,
    attempts: column.integer,
    last_error: column.text,
    created_at: column.text,
  },
  { localOnly: true },
);

/** Changes the server rejected (api.md 3.3): kept, never silently discarded. */
const failed_uploads = new Table(
  {
    table_name: column.text,
    row_id: column.text,
    op: column.text,
    data: column.text,
    error_code: column.text,
    error_message: column.text,
    created_at: column.text,
  },
  { localOnly: true },
);

export const AppSchema = new Schema({
  profiles,
  muscle_groups,
  equipment,
  exercises,
  exercise_muscles,
  variations,
  variation_equipment,
  variation_muscles,
  plans,
  plan_entries,
  plan_entry_alternatives,
  sessions,
  session_entries,
  sets,
  photos,
  body_metrics,
  personal_records,
  gyms,
  gym_equipment,
  nutrition_logs,
  recovery_inputs,
  muscle_soreness,
  weekly_goals,
  photo_uploads,
  failed_uploads,
});

export type Database = (typeof AppSchema)['types'];
export type ProfileRow = Database['profiles'];
export type PlanRow = Database['plans'];
export type SessionRow = Database['sessions'];
export type SessionEntryRow = Database['session_entries'];
export type SetRow = Database['sets'];
export type VariationRow = Database['variations'];

/** Synced array and jsonb columns travel as JSON text locally; parsed before upload. */
export const ARRAY_COLUMNS: Record<string, string[]> = {
  plans: ['schedule_days'],
  profiles: ['notification_settings'],
};
