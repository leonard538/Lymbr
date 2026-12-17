-- Nightly purge of soft-deleted rows (api.md 6.1, rules.md section 3). Called
-- by the NestJS cleanup job with the secret key; never by the app.
--
-- The job first removes the photo files that purge_soft_deleted() would
-- orphan (purgeable_photo_paths), then deletes the rows. A row that history
-- still points at (a deleted custom variation used in old sets) is kept.

create function public.purgeable_photo_paths(p_cutoff timestamptz)
returns setof text
language sql stable security definer set search_path = ''
as $$
  select p.storage_path
  from public.photos p
  join public.sessions s on s.id = p.session_id
  where p.deleted_at < p_cutoff or s.deleted_at < p_cutoff;
$$;

create function public.purge_soft_deleted(p_cutoff timestamptz) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  t text;
  r record;
  n integer;
  v_counts jsonb := '{}'::jsonb;
begin
  -- Children before parents, so most rows go on the first try.
  foreach t in array array[
    'comments', 'muscle_soreness', 'recovery_inputs', 'nutrition_logs', 'weekly_goals',
    'body_metrics', 'personal_records', 'photos', 'sets', 'session_entries', 'sessions',
    'gym_equipment', 'gyms', 'plan_entry_alternatives', 'plan_entries', 'plans',
    'variation_muscles', 'variation_equipment', 'exercise_muscles', 'variations', 'exercises',
    'equipment'
  ] loop
    n := 0;
    for r in execute format('select id from public.%I where deleted_at < $1', t) using p_cutoff loop
      begin
        execute format('delete from public.%I where id = $1', t) using r.id;
        n := n + 1;
      exception when foreign_key_violation then
        null; -- still referenced by history: keep it
      end;
    end loop;
    if n > 0 then
      v_counts := v_counts || jsonb_build_object(t, n);
    end if;
  end loop;
  return v_counts;
end;
$$;

revoke execute on function public.purgeable_photo_paths from public, anon, authenticated;
revoke execute on function public.purge_soft_deleted from public, anon, authenticated;
grant execute on function public.purgeable_photo_paths to service_role;
grant execute on function public.purge_soft_deleted to service_role;
