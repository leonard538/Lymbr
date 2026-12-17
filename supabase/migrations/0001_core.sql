-- Shared building blocks (data-model.md sections 1-2): extensions, enums and
-- the updated_at trigger used by every synced table.

create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.weight_unit as enum ('kg', 'lb', 'stack');
create type public.visibility as enum ('private', 'friends');
create type public.content_source as enum ('wger', 'custom');
create type public.tracking_type as enum (
  'weight_reps', 'reps_only', 'duration', 'distance', 'duration_distance'
);
create type public.set_type as enum ('warmup', 'working', 'drop', 'failure');
create type public.muscle_role as enum ('primary', 'secondary');
create type public.session_status as enum ('active', 'finished');
create type public.entry_origin as enum ('planned', 'added');
create type public.entry_status as enum ('pending', 'done', 'skipped');

-- The server owns updated_at, so phone clock drift never decides a conflict
-- (architecture.md section 5.2).
create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- The single kg/lb constant on the server side; it must equal LB_TO_KG in
-- packages/shared/src/units.ts (rules.md section 2).
create function public.lb_to_kg() returns numeric
language sql immutable
set search_path = ''
as $$ select 0.45359237::numeric $$;
