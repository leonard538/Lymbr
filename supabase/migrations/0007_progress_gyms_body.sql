-- Progress, gyms, nutrition, recovery and streaks (data-model.md 4.1, 4.3,
-- 4.5, 4.6, 6.3; US5, US8, US9, US10, US15).
--
-- Additions to data-model.md:
-- * personal_records.improved: true when the record beat an earlier one (the
--   first record on a variation is not a "PR" to celebrate or count in feeds).
-- * nutrition_logs ids are UUID v5 of owner + date on the phone, so deleting a
--   day and logging it again reuses the row (unique per owner and date).

create type public.record_type as enum ('heaviest', 'rep_at_weight', 'session_volume');
create type public.recovery_override as enum ('recovered', 'not_recovered');

-- Personal records ------------------------------------------------------------

create table public.personal_records (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  variation_id uuid not null references public.variations (id),
  set_id uuid references public.sets (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  record_type public.record_type not null,
  unit_group text not null check (unit_group in ('mass', 'stack')),
  weight_kg numeric(8, 3),
  stack_level numeric(7, 3),
  reps smallint,
  volume_kg numeric(10, 2),
  stack_volume numeric(10, 2),
  achieved_on date not null,
  superseded_at timestamptz,
  improved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((record_type = 'session_volume') = (set_id is null))
);

create index personal_records_current on public.personal_records (owner_id, variation_id, record_type)
  where superseded_at is null and deleted_at is null;
create index personal_records_session on public.personal_records (session_id);

-- Gyms ------------------------------------------------------------------------

create table public.gyms (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  equipment_configured boolean not null default false,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.gym_equipment (
  id uuid primary key,
  gym_id uuid not null references public.gyms (id) on delete cascade,
  equipment_id uuid not null references public.equipment (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  learned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (gym_id, equipment_id)
);

alter table public.sessions
  add constraint sessions_gym_fk foreign key (gym_id) references public.gyms (id) on delete set null;

-- Nutrition and recovery (always private, FR-102) -------------------------------

create table public.nutrition_logs (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  calories integer check (calories between 0 and 20000),
  protein_g numeric(6, 1) check (protein_g >= 0),
  carbs_g numeric(6, 1) check (carbs_g >= 0),
  fat_g numeric(6, 1) check (fat_g >= 0),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (owner_id, log_date)
);

create table public.recovery_inputs (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  recorded_at timestamptz not null,
  readiness smallint check (readiness between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.muscle_soreness (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  recovery_input_id uuid not null references public.recovery_inputs (id) on delete cascade,
  muscle_group_id smallint not null references public.muscle_groups (id),
  soreness smallint check (soreness between 0 and 3),
  override public.recovery_override,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (soreness is not null or override is not null)
);

-- Weekly goals and streaks ------------------------------------------------------

create table public.weekly_goals (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  goal smallint check (goal between 1 and 14),
  effective_from date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (owner_id, effective_from)
);

-- Feed items for public streak milestones (not synced; read through get_feed).
create table public.streak_milestones (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  weeks integer not null,
  reached_on date not null,
  created_at timestamptz not null default now(),
  unique (owner_id, weeks, reached_on)
);

do $$
declare t text;
begin
  foreach t in array array[
    'personal_records', 'gyms', 'gym_equipment', 'nutrition_logs', 'recovery_inputs',
    'muscle_soreness', 'weekly_goals'
  ] loop
    execute format(
      'create trigger %1$s_set_updated_at before update on public.%1$s
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- Streak (data-model.md 6.3). Mirrors computeStreak() in packages/shared.
create function public.is_streak_milestone(p_weeks integer) returns boolean
language sql immutable
set search_path = ''
as $$ select p_weeks in (4, 12, 26) or (p_weeks >= 52 and p_weeks % 52 = 0) $$;

create function public.recompute_streak(p_user uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile record;
  v_today date;
  v_this_week date;
  v_week date;
  v_goal smallint;
  v_count integer;
  v_run integer := 0;
  v_best integer := 0;
begin
  select week_start, timezone, current_streak_weeks, streak_visibility
    into v_profile from public.profiles where id = p_user;
  if not found then
    return;
  end if;
  begin
    v_today := (now() at time zone v_profile.timezone)::date;
  exception when others then
    v_today := (now() at time zone 'UTC')::date;
  end;
  v_this_week := v_today - ((extract(dow from v_today)::integer - v_profile.week_start + 7) % 7);

  select min(s.local_date - ((extract(dow from s.local_date)::integer - v_profile.week_start + 7) % 7))
    into v_week
    from public.sessions s
    where s.owner_id = p_user and s.status = 'finished' and s.deleted_at is null
      and s.local_date <= v_this_week + 6;

  while v_week is not null and v_week <= v_this_week loop
    v_goal := null;
    select g.goal into v_goal from public.weekly_goals g
      where g.owner_id = p_user and g.deleted_at is null and g.effective_from <= v_week + 6
      order by g.effective_from desc limit 1;
    if v_goal is not null then
      select count(*) into v_count from public.sessions s
        where s.owner_id = p_user and s.status = 'finished' and s.deleted_at is null
          and s.local_date between v_week and v_week + 6;
      if v_count >= v_goal then
        v_run := v_run + 1;
      elsif v_week < v_this_week then
        v_run := 0;
      end if;
      v_best := greatest(v_best, v_run);
    end if;
    v_week := v_week + 7;
  end loop;

  update public.profiles
    set current_streak_weeks = v_run, best_streak_weeks = v_best
    where id = p_user and (current_streak_weeks, best_streak_weeks) is distinct from (v_run, v_best);

  if v_profile.streak_visibility = 'friends' and v_run > v_profile.current_streak_weeks
     and public.is_streak_milestone(v_run) then
    insert into public.streak_milestones (owner_id, weeks, reached_on)
      values (p_user, v_run, v_today) on conflict do nothing;
  end if;
end;
$$;

revoke execute on function public.recompute_streak from public, anon, authenticated;

-- A streak problem must never reject the user's synced write.
create function public.refresh_streak() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform public.recompute_streak(new.owner_id);
  exception when others then
    raise warning 'recompute_streak failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create function public.refresh_streak_profile() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform public.recompute_streak(new.id);
  exception when others then
    raise warning 'recompute_streak failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger sessions_refresh_streak
  after insert or update of status, local_date, deleted_at on public.sessions
  for each row execute function public.refresh_streak();
create trigger weekly_goals_refresh_streak
  after insert or update on public.weekly_goals
  for each row execute function public.refresh_streak();
create trigger profiles_refresh_streak
  after update of week_start, timezone, streak_visibility on public.profiles
  for each row execute function public.refresh_streak_profile();

-- RLS: owner only (friends' read access to PRs arrives with social) ------------

alter table public.personal_records enable row level security;
alter table public.gyms enable row level security;
alter table public.gym_equipment enable row level security;
alter table public.nutrition_logs enable row level security;
alter table public.recovery_inputs enable row level security;
alter table public.muscle_soreness enable row level security;
alter table public.weekly_goals enable row level security;
alter table public.streak_milestones enable row level security;

create policy personal_records_select on public.personal_records for select to authenticated
  using (owner_id = (select auth.uid()));
create policy personal_records_insert on public.personal_records for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and public.can_use_variation(variation_id)
    and (set_id is null or exists (select 1 from public.sets s
         where s.id = set_id and s.owner_id = (select auth.uid())))
  );
create policy personal_records_update on public.personal_records for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and public.can_use_variation(variation_id)
    and (set_id is null or exists (select 1 from public.sets s
         where s.id = set_id and s.owner_id = (select auth.uid())))
  );

create policy gyms_select on public.gyms for select to authenticated
  using (owner_id = (select auth.uid()));
create policy gyms_insert on public.gyms for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy gyms_update on public.gyms for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy gym_equipment_select on public.gym_equipment for select to authenticated
  using (owner_id = (select auth.uid()));
create policy gym_equipment_insert on public.gym_equipment for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.gyms g where g.id = gym_id and g.owner_id = (select auth.uid()))
    and exists (select 1 from public.equipment q where q.id = equipment_id
                and (q.owner_id is null or q.owner_id = (select auth.uid())))
  );
create policy gym_equipment_update on public.gym_equipment for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.gyms g where g.id = gym_id and g.owner_id = (select auth.uid()))
    and exists (select 1 from public.equipment q where q.id = equipment_id
                and (q.owner_id is null or q.owner_id = (select auth.uid())))
  );

do $$
declare t text;
begin
  foreach t in array array['nutrition_logs', 'recovery_inputs', 'weekly_goals'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated
                      using (owner_id = (select auth.uid()))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated
                      with check (owner_id = (select auth.uid()))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated
                      using (owner_id = (select auth.uid()))
                      with check (owner_id = (select auth.uid()))', t);
  end loop;
end;
$$;

create policy muscle_soreness_select on public.muscle_soreness for select to authenticated
  using (owner_id = (select auth.uid()));
create policy muscle_soreness_insert on public.muscle_soreness for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.recovery_inputs r
                where r.id = recovery_input_id and r.owner_id = (select auth.uid()))
  );
create policy muscle_soreness_update on public.muscle_soreness for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.recovery_inputs r
                where r.id = recovery_input_id and r.owner_id = (select auth.uid()))
  );

-- Milestones are written only by recompute_streak; reads come with social.
create policy streak_milestones_select_own on public.streak_milestones for select to authenticated
  using (owner_id = (select auth.uid()));

-- A session may only point at the owner's own gym.
drop policy sessions_insert on public.sessions;
drop policy sessions_update on public.sessions;
create policy sessions_insert on public.sessions for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.plans p
         where p.id = plan_id and p.owner_id = (select auth.uid())))
    and (gym_id is null or exists (select 1 from public.gyms g
         where g.id = gym_id and g.owner_id = (select auth.uid())))
  );
create policy sessions_update on public.sessions for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.plans p
         where p.id = plan_id and p.owner_id = (select auth.uid())))
    and (gym_id is null or exists (select 1 from public.gyms g
         where g.id = gym_id and g.owner_id = (select auth.uid())))
  );

revoke delete on public.personal_records, public.gyms, public.gym_equipment,
  public.nutrition_logs, public.recovery_inputs, public.muscle_soreness, public.weekly_goals
  from anon, authenticated;
revoke all on public.streak_milestones from anon;
revoke insert, update, delete on public.streak_milestones from authenticated;
