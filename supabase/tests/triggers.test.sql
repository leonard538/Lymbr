-- Triggers and checks (data-model.md section 6.2). Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into public.exercises (id, source, wger_key, name) values
  ('e0000000-0000-4000-8000-000000000001', 'wger', 'ex:pgtap-1', 'Bench press'),
  ('e0000000-0000-4000-8000-000000000002', 'wger', 'ex:pgtap-2', 'Pull-up');
insert into public.variations (id, exercise_id, source, wger_exercise_id, name, uses_bodyweight, is_assisted) values
  ('f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'wger', 999999001, 'Bench', false, false),
  ('f0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', 'wger', 999999002, 'Pull-up', true, false),
  ('f0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002', 'wger', 999999003, 'Assisted pull-up', false, true);
insert into public.sessions (id, owner_id, started_at, local_date, timezone)
values ('30000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now(), current_date, 'UTC');
insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin) values
  ('31000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '30000000-0000-4000-8000-000000000001', 0, 'e0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000001', 'added'),
  ('31000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '30000000-0000-4000-8000-000000000001', 1, 'e0000000-0000-4000-8000-000000000002',
   'f0000000-0000-4000-8000-000000000002', 'added');

create function pg_temp.add_set(entry uuid, variation uuid, val numeric, unit public.weight_unit,
                                bw numeric default null, claimed numeric default 999)
returns numeric language sql as $$
  insert into public.sets (id, owner_id, session_id, session_entry_id, variation_id, position,
                           weight_value, weight_unit, bodyweight_kg, weight_kg, reps, completed_at)
  values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          '30000000-0000-4000-8000-000000000001', entry, variation, 0, val, unit, bw, claimed, 5, now())
  returning weight_kg;
$$;

select is(pg_temp.add_set('31000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 100, 'lb'),
          45.359::numeric, 'lb converts with 0.45359237 and ignores the client value');
select is(pg_temp.add_set('31000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 60, 'kg'),
          60.000::numeric, 'kg stays as entered');
select is(pg_temp.add_set('31000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 8, 'stack'),
          null, 'stack sets have no weight_kg');
select is(pg_temp.add_set('31000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 10, 'kg', 70),
          80.000::numeric, 'bodyweight variation adds body weight');
select is(pg_temp.add_set('31000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', null, null, 70),
          70.000::numeric, 'bodyweight variation with no load uses body weight');
select is(pg_temp.add_set('31000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000003', 20, 'kg', 70),
          50.000::numeric, 'assisted variation subtracts assistance');

select throws_ok(
  $$ insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin)
     values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '30000000-0000-4000-8000-000000000001',
             2, 'e0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002', 'added') $$,
  '23514', 'Variation does not belong to the exercise', 'entry variation must belong to its exercise');
select throws_ok(
  $$ select pg_temp.add_set('31000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 50, null) $$,
  '23514', null, 'a weight needs a unit');

-- Photos: at most 5 live per session, one cover.
insert into public.photos (id, owner_id, session_id, storage_path, is_cover)
select id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '30000000-0000-4000-8000-000000000001',
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/30000000-0000-4000-8000-000000000001/' || id || '.jpg',
       n = 1
from (select gen_random_uuid() as id, n from generate_series(1, 5) n) p;
select throws_ok(
  $$ insert into public.photos (id, owner_id, session_id, storage_path)
     values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '30000000-0000-4000-8000-000000000001', 'x') $$,
  '23514', 'A session can have at most 5 photos', 'a sixth live photo is rejected');
update public.photos set deleted_at = now()
where id = (select id from public.photos where not is_cover limit 1);
select lives_ok(
  $$ insert into public.photos (id, owner_id, session_id, storage_path)
     values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '30000000-0000-4000-8000-000000000001', 'x') $$,
  'a soft-deleted photo frees a slot');
select throws_ok(
  $$ update public.photos set is_cover = true where not is_cover and deleted_at is null $$,
  '23505', null, 'only one cover photo per session');

-- Body metrics.
insert into public.body_metrics (id, owner_id, measured_on, weight_value, weight_unit)
values ('10000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, 150, 'lb');
select is((select weight_kg from public.body_metrics), 68.04::numeric, 'body weight in lb is converted');

-- updated_at is set by the server.
update public.body_metrics set updated_at = '2000-01-01', height_cm = 180;
select ok((select updated_at > '2020-01-01' from public.body_metrics), 'server owns updated_at');

select * from finish();
rollback;
