-- Streaks, gyms, nutrition, recovery and personal records (data-model.md 6.3,
-- rules.md sections 3 and 6). The streak cases mirror computeStreak() in
-- packages/shared. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
-- Monday n weeks before this week (profiles use week_start 1 and UTC here).
create function pg_temp.mon(weeks_ago integer) returns date language sql as $$
  select date_trunc('week', now() at time zone 'UTC')::date - weeks_ago * 7;
$$;
create function pg_temp.add_session(day date, st public.session_status default 'finished')
returns uuid language sql as $$
  insert into public.sessions (id, owner_id, status, started_at, ended_at, local_date, timezone)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6', st, day::timestamptz,
          case when st = 'finished' then day::timestamptz + interval '1 hour' end, day, 'UTC')
  returning id;
$$;
create function pg_temp.streak() returns text language sql as $$
  select current_streak_weeks || '/' || best_streak_weeks from public.profiles
  where id = 'd6000000-0000-4000-8000-0000000000a6';
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('d6000000-0000-4000-8000-0000000000a6', 'pia@pgtap.test', '{"display_name":"Pia","timezone":"UTC"}'),
  ('d7000000-0000-4000-8000-0000000000a7', 'quin@pgtap.test', '{"display_name":"Quin","timezone":"UTC"}');
update public.profiles set week_start = 1, streak_visibility = 'friends'
  where id = 'd6000000-0000-4000-8000-0000000000a6';

insert into public.exercises (id, source, wger_key, name)
  values ('e2000000-0000-4000-8000-000000000001', 'wger', 'ex:pgtap-p1', 'Row');
insert into public.variations (id, exercise_id, source, wger_exercise_id, name)
  values ('f2000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'wger',
          999999201, 'Cable row');
insert into public.equipment (id, name, wger_id)
  values ('e3000000-0000-4000-8000-000000000001', 'Cable machine', 999999301);

-- Streaks ------------------------------------------------------------------------
select pg_temp.act_as('d6000000-0000-4000-8000-0000000000a6');
select pg_temp.add_session(pg_temp.mon(7));
select pg_temp.add_session(pg_temp.mon(7) + 1);
select is(pg_temp.streak(), '0/0', 'weeks before any goal do not count');

insert into public.weekly_goals (id, owner_id, goal, effective_from)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6', 2, pg_temp.mon(5));
select pg_temp.add_session(pg_temp.mon(w) + d) from generate_series(1, 4) w, generate_series(0, 1) d;
select is(pg_temp.streak(), '4/4', 'four weeks meeting the goal is a 4-week streak');
select is((select array_agg(weeks) from public.streak_milestones
           where owner_id = 'd6000000-0000-4000-8000-0000000000a6'), array[4],
          'a public 4-week streak is a milestone');

select pg_temp.add_session(pg_temp.mon(0), 'active');
select is(pg_temp.streak(), '4/4', 'an unfinished session does not count, the open week does not break');

update public.sessions set deleted_at = now()
  where id = (select id from public.sessions where owner_id = 'd6000000-0000-4000-8000-0000000000a6'
              and local_date = pg_temp.mon(4) limit 1);
select is(pg_temp.streak(), '3/3', 'deleting a session recomputes the streak');

select pg_temp.add_session(pg_temp.mon(0));
select pg_temp.add_session(pg_temp.mon(0));
select is(pg_temp.streak(), '4/4', 'the current week counts once met');
select is((select count(*)::int from public.streak_milestones
           where owner_id = 'd6000000-0000-4000-8000-0000000000a6'), 1,
          'the same milestone on the same day is stored once');

insert into public.weekly_goals (id, owner_id, goal, effective_from)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6', 3, pg_temp.mon(0));
select is(pg_temp.streak(), '3/3', 'a higher goal this week is not met yet, but does not break the run');

update public.profiles set timezone = 'Not/AZone' where id = 'd6000000-0000-4000-8000-0000000000a6';
select is((select timezone from public.profiles where id = 'd6000000-0000-4000-8000-0000000000a6'),
          'Not/AZone', 'a bad time zone never blocks a profile write');

-- Owner data for the RLS checks ----------------------------------------------------
insert into public.gyms (id, owner_id, name, equipment_configured)
  values ('a2000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-0000000000a6', 'Home', true);
select lives_ok($$ insert into public.gym_equipment (id, gym_id, equipment_id, owner_id)
  values (gen_random_uuid(), 'a2000000-0000-4000-8000-000000000001',
          'e3000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-0000000000a6') $$,
  'owner adds library equipment to a gym');
insert into public.nutrition_logs (id, owner_id, log_date, calories, protein_g)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6', current_date, 2200, 150);
select throws_ok($$ insert into public.nutrition_logs (id, owner_id, log_date, calories)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6', current_date, 100) $$,
  '23505', null, 'one nutrition log per day');
insert into public.recovery_inputs (id, owner_id, recorded_at, readiness)
  values ('a3000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-0000000000a6', now(), 4);
insert into public.muscle_soreness (id, owner_id, recovery_input_id, muscle_group_id, soreness)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6',
          'a3000000-0000-4000-8000-000000000001', 1, 2);
select throws_ok($$ insert into public.muscle_soreness (id, owner_id, recovery_input_id, muscle_group_id)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6',
          'a3000000-0000-4000-8000-000000000001', 2) $$,
  '23514', null, 'a soreness row needs a level or an override');

