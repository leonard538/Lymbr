-- Social RLS matrix and RPCs (testing.md 6.1, 6.2). Personas: Whi owns the
-- data; Ana is a friend; Mico has a pending request; Ben is blocked; Sam is a
-- stranger. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- People ----------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('d1000000-0000-4000-8000-0000000000a1', 'whi@pgtap.test', '{"display_name":"Whi"}'),
  ('d2000000-0000-4000-8000-0000000000a2', 'ana@pgtap.test', '{"display_name":"Ana"}'),
  ('d3000000-0000-4000-8000-0000000000a3', 'mico@pgtap.test', '{"display_name":"Mico"}'),
  ('d4000000-0000-4000-8000-0000000000a4', 'ben@pgtap.test', '{"display_name":"Ben"}'),
  ('d5000000-0000-4000-8000-0000000000a5', 'sam@pgtap.test', '{"display_name":"Sam"}');
update public.profiles set username = 't_whi', streak_visibility = 'friends'
  where id = 'd1000000-0000-4000-8000-0000000000a1';
update public.profiles set username = 't_ana' where id = 'd2000000-0000-4000-8000-0000000000a2';
update public.profiles set username = 't_mico' where id = 'd3000000-0000-4000-8000-0000000000a3';
update public.profiles set username = 't_ben' where id = 'd4000000-0000-4000-8000-0000000000a4';
update public.profiles set username = 't_sam' where id = 'd5000000-0000-4000-8000-0000000000a5';

insert into public.friendships (requester_id, addressee_id, status, responded_at) values
  ('d1000000-0000-4000-8000-0000000000a1', 'd2000000-0000-4000-8000-0000000000a2', 'accepted', now());
insert into public.friendships (requester_id, addressee_id, status) values
  ('d3000000-0000-4000-8000-0000000000a3', 'd1000000-0000-4000-8000-0000000000a1', 'pending');
insert into public.friendships (requester_id, addressee_id, status, blocked_by) values
  ('d1000000-0000-4000-8000-0000000000a1', 'd4000000-0000-4000-8000-0000000000a4', 'blocked',
   'd1000000-0000-4000-8000-0000000000a1');

-- Whi's data -----------------------------------------------------------------
insert into public.exercises (id, source, wger_key, name)
  values ('e1000000-0000-4000-8000-000000000001', 'wger', 'ex:pgtap-s1', 'Library press');
insert into public.variations (id, exercise_id, source, wger_exercise_id, name)
  values ('f1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'wger',
          999999101, 'Library variation');

select pg_temp.act_as('d1000000-0000-4000-8000-0000000000a1');
insert into public.exercises (id, owner_id, source, name)
  values ('e1000000-0000-4000-8000-0000000000c1', 'd1000000-0000-4000-8000-0000000000a1', 'custom', 'Whi press');
insert into public.exercise_muscles (owner_id, exercise_id, muscle_group_id, role)
  values ('d1000000-0000-4000-8000-0000000000a1', 'e1000000-0000-4000-8000-0000000000c1', 1, 'primary');
insert into public.variations (id, exercise_id, owner_id, source, name) values
  ('f1000000-0000-4000-8000-0000000000c1', 'e1000000-0000-4000-8000-0000000000c1',
   'd1000000-0000-4000-8000-0000000000a1', 'custom', 'Shared custom'),
  ('f1000000-0000-4000-8000-0000000000c2', 'e1000000-0000-4000-8000-0000000000c1',
   'd1000000-0000-4000-8000-0000000000a1', 'custom', 'Unshared custom');
insert into public.gyms (id, owner_id, name, equipment_configured)
  values ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-0000000000a1', 'Gym A', false);

