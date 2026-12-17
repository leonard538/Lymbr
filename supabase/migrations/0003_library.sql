-- Exercise library and variations (data-model.md section 4.2, US2).
--
-- Library rows (owner_id is null) are written only by the wger import with
-- the secret key. Custom rows belong to their owner. Sharing custom rows with
-- friends (can_view_variation) arrives with the social migrations; until then
-- custom rows are owner-only.
--
-- wger now identifies variation groups by UUID, so exercises store
-- wger_group_uuid (text) instead of an integer group id. An ungrouped wger
-- exercise becomes its own exercise keyed by wger_key 'ex:<id>'.

create table public.muscle_groups (
  id smallint primary key,
  slug text not null unique,
  name text not null,
  body_side text not null check (body_side in ('front', 'back', 'both')),
  svg_region_ids text[] not null default '{}'
);

create table public.wger_muscle_map (
  wger_muscle_id integer primary key,
  muscle_group_id smallint not null references public.muscle_groups (id)
);

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  wger_id integer unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  source public.content_source not null,
  wger_key text unique,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  category text,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((owner_id is null) = (source = 'wger'))
);

create table public.exercise_muscles (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  muscle_group_id smallint not null references public.muscle_groups (id),
  role public.muscle_role not null,
  owner_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (exercise_id, muscle_group_id)
);

create table public.variations (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete cascade,
  source public.content_source not null,
  wger_exercise_id integer unique,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  tracking_type public.tracking_type not null default 'weight_reps',
  default_unit public.weight_unit,
  uses_bodyweight boolean not null default false,
  is_assisted boolean not null default false,
  is_unilateral boolean not null default false,
  image_url text,
  license_name text,
  license_author text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((owner_id is null) = (source = 'wger'))
);

create table public.variation_equipment (
  id uuid primary key default gen_random_uuid(),
  variation_id uuid not null references public.variations (id) on delete cascade,
  equipment_id uuid not null references public.equipment (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (variation_id, equipment_id)
);

create table public.variation_muscles (
  id uuid primary key default gen_random_uuid(),
  variation_id uuid not null references public.variations (id) on delete cascade,
  muscle_group_id smallint not null references public.muscle_groups (id),
  role public.muscle_role not null,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (variation_id, muscle_group_id)
);

-- Import run summaries (api.md section 6.3). Server-only: RLS on, no policies.
create table public.wger_import_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  exercises_upserted integer not null default 0,
  variations_upserted integer not null default 0,
  deactivated integer not null default 0,
  error text
);

create index exercises_name_trgm on public.exercises using gin (name extensions.gin_trgm_ops);
create index variations_name_trgm on public.variations using gin (name extensions.gin_trgm_ops);
create index variations_exercise on public.variations (exercise_id);
create index exercise_muscles_exercise on public.exercise_muscles (exercise_id);
create index variation_equipment_variation on public.variation_equipment (variation_id);

do $$
declare t text;
begin
  foreach t in array array[
    'equipment', 'exercises', 'exercise_muscles', 'variations',
    'variation_equipment', 'variation_muscles'
  ] loop
    execute format(
      'create trigger %1$s_set_updated_at before update on public.%1$s
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- RLS ---------------------------------------------------------------------

alter table public.muscle_groups enable row level security;
alter table public.wger_muscle_map enable row level security;
alter table public.equipment enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_muscles enable row level security;
alter table public.variations enable row level security;
alter table public.variation_equipment enable row level security;
alter table public.variation_muscles enable row level security;
alter table public.wger_import_runs enable row level security;

create policy muscle_groups_select on public.muscle_groups
  for select to authenticated using (true);
create policy wger_muscle_map_select on public.wger_muscle_map
  for select to authenticated using (true);

-- Library rows readable by every signed-in user; custom rows by their owner.
create policy equipment_select on public.equipment for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy exercises_select on public.exercises for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy exercise_muscles_select on public.exercise_muscles for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy variations_select on public.variations for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy variation_equipment_select on public.variation_equipment for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy variation_muscles_select on public.variation_muscles for select to authenticated
  using (owner_id = (select auth.uid()));

-- Writes: owner only, custom rows only, and every parent must be visible to
-- the writer (library or own), so nobody can attach rows to someone else's
-- exercise.
create policy equipment_insert on public.equipment for insert to authenticated
  with check (owner_id = (select auth.uid()) and wger_id is null);
create policy equipment_update on public.equipment for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and wger_id is null);

create policy exercises_insert on public.exercises for insert to authenticated
  with check (owner_id = (select auth.uid()) and source = 'custom' and wger_key is null);
create policy exercises_update on public.exercises for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and source = 'custom' and wger_key is null);

create policy exercise_muscles_insert on public.exercise_muscles for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.exercises e
                where e.id = exercise_id and e.owner_id = (select auth.uid()))
  );
create policy exercise_muscles_update on public.exercise_muscles for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.exercises e
                where e.id = exercise_id and e.owner_id = (select auth.uid()))
  );

-- A custom variation may sit under a library exercise or the user's own.
create policy variations_insert on public.variations for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and source = 'custom' and wger_exercise_id is null
    and exists (select 1 from public.exercises e where e.id = exercise_id
                and (e.owner_id is null or e.owner_id = (select auth.uid())))
  );