insert into public.sessions (id, owner_id, status, started_at, ended_at, local_date, timezone, gym_id)
  values ('51000000-0000-4000-8000-0000000000f1', 'd6000000-0000-4000-8000-0000000000a6', 'finished',
          now() - interval '1 hour', now(), current_date, 'UTC', 'a2000000-0000-4000-8000-000000000001');
insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin, status)
  values ('52000000-0000-4000-8000-0000000000f1', 'd6000000-0000-4000-8000-0000000000a6',
          '51000000-0000-4000-8000-0000000000f1', 0, 'e2000000-0000-4000-8000-000000000001',
          'f2000000-0000-4000-8000-000000000001', 'added', 'done');
insert into public.sets (id, owner_id, session_id, session_entry_id, variation_id, position,
                         weight_value, weight_unit, reps, completed_at)
  values ('53000000-0000-4000-8000-0000000000f1', 'd6000000-0000-4000-8000-0000000000a6',
          '51000000-0000-4000-8000-0000000000f1', '52000000-0000-4000-8000-0000000000f1',
          'f2000000-0000-4000-8000-000000000001', 0, 50, 'kg', 10, now());
select lives_ok($$ insert into public.personal_records (id, owner_id, variation_id, set_id, session_id,
                    record_type, unit_group, weight_kg, achieved_on, improved)
  values ('54000000-0000-4000-8000-0000000000f1', 'd6000000-0000-4000-8000-0000000000a6',
          'f2000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000f1',
          '51000000-0000-4000-8000-0000000000f1', 'heaviest', 'mass', 50, current_date, false) $$,
  'owner writes a personal record');
select throws_ok($$ insert into public.personal_records (id, owner_id, variation_id, set_id, session_id,
                    record_type, unit_group, volume_kg, achieved_on)
  values (gen_random_uuid(), 'd6000000-0000-4000-8000-0000000000a6',
          'f2000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000f1',
          '51000000-0000-4000-8000-0000000000f1', 'session_volume', 'mass', 500, current_date) $$,
  '23514', null, 'a session volume record has no set');
select throws_ok($$ insert into public.streak_milestones (owner_id, weeks, reached_on)
  values ('d6000000-0000-4000-8000-0000000000a6', 52, current_date) $$,
  '42501', null, 'milestones are written only by the server');
select throws_ok($$ delete from public.gyms $$, '42501', null, 'gyms are soft deleted only');

-- Another user sees and changes nothing --------------------------------------------
select pg_temp.act_as('d7000000-0000-4000-8000-0000000000a7');
select is((select count(*)::int from public.gyms where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'gyms are private');
select is((select count(*)::int from public.gym_equipment where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'gym equipment is private');
select is((select count(*)::int from public.nutrition_logs where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'nutrition is private');
select is((select count(*)::int from public.recovery_inputs where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'readiness is private');
select is((select count(*)::int from public.muscle_soreness where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'soreness is private');
select is((select count(*)::int from public.weekly_goals where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'goals are private');
select is((select count(*)::int from public.personal_records where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'records of a private session are private');
select is((select count(*)::int from public.streak_milestones where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          0, 'milestones are for friends only');

insert into public.gyms (id, owner_id, name)
  values ('a2000000-0000-4000-8000-000000000002', 'd7000000-0000-4000-8000-0000000000a7', 'Quin gym');
select throws_ok($$ insert into public.gym_equipment (id, gym_id, equipment_id, owner_id)
  values (gen_random_uuid(), 'a2000000-0000-4000-8000-000000000001',
          'e3000000-0000-4000-8000-000000000001', 'd7000000-0000-4000-8000-0000000000a7') $$,
  '42501', null, 'cannot add equipment to someone else''s gym');
select throws_ok($$ insert into public.sessions (id, owner_id, started_at, local_date, timezone, gym_id)
  values (gen_random_uuid(), 'd7000000-0000-4000-8000-0000000000a7', now(), current_date, 'UTC',
          'a2000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'cannot start a session at someone else''s gym');
select throws_ok($$ insert into public.muscle_soreness (id, owner_id, recovery_input_id, muscle_group_id, soreness)
  values (gen_random_uuid(), 'd7000000-0000-4000-8000-0000000000a7',
          'a3000000-0000-4000-8000-000000000001', 1, 1) $$,
  '42501', null, 'cannot attach soreness to someone else''s check-in');
insert into public.sessions (id, owner_id, started_at, local_date, timezone)
  values ('51000000-0000-4000-8000-0000000000f2', 'd7000000-0000-4000-8000-0000000000a7', now(), current_date, 'UTC');
select throws_ok($$ insert into public.personal_records (id, owner_id, variation_id, set_id, session_id,
                    record_type, unit_group, weight_kg, achieved_on)
  values (gen_random_uuid(), 'd7000000-0000-4000-8000-0000000000a7',
          'f2000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000f1',
          '51000000-0000-4000-8000-0000000000f2', 'heaviest', 'mass', 500, current_date) $$,
  '42501', null, 'cannot claim a record on someone else''s set');
update public.weekly_goals set goal = 14 where owner_id = 'd6000000-0000-4000-8000-0000000000a6';

select pg_temp.act_as('d6000000-0000-4000-8000-0000000000a6');
select is((select max(goal)::int from public.weekly_goals where owner_id = 'd6000000-0000-4000-8000-0000000000a6'),
          3, 'another user cannot change a goal');

select * from finish();
rollback;
