-- Body metrics (data-model.md section 4.6, US4). Always private: owner-only
-- policies with no sharing path (FR-102).

create table public.body_metrics (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  measured_on date not null,
  weight_value numeric(6, 2) check (weight_value > 0),
  weight_unit public.weight_unit check (weight_unit in ('kg', 'lb')),
  weight_kg numeric(6, 2),
  height_cm numeric(5, 1) check (height_cm between 50 and 300),
  session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (weight_value is not null or height_cm is not null),
  check ((weight_value is null) = (weight_unit is null))
);

create index body_metrics_owner_date on public.body_metrics (owner_id, measured_on);

create trigger body_metrics_set_updated_at before update on public.body_metrics
  for each row execute function public.set_updated_at();

create function public.check_body_weight_kg() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.weight_kg := case
    when new.weight_value is null then null
    when new.weight_unit = 'lb' then new.weight_value * public.lb_to_kg()
    else new.weight_value end;
  return new;
end;
$$;

create trigger body_metrics_check_weight_kg before insert or update on public.body_metrics
  for each row execute function public.check_body_weight_kg();

alter table public.body_metrics enable row level security;

create policy body_metrics_select on public.body_metrics for select to authenticated
  using (owner_id = (select auth.uid()));
create policy body_metrics_insert on public.body_metrics for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (session_id is null or public.owns_session(session_id))
  );
create policy body_metrics_update on public.body_metrics for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (session_id is null or public.owns_session(session_id))
  );

revoke delete on public.body_metrics from anon, authenticated;
