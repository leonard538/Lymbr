-- Purge of soft-deleted rows (0009_cleanup.sql). Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email, raw_user_meta_data)
  values ('d8000000-0000-4000-8000-0000000000a8', 'cleo@pgtap.test', '{"display_name":"Cleo"}');
insert into public.exercises (id, owner_id, source, name) values
  ('e4000000-0000-4000-8000-000000000001', 'd8000000-0000-4000-8000-0000000000a8', 'custom', 'Old press');
insert into public.variations (id, exercise_id, owner_id, source, name, deleted_at) values
  ('f4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001',
   'd8000000-0000-4000-8000-0000000000a8', 'custom', 'Used, deleted', now() - interval '40 days'),
  ('f4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000001',
   'd8000000-0000-4000-8000-0000000000a8', 'custom', 'Unused, deleted', now() - interval '40 days');
insert into public.sessions (id, owner_id, status, started_at, ended_at, local_date, timezone, deleted_at) values
  ('51000000-0000-4000-8000-0000000000e1', 'd8000000-0000-4000-8000-0000000000a8', 'finished',
   now() - interval '50 days', now() - interval '50 days', current_date - 50, 'UTC', now() - interval '31 days'),
  ('51000000-0000-4000-8000-0000000000e2', 'd8000000-0000-4000-8000-0000000000a8', 'finished',
   now() - interval '5 days', now() - interval '5 days', current_date - 5, 'UTC', now() - interval '2 days'),
  ('51000000-0000-4000-8000-0000000000e3', 'd8000000-0000-4000-8000-0000000000a8', 'finished',
   now() - interval '3 days', now() - interval '3 days', current_date - 3, 'UTC', null);
insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin)
  values ('52000000-0000-4000-8000-0000000000e3', 'd8000000-0000-4000-8000-0000000000a8',
          '51000000-0000-4000-8000-0000000000e3', 0, 'e4000000-0000-4000-8000-000000000001',
          'f4000000-0000-4000-8000-000000000001', 'added');
insert into public.photos (id, owner_id, session_id, storage_path) values
  ('55000000-0000-4000-8000-0000000000e1', 'd8000000-0000-4000-8000-0000000000a8',
   '51000000-0000-4000-8000-0000000000e1', 'd8/old-session.jpg');
insert into public.photos (id, owner_id, session_id, storage_path, deleted_at) values
  ('55000000-0000-4000-8000-0000000000e3', 'd8000000-0000-4000-8000-0000000000a8',
   '51000000-0000-4000-8000-0000000000e3', 'd8/deleted-photo.jpg', now() - interval '35 days');

select is((select array_agg(p order by p) from public.purgeable_photo_paths(now() - interval '30 days') p
           where p like 'd8/%'),
          array['d8/deleted-photo.jpg', 'd8/old-session.jpg'],
          'photo files of purged photos and purged sessions are listed');
select is((public.purge_soft_deleted(now() - interval '30 days') ->> 'sessions')::int >= 1, true,
          'old soft-deleted sessions are purged');
select is((select count(*)::int from public.sessions where owner_id = 'd8000000-0000-4000-8000-0000000000a8'),
          2, 'recently deleted and live sessions stay');
select is((select count(*)::int from public.photos where owner_id = 'd8000000-0000-4000-8000-0000000000a8'),
          0, 'photo rows go with them');
select is((select count(*)::int from public.variations where id = 'f4000000-0000-4000-8000-000000000001'),
          1, 'a deleted variation that history uses is kept');
select is((select count(*)::int from public.variations where id = 'f4000000-0000-4000-8000-000000000002'),
          0, 'an unused deleted variation is purged');

set local role authenticated;
select throws_ok($$ select public.purge_soft_deleted(now()) $$, '42501', null,
                 'signed-in users cannot run the purge');

select * from finish();
rollback;
