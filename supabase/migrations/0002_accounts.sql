-- Accounts (data-model.md section 4.1, api.md sections 2.1 and 4.1).
-- weekly_goals, push_tokens and app_config arrive with streaks and
-- notifications; until then the goal lives on profiles.weekly_goal.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext not null unique
    check (username::text ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_path text,
  default_unit public.weight_unit not null default 'kg' check (default_unit <> 'stack'),
  display_unit public.weight_unit not null default 'kg' check (display_unit <> 'stack'),
  week_start smallint not null default 1 check (week_start between 0 and 6),
  timezone text not null default 'UTC',
  weekly_goal smallint check (weekly_goal between 1 and 14),
  streak_visibility public.visibility not null default 'private',
  current_streak_weeks integer not null default 0,
  best_streak_weeks integer not null default 0,
  volume_guide_min smallint not null default 10,
  volume_guide_max smallint not null default 20,
  notification_settings jsonb not null
    default '{"like":true,"comment":true,"friend_request":true,"plan_reminder":false}',
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Rows are created by the sign-up trigger, never by clients. Username changes
-- go through update_profile (uniqueness check); streak columns are
-- server-maintained. So clients may update only these columns.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (
  display_name, avatar_path, default_unit, display_unit, week_start, timezone,
  weekly_goal, streak_visibility, volume_guide_min, volume_guide_max,
  notification_settings, onboarded_at
) on public.profiles to authenticated;

-- Sign-up: create the profile with a temporary username (api.md section 2.1).
create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, username, display_name, timezone)
  values (
    new.id,
    'user_' || substr(replace(new.id::text, '-', ''), 1, 12),
    coalesce(nullif(trim(meta ->> 'display_name'), ''), 'Lymbr user'),
    coalesce(nullif(meta ->> 'timezone', ''), 'UTC')
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- update_profile (api.md section 4.1). Only the params given change.
create function public.update_profile(
  p_username text default null,
  p_display_name text default null,
  p_default_unit public.weight_unit default null,
  p_display_unit public.weight_unit default null,
  p_week_start smallint default null,
  p_timezone text default null,
  p_weekly_goal smallint default null,
  p_streak_visibility public.visibility default null
) returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result public.profiles;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501', hint = 'NOT_ALLOWED';
  end if;

  if p_username is not null then
    p_username := lower(trim(p_username));
    if p_username !~ '^[a-z0-9_]{3,20}$' then
      raise exception 'Username must be 3-20 characters: a-z, 0-9 or _'
        using errcode = 'P0001', hint = 'INVALID_USERNAME';
    end if;
    if exists (
      select 1 from public.profiles
      where username = p_username::extensions.citext and id <> me
    ) then
      raise exception 'Username is taken' using errcode = 'P0001', hint = 'USERNAME_TAKEN';
    end if;
  end if;

  if p_default_unit = 'stack' or p_display_unit = 'stack'
     or p_week_start not between 0 and 6
     or p_weekly_goal not between 1 and 14
     or (p_timezone is not null
         and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone))
  then
    raise exception 'Invalid profile value' using errcode = 'P0001', hint = 'INVALID_INPUT';
  end if;

  update public.profiles set
    username = coalesce(p_username::extensions.citext, username),
    display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
    default_unit = coalesce(p_default_unit, default_unit),
    display_unit = coalesce(p_display_unit, display_unit),
    week_start = coalesce(p_week_start, week_start),
    timezone = coalesce(p_timezone, timezone),
    weekly_goal = coalesce(p_weekly_goal, weekly_goal),
    streak_visibility = coalesce(p_streak_visibility, streak_visibility)
  where id = me
  returning * into result;

  return result;
end;
$$;

revoke execute on function public.update_profile from public, anon;
grant execute on function public.update_profile to authenticated;