create policy variations_update on public.variations for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and source = 'custom' and wger_exercise_id is null
    and exists (select 1 from public.exercises e where e.id = exercise_id
                and (e.owner_id is null or e.owner_id = (select auth.uid())))
  );

create policy variation_equipment_insert on public.variation_equipment for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.variations v
                where v.id = variation_id and v.owner_id = (select auth.uid()))
    and exists (select 1 from public.equipment q where q.id = equipment_id
                and (q.owner_id is null or q.owner_id = (select auth.uid())))
  );
create policy variation_equipment_update on public.variation_equipment for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.variations v
                where v.id = variation_id and v.owner_id = (select auth.uid()))
    and exists (select 1 from public.equipment q where q.id = equipment_id
                and (q.owner_id is null or q.owner_id = (select auth.uid())))
  );

create policy variation_muscles_insert on public.variation_muscles for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.variations v where v.id = variation_id
                and (v.owner_id is null or v.owner_id = (select auth.uid())))
  );
create policy variation_muscles_update on public.variation_muscles for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.variations v where v.id = variation_id
                and (v.owner_id is null or v.owner_id = (select auth.uid())))
  );

-- Soft deletes only (rules.md section 2): no client DELETE on synced tables.
revoke delete on public.equipment, public.exercises, public.exercise_muscles,
  public.variations, public.variation_equipment, public.variation_muscles
  from anon, authenticated;
revoke all on public.muscle_groups, public.wger_muscle_map, public.wger_import_runs
  from anon;
revoke insert, update, delete on public.muscle_groups, public.wger_muscle_map
  from authenticated;
revoke all on public.wger_import_runs from authenticated;

-- Reference data -------------------------------------------------------------
-- Part of the migration (not seed.sql) so every environment has it.

insert into public.muscle_groups (id, slug, name, body_side, svg_region_ids) values
  (1, 'chest', 'Chest', 'front', '{chest}'),
  (2, 'upper_back', 'Upper back', 'back', '{upper_back}'),
  (3, 'lats', 'Lats', 'back', '{lats}'),
  (4, 'traps', 'Traps', 'back', '{traps}'),
  (5, 'front_delts', 'Front delts', 'front', '{front_delts}'),
  (6, 'side_delts', 'Side delts', 'both', '{side_delts}'),
  (7, 'rear_delts', 'Rear delts', 'back', '{rear_delts}'),
  (8, 'biceps', 'Biceps', 'front', '{biceps}'),
  (9, 'triceps', 'Triceps', 'back', '{triceps}'),
  (10, 'forearms', 'Forearms', 'both', '{forearms}'),
  (11, 'abs', 'Abs', 'front', '{abs}'),
  (12, 'obliques', 'Obliques', 'front', '{obliques}'),
  (13, 'lower_back', 'Lower back', 'back', '{lower_back}'),
  (14, 'glutes', 'Glutes', 'back', '{glutes}'),
  (15, 'quads', 'Quads', 'front', '{quads}'),
  (16, 'hamstrings', 'Hamstrings', 'back', '{hamstrings}'),
  (17, 'adductors', 'Adductors', 'front', '{adductors}'),
  (18, 'calves', 'Calves', 'back', '{calves}');

-- wger muscle ids, checked against https://wger.de/api/v2/muscle/ (Dec 2026).
insert into public.wger_muscle_map (wger_muscle_id, muscle_group_id) values
  (1, 8),   -- Biceps brachii
  (2, 5),   -- Anterior deltoid
  (3, 12),  -- Serratus anterior
  (4, 1),   -- Pectoralis major
  (5, 9),   -- Triceps brachii
  (6, 11),  -- Rectus abdominis
  (7, 18),  -- Gastrocnemius
  (8, 14),  -- Gluteus maximus
  (9, 4),   -- Trapezius
  (10, 15), -- Quadriceps femoris
  (11, 16), -- Biceps femoris
  (12, 3),  -- Latissimus dorsi
  (13, 8),  -- Brachialis
  (14, 12), -- Obliquus externus abdominis
  (15, 18); -- Soleus

-- Standard equipment. wger rows keep their wger id; the import refreshes
-- their names. The rest is the gym equipment wger doesn't list.
insert into public.equipment (name, wger_id) values
  ('Barbell', 1), ('SZ-bar', 2), ('Dumbbells', 3), ('Gym mat', 4),
  ('Swiss ball', 5), ('Pull-up bar', 6), ('Bench', 8), ('Incline bench', 9),
  ('Kettlebell', 10), ('Resistance band', 11), ('Cable station', 12);

insert into public.equipment (name) values
  ('Smith machine'), ('Squat rack'), ('Dip station'), ('Leg press machine'),
  ('Hack squat machine'), ('Leg extension machine'), ('Leg curl machine'),
  ('Chest press machine'), ('Shoulder press machine'), ('Pec deck'),
  ('Lat pulldown machine'), ('Seated row machine'), ('Calf raise machine'),
  ('Assisted pull-up machine'), ('Treadmill'), ('Exercise bike'), ('Rowing machine');