-- Sessions: private (P), shared + finished + hidden gym (F), shared but still active (X).
insert into public.sessions (id, owner_id, status, started_at, ended_at, local_date, timezone,
                             visibility, hide_gym, gym_id, plan_name_snapshot) values
  ('51000000-0000-4000-8000-00000000000a', 'd1000000-0000-4000-8000-0000000000a1', 'finished',
   now() - interval '3 days', now() - interval '3 days' + interval '1 hour', current_date - 3, 'UTC',
   'private', false, null, 'Private day'),
  ('51000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1', 'finished',
   now() - interval '2 days', now() - interval '2 days' + interval '1 hour', current_date - 2, 'UTC',
   'friends', true, 'a1000000-0000-4000-8000-000000000001', 'Push Day'),
  ('51000000-0000-4000-8000-00000000000c', 'd1000000-0000-4000-8000-0000000000a1', 'active',
   now(), null, current_date, 'UTC', 'friends', false, null, 'In progress');
insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id, origin, status) values
  ('52000000-0000-4000-8000-00000000000a', 'd1000000-0000-4000-8000-0000000000a1',
   '51000000-0000-4000-8000-00000000000a', 0, 'e1000000-0000-4000-8000-000000000001',
   'f1000000-0000-4000-8000-000000000001', 'added', 'done'),
  ('52000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1',
   '51000000-0000-4000-8000-00000000000b', 0, 'e1000000-0000-4000-8000-0000000000c1',
   'f1000000-0000-4000-8000-0000000000c1', 'added', 'done');
insert into public.sets (id, owner_id, session_id, session_entry_id, variation_id, position,
                         weight_value, weight_unit, reps, completed_at) values
  ('53000000-0000-4000-8000-00000000000a', 'd1000000-0000-4000-8000-0000000000a1',
   '51000000-0000-4000-8000-00000000000a', '52000000-0000-4000-8000-00000000000a',
   'f1000000-0000-4000-8000-000000000001', 0, 60, 'kg', 8, now()),
  ('53000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1',
   '51000000-0000-4000-8000-00000000000b', '52000000-0000-4000-8000-00000000000b',
   'f1000000-0000-4000-8000-0000000000c1', 0, 70, 'kg', 5, now());
insert into public.personal_records (id, owner_id, variation_id, set_id, session_id, record_type,
                                     unit_group, weight_kg, achieved_on, improved) values
  ('54000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1',
   'f1000000-0000-4000-8000-0000000000c1', '53000000-0000-4000-8000-00000000000b',
   '51000000-0000-4000-8000-00000000000b', 'heaviest', 'mass', 70, current_date - 2, true);
insert into public.photos (id, owner_id, session_id, storage_path, visibility, is_cover) values
  ('55000000-0000-4000-8000-00000000000a', 'd1000000-0000-4000-8000-0000000000a1',
   '51000000-0000-4000-8000-00000000000b',
   'd1000000-0000-4000-8000-0000000000a1/51000000-0000-4000-8000-00000000000b/55000000-0000-4000-8000-00000000000a.jpg',
   'private', false),
  ('55000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1',
   '51000000-0000-4000-8000-00000000000b',
   'd1000000-0000-4000-8000-0000000000a1/51000000-0000-4000-8000-00000000000b/55000000-0000-4000-8000-00000000000b.jpg',
   'friends', true);
insert into public.body_metrics (id, owner_id, measured_on, weight_value, weight_unit)
  values (gen_random_uuid(), 'd1000000-0000-4000-8000-0000000000a1', current_date, 80, 'kg');
insert into public.nutrition_logs (id, owner_id, log_date, calories)
  values (gen_random_uuid(), 'd1000000-0000-4000-8000-0000000000a1', current_date, 2400);

-- Plans: private, visible to all friends, shared only with Ana.
insert into public.plans (id, owner_id, name, visibility) values
  ('56000000-0000-4000-8000-00000000000a', 'd1000000-0000-4000-8000-0000000000a1', 'Private plan', 'private'),
  ('56000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1', 'Friends plan', 'friends'),
  ('56000000-0000-4000-8000-00000000000c', 'd1000000-0000-4000-8000-0000000000a1', 'Ana plan', 'private');
insert into public.plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id, target_sets) values
  ('57000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-0000000000a1',
   '56000000-0000-4000-8000-00000000000b', 0, 'e1000000-0000-4000-8000-0000000000c1',
   'f1000000-0000-4000-8000-0000000000c1', 3);
