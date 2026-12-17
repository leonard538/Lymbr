-- Sessions, entries, sets and photos (data-model.md section 4.5, US1).
--
-- Additions to data-model.md:
-- * session_entries.target_sets / target_reps_min / target_reps_max: the
--   plan's targets copied at start, so the session shows them without reading
--   the plan again (rules.md section 2: sessions are history).
-- * sessions.gym_id has no foreign key yet; it gets one with the gyms table.
-- personal_records arrives with US5.

create table public.sessions (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  status public.session_status not null default 'active',
  plan_id uuid references public.plans (id) on delete set null,
  plan_name_snapshot text,
  source_session_id uuid,
  gym_id uuid,
  started_at timestamptz not null,
  ended_at timestamptz,
  local_date date not null,
  timezone text not null,
  notes text,
  visibility public.visibility not null default 'private',
  hide_gym boolean not null default false,
  cover_photo_id uuid,
  deviated_from_plan boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);

create table public.session_entries (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  position integer not null,
  exercise_id uuid not null references public.exercises (id),
  variation_id uuid not null references public.variations (id),
  plan_entry_id uuid,
  swapped_from_variation_id uuid references public.variations (id),
  origin public.entry_origin not null,
  status public.entry_status not null default 'pending',
  target_sets smallint,
  target_reps_min smallint,
  target_reps_max smallint,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.sets (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  session_entry_id uuid not null references public.session_entries (id) on delete cascade,
  variation_id uuid not null references public.variations (id),
  position integer not null,
  set_type public.set_type not null default 'working',
  weight_value numeric(7, 3) check (weight_value >= 0),
  weight_unit public.weight_unit,
  weight_kg numeric(8, 3),
  bodyweight_kg numeric(6, 2) check (bodyweight_kg > 0),
  reps smallint check (reps >= 0),
  reps_left smallint check (reps_left >= 0),
  reps_right smallint check (reps_right >= 0),
  duration_seconds integer check (duration_seconds >= 0),
  distance_m numeric(9, 2) check (distance_m >= 0),
  rpe numeric(3, 1) check (rpe between 1 and 10 and rpe * 2 = floor(rpe * 2)),
  rir smallint check (rir between 0 and 10),
  note text check (char_length(note) <= 500),
  completed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (weight_unit <> 'stack' or weight_kg is null),
  check (weight_value is null or weight_unit is not null),
  check (rpe is null or rir is null)
);

create table public.photos (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  storage_path text not null,
  visibility public.visibility not null default 'private',
  is_cover boolean not null default false,
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.sessions
  add constraint sessions_cover_photo_fk foreign key (cover_photo_id)
  references public.photos (id) on delete set null deferrable initially deferred;

create index sessions_owner_date on public.sessions (owner_id, local_date desc);
create index session_entries_session on public.session_entries (session_id, position);
create index sets_owner_variation on public.sets (owner_id, variation_id, completed_at desc);
create index sets_entry on public.sets (session_entry_id, position);
create unique index photos_one_cover on public.photos (session_id)
  where is_cover and deleted_at is null;

do $$
declare t text;
begin
  foreach t in array array['sessions', 'session_entries', 'sets', 'photos'] loop
    execute format(
      'create trigger %1$s_set_updated_at before update on public.%1$s
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- Triggers (data-model.md section 6.2) -------------------------------------

-- The variation must belong to the entry's exercise.
create function public.entry_variation_matches_exercise() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Read through jsonb: the two tables name the column differently.
  v_id uuid := coalesce(to_jsonb(new) ->> 'preferred_variation_id',
                        to_jsonb(new) ->> 'variation_id')::uuid;
begin
  if not exists (
    select 1 from public.variations v where v.id = v_id and v.exercise_id = new.exercise_id
  ) then
    raise exception 'Variation does not belong to the exercise'
      using errcode = '23514', hint = 'INVALID_INPUT';
  end if;
  return new;
end;
$$;

create trigger session_entries_variation_check
  before insert or update of exercise_id, variation_id on public.session_entries
  for each row execute function public.entry_variation_matches_exercise();
create trigger plan_entries_variation_check
  before insert or update of exercise_id, preferred_variation_id on public.plan_entries
  for each row execute function public.entry_variation_matches_exercise();

-- Recompute weight_kg the same way packages/shared computeSetWeightKg does.
create function public.check_set_weight_kg() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v public.variations;
  load_kg numeric;
begin
  select * into v from public.variations where id = new.variation_id;

  if new.weight_unit = 'stack' then
    new.weight_kg := null;
    return new;
  end if;

  load_kg := case
    when new.weight_value is null then null
    when new.weight_unit = 'lb' then new.weight_value * public.lb_to_kg()
    else new.weight_value end;

  if v.uses_bodyweight or v.is_assisted then
    if load_kg is null then
      new.weight_kg := new.bodyweight_kg;
    elsif v.is_assisted then
      new.weight_kg := coalesce(new.bodyweight_kg, 0) - load_kg;
    else
      new.weight_kg := coalesce(new.bodyweight_kg, 0) + load_kg;
    end if;
  else
    new.weight_kg := load_kg;
  end if;
  return new;
end;
$$;

create trigger sets_check_weight_kg before insert or update on public.sets
  for each row execute function public.check_set_weight_kg();

-- At most 5 live photos per session (FR-036).
create function public.max_five_photos() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is null and (
    select count(*) from public.photos p
    where p.session_id = new.session_id and p.deleted_at is null and p.id <> new.id
  ) >= 5 then
    raise exception 'A session can have at most 5 photos'
      using errcode = '23514', hint = 'INVALID_INPUT';
  end if;
  return new;
end;
$$;

create trigger photos_max_five before insert or update of deleted_at, session_id on public.photos
  for each row execute function public.max_five_photos();

-- RLS: owner-only until sharing arrives (can_view_session) -------------------

alter table public.sessions enable row level security;
alter table public.session_entries enable row level security;
alter table public.sets enable row level security;
alter table public.photos enable row level security;

create function public.owns_session(p_session_id uuid) returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s
    where s.id = p_session_id and s.owner_id = (select auth.uid())
  );
$$;

create policy sessions_select on public.sessions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy sessions_insert on public.sessions for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.plans p
         where p.id = plan_id and p.owner_id = (select auth.uid())))
  );
