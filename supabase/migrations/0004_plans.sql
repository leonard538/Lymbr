-- Plans (data-model.md section 4.4, US3). plan_shares arrives with social.

create table public.plans (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  notes text,
  visibility public.visibility not null default 'private',
  schedule_days smallint[] check (schedule_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  reminder_enabled boolean not null default false,
  reminder_time time,
  copied_from_plan_id uuid,
  copied_from_user_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.plan_entries (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  position integer not null,
  exercise_id uuid not null references public.exercises (id),
  preferred_variation_id uuid not null references public.variations (id),
  target_sets smallint check (target_sets between 1 and 50),
  target_reps_min smallint check (target_reps_min between 1 and 1000),
  target_reps_max smallint check (target_reps_max between 1 and 1000),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (target_reps_min is null or target_reps_max is null or target_reps_min <= target_reps_max)
);

create table public.plan_entry_alternatives (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  plan_entry_id uuid not null references public.plan_entries (id) on delete cascade,
  variation_id uuid not null references public.variations (id),
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index plan_entries_plan on public.plan_entries (plan_id, position);
create index plan_entry_alternatives_entry on public.plan_entry_alternatives (plan_entry_id, position);

create trigger plans_set_updated_at before update on public.plans
  for each row execute function public.set_updated_at();
create trigger plan_entries_set_updated_at before update on public.plan_entries
  for each row execute function public.set_updated_at();
create trigger plan_entry_alternatives_set_updated_at before update on public.plan_entry_alternatives
  for each row execute function public.set_updated_at();

-- A variation the user may reference: a library one or their own.
create function public.can_use_variation(p_variation_id uuid) returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.variations v
    where v.id = p_variation_id
      and (v.owner_id is null or v.owner_id = (select auth.uid()))
  );
$$;

-- Owner-only until plan sharing arrives (can_view_plan).
alter table public.plans enable row level security;
alter table public.plan_entries enable row level security;
alter table public.plan_entry_alternatives enable row level security;

create policy plans_select on public.plans for select to authenticated
  using (owner_id = (select auth.uid()));
create policy plans_insert on public.plans for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy plans_update on public.plans for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy plan_entries_select on public.plan_entries for select to authenticated
  using (owner_id = (select auth.uid()));
create policy plan_entries_insert on public.plan_entries for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.plans p
                where p.id = plan_id and p.owner_id = (select auth.uid()))
    and public.can_use_variation(preferred_variation_id)
  );
create policy plan_entries_update on public.plan_entries for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.plans p
                where p.id = plan_id and p.owner_id = (select auth.uid()))
    and public.can_use_variation(preferred_variation_id)
  );

create policy plan_entry_alternatives_select on public.plan_entry_alternatives
  for select to authenticated using (owner_id = (select auth.uid()));
create policy plan_entry_alternatives_insert on public.plan_entry_alternatives
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.plan_entries e
                where e.id = plan_entry_id and e.owner_id = (select auth.uid()))
    and public.can_use_variation(variation_id)
  );
create policy plan_entry_alternatives_update on public.plan_entry_alternatives
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.plan_entries e
                where e.id = plan_entry_id and e.owner_id = (select auth.uid()))
    and public.can_use_variation(variation_id)
  );

revoke delete on public.plans, public.plan_entries, public.plan_entry_alternatives
  from anon, authenticated;