select lives_ok($$ select public.share_plan('56000000-0000-4000-8000-00000000000c',
                    array['d2000000-0000-4000-8000-0000000000a2']::uuid[]) $$,
                'owner shares a plan with a friend');
select throws_ok($$ select public.share_plan('56000000-0000-4000-8000-00000000000c',
                    array['d5000000-0000-4000-8000-0000000000a5']::uuid[]) $$,
                 'P0001', 'You can share only with friends', 'sharing with a stranger is refused');

-- Owner sees everything ----------------------------------------------------------
select is((select count(*)::int from public.sessions
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'), 3, 'Whi reads all own sessions');
select is((public.get_session_detail('51000000-0000-4000-8000-00000000000b') -> 'card' ->> 'gym_name'),
          'Gym A', 'Whi sees his own hidden gym');

-- Ana (friend) ----------------------------------------------------------------------
select pg_temp.act_as('d2000000-0000-4000-8000-0000000000a2');
select is((select array_agg(id::text order by id) from public.sessions
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          array['51000000-0000-4000-8000-00000000000b'], 'friend sees only the shared, finished session');
select is((select count(*)::int from public.sets where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          1, 'friend sees only the shared session''s sets');
select is((select count(*)::int from public.personal_records
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'), 1, 'friend sees shared PRs');
select is((select array_agg(visibility::text) from public.photos
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          array['friends'], 'friend sees the shared photo, not the private one');
select is((select array_agg(name order by name) from public.plans
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          array['Ana plan', 'Friends plan'], 'friend sees friends plans and plans shared with them');
select is((select array_agg(name) from public.variations
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          array['Shared custom'], 'friend sees a custom variation only when it is used in shared content');
select is((select count(*)::int from public.exercises
           where id = 'e1000000-0000-4000-8000-0000000000c1'), 1, 'friend sees its exercise too');
select is((select count(*)::int from public.body_metrics
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'), 0, 'body metrics stay private');
select is((select count(*)::int from public.nutrition_logs
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'), 0, 'nutrition stays private');
select is((select count(*)::int from public.gyms
           where owner_id = 'd1000000-0000-4000-8000-0000000000a1'), 0, 'gyms stay private');
select is((public.get_session_detail('51000000-0000-4000-8000-00000000000b') -> 'card' ->> 'gym_name'),
          null, 'a hidden gym is not shown to friends');
select is(jsonb_array_length(public.get_session_detail('51000000-0000-4000-8000-00000000000b') -> 'photos'),
          1, 'session detail lists only shared photos');
select throws_ok($$ select public.get_session_detail('51000000-0000-4000-8000-00000000000a') $$,
                 'P0001', 'Not found', 'a private session is NOT_FOUND for a friend');
select is((select (public.get_friend_profile('d1000000-0000-4000-8000-0000000000a1') ->> 'streak_weeks') is not null),
          true, 'friend sees a public streak');

update public.sessions set notes = 'hacked' where id = '51000000-0000-4000-8000-00000000000b';
update public.sets set reps = 99 where id = '53000000-0000-4000-8000-00000000000b';

-- Likes, comments and notifications
select lives_ok($$ insert into public.likes (session_id, user_id) values
  ('51000000-0000-4000-8000-00000000000b', 'd2000000-0000-4000-8000-0000000000a2') $$, 'friend likes a shared session');
select throws_ok($$ insert into public.likes (session_id, user_id) values
  ('51000000-0000-4000-8000-00000000000b', 'd2000000-0000-4000-8000-0000000000a2') $$,
  '23505', null, 'a second like is a duplicate');
select lives_ok($$ insert into public.comments (id, session_id, user_id, body) values
  ('58000000-0000-4000-8000-00000000000a', '51000000-0000-4000-8000-00000000000b',
   'd2000000-0000-4000-8000-0000000000a2', 'Strong!') $$, 'friend comments');
select lives_ok($$ update public.comments set body = 'Very strong!', edited_at = now()
  where id = '58000000-0000-4000-8000-00000000000a' $$, 'author edits a comment');
select throws_ok($$ insert into public.likes (session_id, user_id) values
  ('51000000-0000-4000-8000-00000000000a', 'd2000000-0000-4000-8000-0000000000a2') $$,
  '42501', null, 'cannot like a private session');
select is(jsonb_array_length(public.get_feed()), 1, 'feed has the one shared session');
select is((public.get_feed() -> 0 ->> 'liked_by_me')::boolean, true, 'feed knows it was liked');

-- Copy Whi's plan with a custom variation.
select is((public.copy_plan('56000000-0000-4000-8000-00000000000b') ->> 'plan_id') is not null, true,
          'friend copies a plan');
select is((select count(*)::int from public.plans
           where owner_id = 'd2000000-0000-4000-8000-0000000000a2' and visibility = 'private'
             and copied_from_user_id = 'd1000000-0000-4000-8000-0000000000a1'
             and schedule_days is null), 1, 'the copy is private, unscheduled and credited');
select is((select v.owner_id from public.plan_entries pe
           join public.plans p on p.id = pe.plan_id
           join public.variations v on v.id = pe.preferred_variation_id
           where p.owner_id = 'd2000000-0000-4000-8000-0000000000a2'),
          'd2000000-0000-4000-8000-0000000000a2'::uuid, 'custom variations are copied as the friend''s own');

-- Back to Whi: writes by Ana did nothing; Whi can moderate comments.
select pg_temp.act_as('d1000000-0000-4000-8000-0000000000a1');
select is((select notes from public.sessions where id = '51000000-0000-4000-8000-00000000000b'), null,
          'friend cannot update the session');
select is((select reps from public.sets where id = '53000000-0000-4000-8000-00000000000b'), 5::smallint,
          'friend cannot update a set');
select is((select array_agg(type::text order by type::text) from public.notifications
           where recipient_id = 'd1000000-0000-4000-8000-0000000000a1'),
          array['comment', 'friend_request', 'like'], 'owner is notified of likes and comments');
select throws_ok($$ update public.comments set body = 'rewritten'
  where id = '58000000-0000-4000-8000-00000000000a' $$, '42501', null,
  'owner cannot rewrite a friend''s comment');
select lives_ok($$ update public.comments set deleted_at = now()
  where id = '58000000-0000-4000-8000-00000000000a' $$, 'owner deletes a comment on their session');

-- Buddies
select lives_ok($$ select public.tag_buddies('51000000-0000-4000-8000-00000000000b',
                    array['d2000000-0000-4000-8000-0000000000a2']::uuid[]) $$, 'owner tags a friend');
select throws_ok($$ select public.tag_buddies('51000000-0000-4000-8000-00000000000b',
                    array['d5000000-0000-4000-8000-0000000000a5']::uuid[]) $$,
                 'P0001', 'You can tag only friends', 'cannot tag a stranger');
select pg_temp.act_as('d2000000-0000-4000-8000-0000000000a2');
select is(jsonb_array_length(public.get_buddy_invites()), 1, 'friend sees the invite');
select is((select (public.respond_buddy_tag(b.id, true) ->> 'session_id') is not null
           from public.buddy_tags b where b.tagged_user_id = 'd2000000-0000-4000-8000-0000000000a2'),
          true, 'friend accepts and gets a session');
select is((select count(*)::int from public.session_entries e join public.sessions s on s.id = e.session_id
           where s.owner_id = 'd2000000-0000-4000-8000-0000000000a2'), 1, 'with the same exercises');
select is((select count(*)::int from public.sets where owner_id = 'd2000000-0000-4000-8000-0000000000a2'),
          0, 'and no sets');
select throws_ok($$ select public.respond_buddy_tag(b.id, true) from public.buddy_tags b
                    where b.tagged_user_id = 'd2000000-0000-4000-8000-0000000000a2' $$,
                 'P0001', 'Already answered', 'a second answer is ALREADY_RESPONDED');

-- Mico (pending), Ben (blocked), Sam (stranger) see nothing --------------------------------
select pg_temp.act_as('d3000000-0000-4000-8000-0000000000a3');
select is((select count(*)::int from public.sessions where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'pending friend sees no sessions');
select is((select count(*)::int from public.plans where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'pending friend sees no plans');
select throws_ok($$ insert into public.comments (session_id, user_id, body) values
  ('51000000-0000-4000-8000-00000000000b', 'd3000000-0000-4000-8000-0000000000a3', 'hi') $$,
  '42501', null, 'pending friend cannot comment');
select throws_ok($$ select public.send_friend_request('t_whi') $$, 'P0001', 'Request already sent',
                 'a second request is REQUEST_EXISTS');
select throws_ok($$ select public.respond_friend_request(f.id, true) from public.friendships f
                    where f.requester_id = 'd3000000-0000-4000-8000-0000000000a3' $$,
                 'P0001', 'Not allowed', 'the requester cannot accept their own request');

select pg_temp.act_as('d4000000-0000-4000-8000-0000000000a4');
select is((select count(*)::int from public.sessions where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'blocked user sees no sessions');
select throws_ok($$ select public.send_friend_request('t_whi') $$, 'P0001', 'Not possible',
                 'blocked user cannot send a request');
select is((select count(*)::int from public.search_users('t_wh')), 0, 'blocked users do not find each other');

select pg_temp.act_as('d5000000-0000-4000-8000-0000000000a5');
select is((select count(*)::int from public.sessions where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'stranger sees no sessions');
select is((select count(*)::int from public.variations where id = 'f1000000-0000-4000-8000-000000000001'),
          1, 'everyone sees the library');
select is((select count(*)::int from public.variations where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'stranger sees no custom variations');
select is(jsonb_array_length(public.get_feed()), 0, 'stranger''s feed is empty');
select throws_ok($$ select public.send_friend_request('t_sam') $$, 'P0001', 'You cannot add yourself',
                 'cannot friend yourself');
select throws_ok($$ select public.send_friend_request('nobody_here') $$, 'P0001', 'No user with that username',
                 'unknown username is USER_NOT_FOUND');
select is((public.send_friend_request('t_whi') ->> 'status'), 'pending', 'stranger sends a request');

-- Whi: a request from someone Whi already asked is accepted; RPC errors.
select pg_temp.act_as('d1000000-0000-4000-8000-0000000000a1');
select is((select count(*)::int from public.search_users('t_s')), 1, 'search finds by username prefix');
select is((public.respond_friend_request(f.id, true) ->> 'status'), 'accepted', 'addressee accepts')
  from public.friendships f where f.requester_id = 'd3000000-0000-4000-8000-0000000000a3';
select throws_ok($$ select public.send_friend_request('t_ana') $$, 'P0001', 'Already friends',
                 'ALREADY_FRIENDS');
select throws_ok($$ select public.block_user('d1000000-0000-4000-8000-0000000000a1') $$, 'P0001',
                 'You cannot block yourself', 'CANNOT_BLOCK_SELF');
select is(jsonb_array_length(public.list_friends()), 4, 'friends, requests and blocked people are listed');

-- Transitions: unfriend and private-again remove access at once.
update public.sessions set visibility = 'private' where id = '51000000-0000-4000-8000-00000000000b';
select pg_temp.act_as('d2000000-0000-4000-8000-0000000000a2');
select is(jsonb_array_length(public.get_feed()), 0, 'a session made private leaves the feed');
select pg_temp.act_as('d1000000-0000-4000-8000-0000000000a1');
update public.sessions set visibility = 'friends' where id = '51000000-0000-4000-8000-00000000000b';
select lives_ok($$ select public.remove_friend('d2000000-0000-4000-8000-0000000000a2') $$, 'unfriend');
select pg_temp.act_as('d2000000-0000-4000-8000-0000000000a2');
select is((select count(*)::int from public.sessions where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'after unfriending, shared sessions are gone');
select is((select count(*)::int from public.plans where owner_id = 'd1000000-0000-4000-8000-0000000000a1'),
          0, 'and so are shared plans');

-- Anonymous users see nothing social.
select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select public.get_feed() $$, '42501', null, 'anon cannot read the feed');
select is((select count(*)::int from public.app_config), 1, 'anon can read app_config');

select * from finish();
rollback;