create policy sessions_update on public.sessions for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.plans p
         where p.id = plan_id and p.owner_id = (select auth.uid())))
  );

create policy session_entries_select on public.session_entries for select to authenticated
  using (owner_id = (select auth.uid()));
create policy session_entries_insert on public.session_entries for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and public.can_use_variation(variation_id)
  );
create policy session_entries_update on public.session_entries for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and public.can_use_variation(variation_id)
  );

create policy sets_select on public.sets for select to authenticated
  using (owner_id = (select auth.uid()));
create policy sets_insert on public.sets for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and exists (select 1 from public.session_entries e
                where e.id = session_entry_id and e.session_id = sets.session_id
                  and e.owner_id = (select auth.uid()))
    and public.can_use_variation(variation_id)
  );
create policy sets_update on public.sets for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and exists (select 1 from public.session_entries e
                where e.id = session_entry_id and e.session_id = sets.session_id
                  and e.owner_id = (select auth.uid()))
    and public.can_use_variation(variation_id)
  );

create policy photos_select on public.photos for select to authenticated
  using (owner_id = (select auth.uid()));
create policy photos_insert on public.photos for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and storage_path = owner_id::text || '/' || session_id::text || '/' || id::text || '.jpg'
  );
create policy photos_update on public.photos for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and public.owns_session(session_id)
    and storage_path = owner_id::text || '/' || session_id::text || '/' || id::text || '.jpg'
  );

revoke delete on public.sessions, public.session_entries, public.sets, public.photos
  from anon, authenticated;

-- Storage: private session-photos bucket (data-model.md "Storage policies").
-- Path: {owner_id}/{session_id}/{photo_id}.jpg. Friends' read access arrives
-- with sharing.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('session-photos', 'session-photos', false, 10485760, array['image/jpeg']);

create policy session_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'session-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy session_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'session-photos'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy session_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'session-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'session-photos'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy session_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'session-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
