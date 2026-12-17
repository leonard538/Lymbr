-- RLS: owner-only tables allow the owner and deny everyone else
-- (rules.md sections 3 and 6). Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Ana and Ben come from seed.sql.
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.act_as_anon() returns void language sql as $$
  select set_config('role', 'anon', true),
         set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;

-- Library fixture (written by the import in real life).
insert into public.exercises (id, source, wger_key, name)
values ('e0000000-0000-4000-8000-000000000001', 'wger', 'ex:pgtap-1', 'Bench press');
insert into public.variations (id, exercise_id, source, wger_exercise_id, name)
values ('f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
        'wger', 999999001, 'Barbell bench press');

-- Ana's data ---------------------------------------------------------------
select pg_temp.act_as('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

insert into public.body_metrics (id, owner_id, measured_on, weight_value, weight_unit)
values ('10000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '2026-12-01', 160, 'lb');
insert into public.plans (id, owner_id, name)
values ('20000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Push Day');
insert into public.plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id)
values ('21000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '20000000-0000-4000-8000-000000000001', 0,
        'e0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001');
insert into public.sessions (id, owner_id, started_at, local_date, timezone)
values ('30000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        now(), current_date, 'Asia/Manila');
insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin)
values ('31000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '30000000-0000-4000-8000-000000000001', 0,
        'e0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'added');
insert into public.sets (id, owner_id, session_id, session_entry_id, variation_id, position,
                         weight_value, weight_unit, reps, completed_at)
values ('32000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000001', 0, 60, 'kg', 8, now());
insert into public.exercises (id, owner_id, source, name)
values ('e0000000-0000-4000-8000-0000000000aa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'custom', 'Ana''s press');
insert into public.exercise_muscles (owner_id, exercise_id, muscle_group_id, role)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'e0000000-0000-4000-8000-0000000000aa', 1, 'primary');
insert into public.variations (id, exercise_id, owner_id, source, name)
values ('f0000000-0000-4000-8000-0000000000aa', 'e0000000-0000-4000-8000-0000000000aa',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'custom', 'Hammer press');

-- Owner can read everything they wrote. Counts are scoped to Ana's rows so the
-- test passes on a database that also holds imported or app-written data.
select is((select count(*)::int from public.body_metrics where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1, 'owner reads own body metric');
select is((select count(*)::int from public.plans where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1, 'owner reads own plan');
select is((select count(*)::int from public.plan_entries where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1, 'owner reads own plan entry');
select is((select count(*)::int from public.sessions where id = '30000000-0000-4000-8000-000000000001'), 1, 'owner reads own session');
select is((select count(*)::int from public.sets where id = '32000000-0000-4000-8000-000000000001'), 1, 'owner reads own set');
select is((select count(*)::int from public.exercises where id in ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000aa')), 2, 'owner reads library + own exercise');
select is((select count(*)::int from public.profiles), 1, 'owner reads only own profile');
select is((select username::text from public.profiles), 'ana', 'it is her profile');

-- Ben is denied ------------------------------------------------------------
select pg_temp.act_as('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

select is((select count(*)::int from public.body_metrics where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'other user cannot read body metrics');
select is((select count(*)::int from public.plans where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'other user cannot read private plan');
select is((select count(*)::int from public.plan_entries where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'other user cannot read plan entries');
select is((select count(*)::int from public.sessions where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'other user cannot read private session');
select is((select count(*)::int from public.session_entries where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'other user cannot read entries');
select is((select count(*)::int from public.sets where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'other user cannot read sets');
select is((select count(*)::int from public.exercises where id in ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000aa')), 1, 'other user sees library, not custom exercise');
select is((select count(*)::int from public.variations where id in ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000aa')), 1, 'other user sees library, not custom variation');
select is((select count(*)::int from public.profiles where username = 'ana'), 0,
          'other user cannot read profile');

update public.body_metrics set weight_value = 1 where id = '10000000-0000-4000-8000-000000000001';
update public.sets set reps = 1 where id = '32000000-0000-4000-8000-000000000001';
update public.plans set name = 'Hacked' where id = '20000000-0000-4000-8000-000000000001';
select pg_temp.act_as('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
select is((select weight_value from public.body_metrics where id = '10000000-0000-4000-8000-000000000001'), 160.00::numeric, 'other user cannot update body metric');
select is((select reps from public.sets where id = '32000000-0000-4000-8000-000000000001'), 8::smallint, 'other user cannot update set');
select is((select name from public.plans where id = '20000000-0000-4000-8000-000000000001'), 'Push Day', 'other user cannot update plan');
select pg_temp.act_as('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

select throws_ok(
  $$ insert into public.body_metrics (id, owner_id, measured_on, height_cm)
     values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, 180) $$,
  '42501', null, 'cannot write a row owned by someone else');
select throws_ok(
  $$ insert into public.sets (id, owner_id, session_id, session_entry_id, variation_id, position, reps, completed_at)
     values (gen_random_uuid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
             '30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001',
             'f0000000-0000-4000-8000-000000000001', 1, 5, now()) $$,
  '42501', null, 'cannot attach own set to someone else''s session');
select throws_ok(
  $$ insert into public.variations (id, exercise_id, owner_id, source, name)
     values (gen_random_uuid(), 'e0000000-0000-4000-8000-0000000000aa',
             'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'custom', 'Sneaky') $$,
  '42501', null, 'cannot add a variation to someone else''s custom exercise');
select throws_ok(
  $$ insert into public.exercises (id, source, wger_key, name)
     values (gen_random_uuid(), 'wger', 'ex:pgtap-999', 'Fake library row') $$,
  '42501', null, 'cannot write library rows');
select throws_ok(
  $$ delete from public.sessions $$,
  '42501', null, 'hard deletes are not allowed (soft delete only)');
select throws_ok(
  $$ update public.profiles set username = 'hacker' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  '42501', null, 'username can only change through update_profile');
select throws_ok(
  $$ select public.update_profile(p_username => 'ana') $$,
  'P0001', 'Username is taken', 'update_profile rejects a taken username');
select throws_ok(
  $$ select public.update_profile(p_username => 'No Spaces!') $$,
  'P0001', 'Username must be 3-20 characters: a-z, 0-9 or _', 'update_profile rejects a bad username');
select is((public.update_profile(p_username => 'Ben_2', p_week_start => 0::smallint)).username::text,
          'ben_2', 'update_profile saves a valid username in lower case');

-- Anonymous users see nothing ---------------------------------------------
select pg_temp.act_as_anon();
select is((select count(*)::int from public.exercises), 0, 'anon cannot read the library');
select is((select count(*)::int from public.profiles), 0, 'anon cannot read profiles');

select * from finish();
rollback;
