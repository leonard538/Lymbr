-- Friends, sharing, feed, likes, comments, buddies and notifications
-- (data-model.md 4.1, 4.7, 6.1, 6.4, 7; api.md 4.1–4.8; US11, US12, US14).
--
-- Everything is private by default (rules.md section 1.3). Friends see a
-- session only when it is shared, finished, not deleted, and neither user has
-- blocked the other. Social tables are online only: they are not synced.
--
-- Additions to api.md: list_friends, get_comments, get_notifications,
-- get_buddy_invites and get_friend_profile return everything a screen needs
-- in one call (instead of PostgREST embeds through a view).

create type public.friendship_status as enum ('pending', 'accepted', 'declined', 'blocked');
create type public.buddy_status as enum ('pending', 'accepted', 'declined');
create type public.notification_type as enum (
  'friend_request', 'friend_accepted', 'like', 'comment', 'plan_shared',
  'buddy_invite', 'buddy_accepted', 'streak_milestone', 'plan_reminder'
);

-- Tables -----------------------------------------------------------------------

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friendship_status not null default 'pending',
  blocked_by uuid references public.profiles (id) on delete cascade,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  check ((status = 'blocked') = (blocked_by is not null))
);
create unique index friendships_pair on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_requester on public.friendships (requester_id, status);
create index friendships_addressee on public.friendships (addressee_id, status);

create table public.plan_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (plan_id, recipient_id)
);

create table public.likes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index comments_session on public.comments (session_id, created_at);

create table public.buddy_tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  tagged_user_id uuid not null references public.profiles (id) on delete cascade,
  status public.buddy_status not null default 'pending',
  created_session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, tagged_user_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  session_id uuid references public.sessions (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  plan_id uuid references public.plans (id) on delete cascade,
  friendship_id uuid references public.friendships (id) on delete cascade,
  buddy_tag_id uuid references public.buddy_tags (id) on delete cascade,
  read_at timestamptz,
  pushed_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_inbox on public.notifications (recipient_id, read_at, created_at desc);

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.app_config (
  id smallint primary key default 1 check (id = 1),
  min_supported_version text not null default '1.0.0'
);
insert into public.app_config (id) values (1);

create index sessions_feed on public.sessions (visibility, owner_id, started_at desc)
  where visibility = 'friends';

create trigger friendships_set_updated_at before update on public.friendships
  for each row execute function public.set_updated_at();
create trigger comments_set_updated_at before update on public.comments
  for each row execute function public.set_updated_at();
create trigger buddy_tags_set_updated_at before update on public.buddy_tags
  for each row execute function public.set_updated_at();

-- Helpers (data-model.md 6.1) --------------------------------------------------

create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(a, b)
      and greatest(f.requester_id, f.addressee_id) = greatest(a, b)
      and f.status = 'accepted'
  );
$$;

create function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(a, b)
      and greatest(f.requester_id, f.addressee_id) = greatest(a, b)
      and f.status = 'blocked'
  );
$$;

create function public.can_view_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s
    where s.id = p_session_id
      and (
        s.owner_id = (select auth.uid())
        or (
          s.visibility = 'friends' and s.status = 'finished' and s.deleted_at is null
          and public.are_friends(s.owner_id, (select auth.uid()))
        )
      )
  );
$$;

create function public.can_view_plan(p_plan_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.plans p
    where p.id = p_plan_id
      and (
        p.owner_id = (select auth.uid())
        or (
          p.deleted_at is null
          and public.are_friends(p.owner_id, (select auth.uid()))
          and (
            p.visibility = 'friends'
            or exists (select 1 from public.plan_shares ps
                       where ps.plan_id = p.id and ps.recipient_id = (select auth.uid()))
          )
        )
      )
  );
$$;

create function public.can_view_variation(p_variation_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.variations v
    where v.id = p_variation_id
      and (v.owner_id is null or v.owner_id = (select auth.uid()))
  )
  or exists (
    select 1 from public.session_entries e
    where (e.variation_id = p_variation_id or e.swapped_from_variation_id = p_variation_id)
      and e.deleted_at is null and public.can_view_session(e.session_id)
  )
  or exists (
    select 1 from public.plan_entries pe
    where pe.preferred_variation_id = p_variation_id and pe.deleted_at is null
      and public.can_view_plan(pe.plan_id)
  )
  or exists (
    select 1 from public.plan_entry_alternatives a
    join public.plan_entries pe on pe.id = a.plan_entry_id
    where a.variation_id = p_variation_id and a.deleted_at is null
      and public.can_view_plan(pe.plan_id)
  );
$$;

-- Policies call these helpers instead of querying the other table directly:
-- a direct query would make the variations and exercises policies recurse.
create function public.can_view_exercise(p_exercise_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.variations v
                 where v.exercise_id = p_exercise_id and public.can_view_variation(v.id));
$$;

create function public.can_view_equipment(p_equipment_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.variation_equipment ve
                 where ve.equipment_id = p_equipment_id and public.can_view_variation(ve.variation_id));
$$;

-- Read policies widened for friends (data-model.md section 7) -------------------

drop policy sessions_select on public.sessions;
create policy sessions_select on public.sessions for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_session(id));

drop policy session_entries_select on public.session_entries;
create policy session_entries_select on public.session_entries for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_session(session_id));

drop policy sets_select on public.sets;
create policy sets_select on public.sets for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_session(session_id));

drop policy personal_records_select on public.personal_records;
create policy personal_records_select on public.personal_records for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_session(session_id));

drop policy photos_select on public.photos;
create policy photos_select on public.photos for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (visibility = 'friends' and deleted_at is null and public.can_view_session(session_id))
  );

drop policy plans_select on public.plans;
create policy plans_select on public.plans for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_plan(id));

drop policy plan_entries_select on public.plan_entries;
create policy plan_entries_select on public.plan_entries for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_plan(plan_id));

drop policy plan_entry_alternatives_select on public.plan_entry_alternatives;
create policy plan_entry_alternatives_select on public.plan_entry_alternatives
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.plan_entries pe
               where pe.id = plan_entry_id and public.can_view_plan(pe.plan_id))
  );

drop policy variations_select on public.variations;
create policy variations_select on public.variations for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()) or public.can_view_variation(id));

drop policy exercises_select on public.exercises;
create policy exercises_select on public.exercises for select to authenticated
  using (
    owner_id is null or owner_id = (select auth.uid()) or public.can_view_exercise(id)
  );

drop policy exercise_muscles_select on public.exercise_muscles;
create policy exercise_muscles_select on public.exercise_muscles for select to authenticated
  using (
    owner_id is null or owner_id = (select auth.uid()) or public.can_view_exercise(exercise_id)
  );

drop policy variation_equipment_select on public.variation_equipment;
create policy variation_equipment_select on public.variation_equipment for select to authenticated
  using (
    owner_id is null or owner_id = (select auth.uid()) or public.can_view_variation(variation_id)
  );

drop policy variation_muscles_select on public.variation_muscles;
create policy variation_muscles_select on public.variation_muscles for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_variation(variation_id));

drop policy equipment_select on public.equipment;
create policy equipment_select on public.equipment for select to authenticated
  using (
    owner_id is null or owner_id = (select auth.uid()) or public.can_view_equipment(id)
  );

-- Friends read a shared session's photos from storage only when that photo is shared.
create policy session_photos_select_friends on storage.objects for select to authenticated
  using (
    bucket_id = 'session-photos'
    and exists (
      select 1 from public.photos p
      where p.storage_path = storage.objects.name and p.visibility = 'friends'
        and p.deleted_at is null and public.can_view_session(p.session_id)
    )
  );

-- Social table policies ----------------------------------------------------------

alter table public.friendships enable row level security;
alter table public.plan_shares enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.buddy_tags enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.app_config enable row level security;

-- Friendships change only through the RPCs below.
create policy friendships_select on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));
revoke insert, update, delete on public.friendships from anon, authenticated;

create policy plan_shares_select on public.plan_shares for select to authenticated
  using ((select auth.uid()) in (owner_id, recipient_id));
revoke insert, update, delete on public.plan_shares from anon, authenticated;

create policy likes_select on public.likes for select to authenticated
  using (public.can_view_session(session_id));
create policy likes_insert on public.likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_session(session_id));
create policy likes_delete on public.likes for delete to authenticated
  using (user_id = (select auth.uid()));
revoke update on public.likes from anon, authenticated;

create policy comments_select on public.comments for select to authenticated
  using (public.can_view_session(session_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (
    user_id = (select auth.uid()) and public.can_view_session(session_id)
    and deleted_at is null and edited_at is null
  );
-- Authors edit their own; authors and the session owner soft-delete (see trigger).
create policy comments_update on public.comments for update to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.sessions s
               where s.id = session_id and s.owner_id = (select auth.uid()))
  )
  with check (true);
revoke delete on public.comments from anon, authenticated;
revoke update on public.comments from authenticated;
grant update (body, edited_at, deleted_at) on public.comments to authenticated;

create function public.check_comment_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.session_id <> old.session_id or new.user_id <> old.user_id then
    raise exception 'Not allowed' using errcode = '42501', hint = 'NOT_ALLOWED';
  end if;
  -- Only the author may change the text; the session owner may only delete.
  if (new.body <> old.body or new.edited_at is distinct from old.edited_at)
     and old.user_id <> (select auth.uid()) then
    raise exception 'Not allowed' using errcode = '42501', hint = 'NOT_ALLOWED';
  end if;
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'Not allowed' using errcode = '42501', hint = 'NOT_ALLOWED';
  end if;
  return new;
end;
$$;
create trigger comments_check_update before update on public.comments
  for each row execute function public.check_comment_update();

create policy buddy_tags_select on public.buddy_tags for select to authenticated
  using ((select auth.uid()) in (owner_id, tagged_user_id));
revoke insert, update, delete on public.buddy_tags from anon, authenticated;

create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
revoke insert, delete on public.notifications from anon, authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy push_tokens_select on public.push_tokens for select to authenticated
  using (owner_id = (select auth.uid()));
create policy push_tokens_insert on public.push_tokens for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy push_tokens_update on public.push_tokens for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy app_config_select on public.app_config for select to anon, authenticated using (true);
revoke insert, update, delete on public.app_config from anon, authenticated;

-- Friends see each other's streak milestones when the streak is public.
drop policy streak_milestones_select_own on public.streak_milestones;
create policy streak_milestones_select on public.streak_milestones for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      public.are_friends(owner_id, (select auth.uid()))
      and exists (select 1 from public.profiles p
                  where p.id = owner_id and p.streak_visibility = 'friends')
    )
  );

-- Rate limits (api.md section 8) ------------------------------------------------

create function public.raise_rate_limited() returns void
language plpgsql set search_path = ''
as $$
begin
  raise exception 'Too many requests. Try again later.' using errcode = 'P0001', hint = 'RATE_LIMITED';
end;
$$;

create function public.limit_likes_comments() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'likes' and (
    select count(*) from public.likes l
    where l.user_id = new.user_id and l.created_at > now() - interval '1 hour') >= 300 then
    perform public.raise_rate_limited();
  end if;
  if tg_table_name = 'comments' and (
    select count(*) from public.comments c
    where c.user_id = new.user_id and c.created_at > now() - interval '1 hour') >= 60 then
    perform public.raise_rate_limited();
  end if;
  return new;
end;
$$;
create trigger likes_rate_limit before insert on public.likes
  for each row execute function public.limit_likes_comments();
create trigger comments_rate_limit before insert on public.comments
  for each row execute function public.limit_likes_comments();

-- Notifications (api.md 6.2) ------------------------------------------------------

create function public.notify(
  p_recipient uuid, p_actor uuid, p_type public.notification_type,
  p_session uuid default null, p_comment uuid default null, p_plan uuid default null,
  p_friendship uuid default null, p_buddy_tag uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_recipient is null or p_recipient = p_actor then
    return;
  end if;
  insert into public.notifications
    (recipient_id, actor_id, type, session_id, comment_id, plan_id, friendship_id, buddy_tag_id)
  values (p_recipient, p_actor, p_type, p_session, p_comment, p_plan, p_friendship, p_buddy_tag);
end;
$$;
revoke execute on function public.notify from public, anon, authenticated;

create function public.notify_on_social() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if tg_table_name = 'likes' then
    select owner_id into v_owner from public.sessions where id = new.session_id;
    perform public.notify(v_owner, new.user_id, 'like', p_session => new.session_id);
  elsif tg_table_name = 'comments' then
    select owner_id into v_owner from public.sessions where id = new.session_id;
    perform public.notify(v_owner, new.user_id, 'comment',
                          p_session => new.session_id, p_comment => new.id);
  elsif tg_table_name = 'friendships' then
    if tg_op = 'INSERT' then
      if new.status = 'pending' then
        perform public.notify(new.addressee_id, new.requester_id, 'friend_request', p_friendship => new.id);
      end if;
    elsif new.status = 'accepted' then
      if old.status <> 'accepted' then
        perform public.notify(new.requester_id, new.addressee_id, 'friend_accepted', p_friendship => new.id);
      end if;
    end if;
  elsif tg_table_name = 'buddy_tags' then
    if tg_op = 'INSERT' then
      perform public.notify(new.tagged_user_id, new.owner_id, 'buddy_invite',
                            p_session => new.session_id, p_buddy_tag => new.id);
    elsif new.status = 'accepted' then
      if old.status <> 'accepted' then
        perform public.notify(new.owner_id, new.tagged_user_id, 'buddy_accepted',
                              p_session => new.session_id, p_buddy_tag => new.id);
      end if;
    end if;
  elsif tg_table_name = 'plan_shares' then
    perform public.notify(new.recipient_id, new.owner_id, 'plan_shared', p_plan => new.plan_id);
  end if;
  return null;
end;
$$;

create trigger likes_notify after insert on public.likes
  for each row execute function public.notify_on_social();
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_on_social();
create trigger friendships_notify after insert or update of status on public.friendships
  for each row execute function public.notify_on_social();
create trigger buddy_tags_notify after insert or update of status on public.buddy_tags
  for each row execute function public.notify_on_social();
create trigger plan_shares_notify after insert on public.plan_shares
  for each row execute function public.notify_on_social();

-- Push: each new notification is posted to the NestJS webhook when the URL and
-- secret are stored in Vault (README "Push notifications"). Without them the
-- inbox still works; only the push is skipped. Never blocks the insert.
create extension if not exists pg_net with schema extensions;

create function public.push_notification() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_webhook_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
    if v_url is null or v_secret is null then
      return null;
    end if;
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('type', 'INSERT', 'table', 'notifications', 'record', to_jsonb(new)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret)
    );
  exception when others then
    raise warning 'push webhook failed: %', sqlerrm;
  end;
  return null;
end;
$$;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.push_notification();

-- Profiles of other users ---------------------------------------------------------

create function public.profile_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name,
                            'avatar_path', p.avatar_path)
  from public.profiles p where p.id = p_id;
$$;
revoke execute on function public.profile_json from public, anon;

-- Friends RPCs (api.md 4.1, 4.2) ---------------------------------------------------

create function public.search_users(p_query text, p_limit integer default 20)
returns table (id uuid, username text, display_name text, avatar_path text, friendship_status text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_q text := lower(trim(p_query));
  -- Escape LIKE wildcards: usernames contain "_".
  v_like text := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501', hint = 'NOT_ALLOWED';
  end if;
  if char_length(v_q) < 2 then
    return;
  end if;
  return query
    select p.id, p.username::text, p.display_name, p.avatar_path,
           (select f.status::text from public.friendships f
             where least(f.requester_id, f.addressee_id) = least(p.id, v_me)
               and greatest(f.requester_id, f.addressee_id) = greatest(p.id, v_me))
    from public.profiles p
    where p.id <> v_me and p.deleted_at is null
      and (p.username::text like v_like or lower(p.display_name) like v_like)
      and not public.is_blocked(p.id, v_me)
    order by p.username
    limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

create function public.send_friend_request(p_username text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_them uuid;
  v_row public.friendships;
begin
  select id into v_them from public.profiles where username = lower(trim(p_username))::extensions.citext;
  if v_them is null then
    raise exception 'No user with that username' using errcode = 'P0001', hint = 'USER_NOT_FOUND';
  end if;
  if v_them = v_me then
    raise exception 'You cannot add yourself' using errcode = 'P0001', hint = 'CANNOT_FRIEND_SELF';
  end if;
  select * into v_row from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(v_me, v_them)
      and greatest(f.requester_id, f.addressee_id) = greatest(v_me, v_them)
    for update;
  if found then
    if v_row.status = 'blocked' then
      raise exception 'Not possible' using errcode = 'P0001', hint = 'BLOCKED';
    elsif v_row.status = 'accepted' then
      raise exception 'Already friends' using errcode = 'P0001', hint = 'ALREADY_FRIENDS';
    elsif v_row.status = 'pending' and v_row.requester_id = v_me then
      raise exception 'Request already sent' using errcode = 'P0001', hint = 'REQUEST_EXISTS';
    elsif v_row.status = 'pending' then
      -- They already asked us: accept it.
      update public.friendships set status = 'accepted', responded_at = now()
        where id = v_row.id returning * into v_row;
      return to_jsonb(v_row);
    end if;
    -- Declined before: ask again as a new request.
    if (select count(*) from public.friendships f
        where f.requester_id = v_me and f.created_at > now() - interval '1 day') >= 50 then
      perform public.raise_rate_limited();
    end if;
    delete from public.friendships where id = v_row.id;
  end if;
  if (select count(*) from public.friendships f
      where f.requester_id = v_me and f.created_at > now() - interval '1 day') >= 50 then
    perform public.raise_rate_limited();
  end if;
  insert into public.friendships (requester_id, addressee_id)
    values (v_me, v_them) returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

create function public.respond_friend_request(p_friendship_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.friendships;
begin
  select * into v_row from public.friendships where id = p_friendship_id for update;
  if not found or (select auth.uid()) not in (v_row.requester_id, v_row.addressee_id) then
    raise exception 'Request not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_row.addressee_id <> (select auth.uid()) or v_row.status <> 'pending' then
    raise exception 'Not allowed' using errcode = 'P0001', hint = 'NOT_ALLOWED';
  end if;
  update public.friendships
    set status = case when p_accept then 'accepted' else 'declined' end::public.friendship_status,
        responded_at = now()
    where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- Ends a friendship (or cancels a pending request). Shared content is gone at once.
create function public.remove_friend(p_user_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  delete from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(v_me, p_user_id)
      and greatest(f.requester_id, f.addressee_id) = greatest(v_me, p_user_id)
      and f.status <> 'blocked';
  if not found then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  delete from public.plan_shares
    where (owner_id = v_me and recipient_id = p_user_id) or (owner_id = p_user_id and recipient_id = v_me);
end;
$$;

create function public.block_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if p_user_id = v_me then
    raise exception 'You cannot block yourself' using errcode = 'P0001', hint = 'CANNOT_BLOCK_SELF';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Not found' using errcode = 'P0001', hint = 'USER_NOT_FOUND';
  end if;
  delete from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(v_me, p_user_id)
      and greatest(f.requester_id, f.addressee_id) = greatest(v_me, p_user_id);
  insert into public.friendships (requester_id, addressee_id, status, blocked_by, responded_at)
    values (v_me, p_user_id, 'blocked', v_me, now());
  delete from public.plan_shares
    where (owner_id = v_me and recipient_id = p_user_id) or (owner_id = p_user_id and recipient_id = v_me);
  delete from public.buddy_tags
    where status = 'pending'
      and ((owner_id = v_me and tagged_user_id = p_user_id) or (owner_id = p_user_id and tagged_user_id = v_me));
end;
$$;

create function public.unblock_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.friendships;
begin
  select * into v_row from public.friendships f
    where least(f.requester_id, f.addressee_id) = least((select auth.uid()), p_user_id)
      and greatest(f.requester_id, f.addressee_id) = greatest((select auth.uid()), p_user_id)
      and f.status = 'blocked';
  if not found then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_row.blocked_by <> (select auth.uid()) then
    raise exception 'Not allowed' using errcode = 'P0001', hint = 'NOT_ALLOWED';
  end if;
  delete from public.friendships where id = v_row.id;
end;
$$;

-- Friends, incoming/outgoing requests and people the caller blocked.
create function public.list_friends() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(item order by item->>'kind', item->'user'->>'username'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'friendship_id', f.id,
      'kind', case
        when f.status = 'accepted' then 'friend'
        when f.status = 'blocked' then 'blocked'
        when f.addressee_id = (select auth.uid()) then 'incoming'
        else 'outgoing' end,
      'since', coalesce(f.responded_at, f.created_at),
      'user', public.profile_json(
        case when f.requester_id = (select auth.uid()) then f.addressee_id else f.requester_id end)
    ) as item
    from public.friendships f
    where (select auth.uid()) in (f.requester_id, f.addressee_id)
      and (f.status in ('accepted', 'pending')
           or (f.status = 'blocked' and f.blocked_by = (select auth.uid())))
  ) x;
$$;

-- Feed (api.md 4.3) ---------------------------------------------------------------

create function public.session_card(p_session_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'plan_name', s.plan_name_snapshot,
    'local_date', s.local_date,
    'duration_minutes', case when s.ended_at is null then null
      else round(extract(epoch from (s.ended_at - s.started_at)) / 60)::integer end,
    'gym_name', case when s.hide_gym and s.owner_id <> (select auth.uid()) then null else g.name end,
    'exercise_count', (select count(*) from public.session_entries e
                       where e.session_id = s.id and e.deleted_at is null and e.status = 'done'),
    'set_count', (select count(*) from public.sets t where t.session_id = s.id and t.deleted_at is null),
    'pr_count', (select count(*) from public.personal_records r
                 where r.session_id = s.id and r.deleted_at is null and r.improved),
    'prs', (select coalesce(jsonb_agg(jsonb_build_object(
                'variation', v.name, 'record_type', r.record_type, 'unit_group', r.unit_group,
                'weight_kg', r.weight_kg, 'stack_level', r.stack_level, 'reps', r.reps,
                'volume_kg', r.volume_kg, 'stack_volume', r.stack_volume)
              order by r.record_type), '[]'::jsonb)
            from (select * from public.personal_records r0
                  where r0.session_id = s.id and r0.deleted_at is null and r0.improved
                  order by r0.created_at limit 3) r
            join public.variations v on v.id = r.variation_id),
    'muscle_groups', (
      select coalesce(jsonb_agg(distinct mg.slug), '[]'::jsonb)
      from public.session_entries e
      join public.muscle_groups mg on mg.id in (
        select vm.muscle_group_id from public.variation_muscles vm
          where vm.variation_id = e.variation_id and vm.deleted_at is null and vm.role = 'primary'
        union
        select em.muscle_group_id from public.exercise_muscles em
          where em.exercise_id = e.exercise_id and em.deleted_at is null and em.role = 'primary'
            and not exists (select 1 from public.variation_muscles vm2
                            where vm2.variation_id = e.variation_id and vm2.deleted_at is null)
      )
      where e.session_id = s.id and e.deleted_at is null and e.status = 'done'),
    'cover_photo_path', (select p.storage_path from public.photos p
                         where p.id = s.cover_photo_id and p.deleted_at is null
                           and (p.visibility = 'friends' or p.owner_id = (select auth.uid()))),
    'buddies', (select coalesce(jsonb_agg(public.profile_json(b.tagged_user_id)), '[]'::jsonb)
                from public.buddy_tags b
                where b.session_id = s.id and b.status = 'accepted'
                  and not public.is_blocked(b.tagged_user_id, (select auth.uid())))
  )
  from public.sessions s
  left join public.gyms g on g.id = s.gym_id
  where s.id = p_session_id;
$$;
revoke execute on function public.session_card from public, anon;

create function public.get_feed(p_before timestamptz default null, p_limit integer default 20)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with items as (
    select 'session' as type, s.id, coalesce(s.ended_at, s.started_at) as occurred_at, s.owner_id
    from public.sessions s
    where s.owner_id <> (select auth.uid())
      and s.visibility = 'friends' and s.status = 'finished' and s.deleted_at is null
      and public.are_friends(s.owner_id, (select auth.uid()))
    union all
    select 'streak_milestone', m.id, m.reached_on::timestamptz, m.owner_id
    from public.streak_milestones m
    join public.profiles p on p.id = m.owner_id
    where m.owner_id <> (select auth.uid()) and p.streak_visibility = 'friends'
      and public.are_friends(m.owner_id, (select auth.uid()))
  ),
  page as (
    select * from items
    where p_before is null or occurred_at < p_before
    order by occurred_at desc, id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  )
  select coalesce(jsonb_agg(
    case when page.type = 'session' then jsonb_build_object(
      'type', 'session', 'id', page.id, 'occurred_at', page.occurred_at,
      'author', public.profile_json(page.owner_id),
      'session', public.session_card(page.id),
      'like_count', (select count(*) from public.likes l where l.session_id = page.id),
      'liked_by_me', exists (select 1 from public.likes l
                             where l.session_id = page.id and l.user_id = (select auth.uid())),
      'comment_count', (select count(*) from public.comments c
                        where c.session_id = page.id and c.deleted_at is null))
    else jsonb_build_object(
      'type', 'streak_milestone', 'id', page.id, 'occurred_at', page.occurred_at,
      'author', public.profile_json(page.owner_id),
      'milestone', jsonb_build_object('weeks', (select weeks from public.streak_milestones where id = page.id)))
    end
    order by page.occurred_at desc, page.id desc), '[]'::jsonb)
  from page;
$$;

create function public.get_session_detail(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_s public.sessions;
begin
  select * into v_s from public.sessions where id = p_session_id;
  if not found or not public.can_view_session(p_session_id) or v_s.deleted_at is not null then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  return jsonb_build_object(
    'id', v_s.id,
    'author', public.profile_json(v_s.owner_id),
    'started_at', v_s.started_at,
    'ended_at', v_s.ended_at,
    'notes', v_s.notes,
    'plan_id', case when v_s.plan_id is not null and public.can_view_plan(v_s.plan_id)
                    then v_s.plan_id end,
    'card', public.session_card(v_s.id),
    'entries', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'position', e.position, 'status', e.status, 'origin', e.origin,
        'exercise', x.name, 'variation', v.name, 'tracking_type', v.tracking_type,
        'swapped_from', sv.name,
        'sets', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', t.id, 'set_type', t.set_type, 'weight_value', t.weight_value,
                   'weight_unit', t.weight_unit, 'weight_kg', t.weight_kg, 'reps', t.reps,
                   'reps_left', t.reps_left, 'reps_right', t.reps_right,
                   'duration_seconds', t.duration_seconds, 'distance_m', t.distance_m,
                   'rpe', t.rpe, 'rir', t.rir, 'note', t.note,
                   'is_pr', exists (select 1 from public.personal_records r
                                    where r.set_id = t.id and r.improved and r.deleted_at is null))
                 order by t.position), '[]'::jsonb)
                 from public.sets t where t.session_entry_id = e.id and t.deleted_at is null))
        order by e.position), '[]'::jsonb)
      from public.session_entries e
      join public.exercises x on x.id = e.exercise_id
      join public.variations v on v.id = e.variation_id
      left join public.variations sv on sv.id = e.swapped_from_variation_id
      where e.session_id = v_s.id and e.deleted_at is null),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', p.id, 'storage_path', p.storage_path, 'is_cover', p.is_cover)
               order by p.is_cover desc, p.created_at), '[]'::jsonb)
               from public.photos p
               where p.session_id = v_s.id and p.deleted_at is null
                 and (p.visibility = 'friends' or p.owner_id = (select auth.uid()))),
    'like_count', (select count(*) from public.likes l where l.session_id = v_s.id),
    'liked_by_me', exists (select 1 from public.likes l
                           where l.session_id = v_s.id and l.user_id = (select auth.uid())),
    'comment_count', (select count(*) from public.comments c
                      where c.session_id = v_s.id and c.deleted_at is null)
  );
end;
$$;

create function public.get_comments(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_view_session(p_session_id) then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'body', c.body, 'created_at', c.created_at, 'edited_at', c.edited_at,
      'author', public.profile_json(c.user_id),
      'can_edit', c.user_id = (select auth.uid()),
      'can_delete', c.user_id = (select auth.uid()) or s.owner_id = (select auth.uid()))
    order by c.created_at), '[]'::jsonb)
    from public.comments c
    join public.sessions s on s.id = c.session_id
    where c.session_id = p_session_id and c.deleted_at is null
      and not public.is_blocked(c.user_id, (select auth.uid()))
  );
end;
$$;

-- Friend profile (design.md 8.14): streak only when public.
create function public.get_friend_profile(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_f public.friendships;
  v_p public.profiles;
begin
  select * into v_p from public.profiles where id = p_user_id;
  if not found or public.is_blocked(p_user_id, v_me) then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  select * into v_f from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(v_me, p_user_id)
      and greatest(f.requester_id, f.addressee_id) = greatest(v_me, p_user_id);
  return jsonb_build_object(
    'user', public.profile_json(p_user_id),
    'friendship', case when v_f.id is null then null else jsonb_build_object(
      'id', v_f.id, 'status', v_f.status,
      'direction', case when v_f.requester_id = v_me then 'outgoing' else 'incoming' end,
      'since', coalesce(v_f.responded_at, v_f.created_at)) end,
    'streak_weeks', case when v_p.streak_visibility = 'friends' and public.are_friends(v_me, p_user_id)
                         then v_p.current_streak_weeks end,
    'plans', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', pl.id, 'name', pl.name,
                'entry_count', (select count(*) from public.plan_entries pe
                                where pe.plan_id = pl.id and pe.deleted_at is null))
              order by pl.name), '[]'::jsonb)
              from public.plans pl
              where pl.owner_id = p_user_id and pl.deleted_at is null and pl.archived_at is null
                and public.can_view_plan(pl.id)),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', s.id, 'occurred_at', coalesce(s.ended_at, s.started_at),
                   'card', public.session_card(s.id))
                 order by s.started_at desc), '[]'::jsonb)
                 from (select * from public.sessions s0
                       where s0.owner_id = p_user_id and public.can_view_session(s0.id)
                         and s0.deleted_at is null and s0.status = 'finished'
                       order by s0.started_at desc limit 10) s)
  );
end;
$$;

-- Plan sharing (api.md 4.5) ------------------------------------------------------

create function public.share_plan(p_plan_id uuid, p_recipient_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid;
begin
  if not exists (select 1 from public.plans where id = p_plan_id and owner_id = v_me and deleted_at is null) then
    raise exception 'Plan not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  foreach v_id in array coalesce(p_recipient_ids, '{}') loop
    if not public.are_friends(v_me, v_id) then
      raise exception 'You can share only with friends' using errcode = 'P0001', hint = 'NOT_FRIENDS';
    end if;
    insert into public.plan_shares (owner_id, plan_id, recipient_id)
      values (v_me, p_plan_id, v_id) on conflict do nothing;
  end loop;
end;
$$;

create function public.unshare_plan(p_plan_id uuid, p_recipient_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.plan_shares
    where plan_id = p_plan_id and recipient_id = p_recipient_id and owner_id = (select auth.uid());
  if not found then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
end;
$$;

create function public.get_plan_shares(p_plan_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(public.profile_json(ps.recipient_id)), '[]'::jsonb)
  from public.plan_shares ps
  where ps.plan_id = p_plan_id and ps.owner_id = (select auth.uid());
$$;

create function public.get_shared_plans(p_friend_id uuid default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pl.id, 'name', pl.name, 'owner', public.profile_json(pl.owner_id),
    'entry_count', (select count(*) from public.plan_entries pe
                    where pe.plan_id = pl.id and pe.deleted_at is null))
    order by pl.updated_at desc), '[]'::jsonb)
  from public.plans pl
  where pl.owner_id <> (select auth.uid()) and pl.deleted_at is null
    and (p_friend_id is null or pl.owner_id = p_friend_id)
    and public.can_view_plan(pl.id);
$$;

create function public.get_plan_detail(p_plan_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_p public.plans;
begin
  select * into v_p from public.plans where id = p_plan_id;
  if not found or v_p.deleted_at is not null or not public.can_view_plan(p_plan_id) then
    raise exception 'Plan not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  return jsonb_build_object(
    'id', v_p.id, 'name', v_p.name, 'notes', v_p.notes,
    'owner', public.profile_json(v_p.owner_id),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', pe.id, 'position', pe.position, 'exercise', x.name, 'variation', v.name,
                  'target_sets', pe.target_sets, 'target_reps_min', pe.target_reps_min,
                  'target_reps_max', pe.target_reps_max, 'notes', pe.notes,
                  'alternatives', (select coalesce(jsonb_agg(av.name order by a.position), '[]'::jsonb)
                                   from public.plan_entry_alternatives a
                                   join public.variations av on av.id = a.variation_id
                                   where a.plan_entry_id = pe.id and a.deleted_at is null))
                order by pe.position), '[]'::jsonb)
                from public.plan_entries pe
                join public.exercises x on x.id = pe.exercise_id
                join public.variations v on v.id = pe.preferred_variation_id
                where pe.plan_id = v_p.id and pe.deleted_at is null)
  );
end;
$$;

-- Copies a custom variation (and its custom exercise) into p_owner's account,
-- once per call: p_map remembers what was already copied.
create function public.copy_variation_for(
  p_variation_id uuid, p_owner uuid, inout p_map jsonb,
  out o_exercise_id uuid, out o_variation_id uuid
)
language plpgsql security definer set search_path = ''
as $$
declare
  v public.variations;
  e public.exercises;
  v_new_ex uuid;
  v_new_var uuid;
  v_eq record;
  v_new_eq uuid;
begin
  select * into v from public.variations where id = p_variation_id;
  if v.owner_id is null or v.owner_id = p_owner then
    o_exercise_id := v.exercise_id;
    o_variation_id := v.id;
    return;
  end if;
  if p_map ? v.id::text then
    o_variation_id := (p_map ->> v.id::text)::uuid;
    o_exercise_id := (p_map ->> ('var-ex:' || v.id))::uuid;
    return;
  end if;

  select * into e from public.exercises where id = v.exercise_id;
  if e.owner_id is null or e.owner_id = p_owner then
    v_new_ex := e.id;
  elsif p_map ? ('ex:' || e.id) then
    v_new_ex := (p_map ->> ('ex:' || e.id))::uuid;
  else
    v_new_ex := gen_random_uuid();
    insert into public.exercises (id, owner_id, source, name, description, category, image_url)
      values (v_new_ex, p_owner, 'custom', e.name, e.description, e.category, e.image_url);
    insert into public.exercise_muscles (owner_id, exercise_id, muscle_group_id, role)
      select p_owner, v_new_ex, m.muscle_group_id, m.role
      from public.exercise_muscles m where m.exercise_id = e.id and m.deleted_at is null;
    p_map := p_map || jsonb_build_object('ex:' || e.id, v_new_ex);
  end if;

  v_new_var := gen_random_uuid();
  insert into public.variations (id, exercise_id, owner_id, source, name, description, tracking_type,
                                 default_unit, uses_bodyweight, is_assisted, is_unilateral, image_url)
    values (v_new_var, v_new_ex, p_owner, 'custom', v.name, v.description, v.tracking_type,
            v.default_unit, v.uses_bodyweight, v.is_assisted, v.is_unilateral, v.image_url);
  insert into public.variation_muscles (owner_id, variation_id, muscle_group_id, role)
    select p_owner, v_new_var, m.muscle_group_id, m.role
    from public.variation_muscles m where m.variation_id = v.id and m.deleted_at is null;
  for v_eq in
    select q.id, q.owner_id, q.name from public.variation_equipment ve
    join public.equipment q on q.id = ve.equipment_id
    where ve.variation_id = v.id and ve.deleted_at is null
  loop
    if v_eq.owner_id is null or v_eq.owner_id = p_owner then
      v_new_eq := v_eq.id;
    elsif p_map ? ('eq:' || v_eq.id) then
      v_new_eq := (p_map ->> ('eq:' || v_eq.id))::uuid;
    else
      v_new_eq := gen_random_uuid();
      insert into public.equipment (id, owner_id, name) values (v_new_eq, p_owner, v_eq.name);
      p_map := p_map || jsonb_build_object('eq:' || v_eq.id, v_new_eq);
    end if;
    insert into public.variation_equipment (owner_id, variation_id, equipment_id)
      values (p_owner, v_new_var, v_new_eq) on conflict do nothing;
  end loop;

  p_map := p_map || jsonb_build_object(v.id::text, v_new_var, 'var-ex:' || v.id, v_new_ex);
  o_exercise_id := v_new_ex;
  o_variation_id := v_new_var;
end;
$$;
revoke execute on function public.copy_variation_for from public, anon, authenticated;

create function public.copy_plan(p_plan_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_src public.plans;
  v_new_plan uuid := gen_random_uuid();
  v_map jsonb := '{}'::jsonb;
  v_entry record;
  v_alt record;
  v_copy record;
  v_new_entry uuid;
begin
  select * into v_src from public.plans where id = p_plan_id;
  if not found or v_src.deleted_at is not null or not public.can_view_plan(p_plan_id) then
    raise exception 'Plan not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  insert into public.plans (id, owner_id, name, notes, visibility, copied_from_plan_id, copied_from_user_id)
    values (v_new_plan, v_me, v_src.name, v_src.notes, 'private', v_src.id, v_src.owner_id);
  for v_entry in
    select * from public.plan_entries where plan_id = v_src.id and deleted_at is null order by position
  loop
    select * into v_copy from public.copy_variation_for(v_entry.preferred_variation_id, v_me, v_map);
    v_map := v_copy.p_map;
    v_new_entry := gen_random_uuid();
    insert into public.plan_entries (id, owner_id, plan_id, position, exercise_id, preferred_variation_id,
                                     target_sets, target_reps_min, target_reps_max, notes)
      values (v_new_entry, v_me, v_new_plan, v_entry.position, v_copy.o_exercise_id,
              v_copy.o_variation_id, v_entry.target_sets, v_entry.target_reps_min,
              v_entry.target_reps_max, v_entry.notes);
    for v_alt in
      select * from public.plan_entry_alternatives
      where plan_entry_id = v_entry.id and deleted_at is null order by position
    loop
      select * into v_copy from public.copy_variation_for(v_alt.variation_id, v_me, v_map);
      v_map := v_copy.p_map;
      insert into public.plan_entry_alternatives (id, owner_id, plan_entry_id, variation_id, position)
        values (gen_random_uuid(), v_me, v_new_entry, v_copy.o_variation_id, v_alt.position);
    end loop;
  end loop;
  return jsonb_build_object('plan_id', v_new_plan);
end;
$$;

-- Gym buddies (api.md 4.6) -----------------------------------------------------------

create function public.tag_buddies(p_session_id uuid, p_user_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid;
begin
  if not exists (select 1 from public.sessions where id = p_session_id and owner_id = v_me
                 and deleted_at is null) then
    raise exception 'Session not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  foreach v_id in array coalesce(p_user_ids, '{}') loop
    if not public.are_friends(v_me, v_id) then
      raise exception 'You can tag only friends' using errcode = 'P0001', hint = 'NOT_FRIENDS';
    end if;
    insert into public.buddy_tags (owner_id, session_id, tagged_user_id)
      values (v_me, p_session_id, v_id) on conflict do nothing;
  end loop;
  if (select count(*) from public.buddy_tags where session_id = p_session_id) > 10 then
    perform public.raise_rate_limited();
  end if;
end;
$$;

create function public.untag_buddy(p_buddy_tag_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.buddy_tags where id = p_buddy_tag_id and owner_id = (select auth.uid());
  if not found then
    raise exception 'Not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
end;
$$;

create function public.get_session_buddies(p_session_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'status', b.status, 'user', public.profile_json(b.tagged_user_id))
    order by b.created_at), '[]'::jsonb)
  from public.buddy_tags b
  where b.session_id = p_session_id and b.owner_id = (select auth.uid());
$$;

create function public.get_buddy_invites() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'from', public.profile_json(b.owner_id),
    'plan_name', s.plan_name_snapshot, 'local_date', s.local_date,
    'exercise_count', (select count(*) from public.session_entries e
                       where e.session_id = s.id and e.deleted_at is null and e.status <> 'skipped'))
    order by b.created_at desc), '[]'::jsonb)
  from public.buddy_tags b
  join public.sessions s on s.id = b.session_id
  where b.tagged_user_id = (select auth.uid()) and b.status = 'pending' and s.deleted_at is null;
$$;

create function public.respond_buddy_tag(p_buddy_tag_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_tag public.buddy_tags;
  v_src public.sessions;
  v_new uuid := gen_random_uuid();
  v_map jsonb := '{}'::jsonb;
  v_entry record;
  v_copy record;
  v_pos integer := 0;
begin
  select * into v_tag from public.buddy_tags where id = p_buddy_tag_id for update;
  if not found or v_me not in (v_tag.owner_id, v_tag.tagged_user_id) then
    raise exception 'Invite not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_tag.tagged_user_id <> v_me then
    raise exception 'Not allowed' using errcode = 'P0001', hint = 'NOT_ALLOWED';
  end if;
  if v_tag.status <> 'pending' then
    raise exception 'Already answered' using errcode = 'P0001', hint = 'ALREADY_RESPONDED';
  end if;
  if not p_accept then
    update public.buddy_tags set status = 'declined' where id = v_tag.id;
    return jsonb_build_object('session_id', null);
  end if;

  select * into v_src from public.sessions where id = v_tag.session_id;
  insert into public.sessions (id, owner_id, status, plan_name_snapshot, started_at, ended_at,
                               local_date, timezone, visibility)
    values (v_new, v_me, v_src.status, v_src.plan_name_snapshot, v_src.started_at, v_src.ended_at,
            v_src.local_date, v_src.timezone, 'private');
  for v_entry in
    select * from public.session_entries
    where session_id = v_src.id and deleted_at is null and status <> 'skipped'
    order by position
  loop
    select * into v_copy from public.copy_variation_for(v_entry.variation_id, v_me, v_map);
    v_map := v_copy.p_map;
    insert into public.session_entries (id, owner_id, session_id, position, exercise_id, variation_id,
                                        origin, status, target_sets, target_reps_min, target_reps_max)
      values (gen_random_uuid(), v_me, v_new, v_pos, v_copy.o_exercise_id, v_copy.o_variation_id,
              'planned', 'pending', v_entry.target_sets, v_entry.target_reps_min, v_entry.target_reps_max);
    v_pos := v_pos + 1;
  end loop;
  update public.buddy_tags set status = 'accepted', created_session_id = v_new where id = v_tag.id;
  return jsonb_build_object('session_id', v_new);
end;
$$;

-- Notifications inbox (api.md 4.7) -----------------------------------------------------

create function public.get_notifications(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'type', n.type, 'created_at', n.created_at, 'read_at', n.read_at,
    'actor', public.profile_json(n.actor_id),
    'session_id', n.session_id, 'plan_id', n.plan_id, 'friendship_id', n.friendship_id,
    'buddy_tag_id', n.buddy_tag_id,
    'session_name', s.plan_name_snapshot, 'plan_name', pl.name)
    order by n.created_at desc), '[]'::jsonb)
  from (select * from public.notifications
        where recipient_id = (select auth.uid())
        order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 100)) n
  left join public.sessions s on s.id = n.session_id
  left join public.plans pl on pl.id = n.plan_id
  where n.actor_id is null or not public.is_blocked(n.actor_id, (select auth.uid()));
$$;

create function public.mark_all_notifications_read() returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where recipient_id = (select auth.uid()) and read_at is null;
$$;

-- Execute rights: signed-in users only.
do $$
declare f text;
begin
  foreach f in array array[
    'search_users', 'send_friend_request', 'respond_friend_request', 'remove_friend',
    'block_user', 'unblock_user', 'list_friends', 'get_feed', 'get_session_detail',
    'get_comments', 'get_friend_profile', 'share_plan', 'unshare_plan', 'get_plan_shares',
    'get_shared_plans', 'get_plan_detail', 'copy_plan', 'tag_buddies', 'untag_buddy',
    'get_session_buddies', 'get_buddy_invites', 'respond_buddy_tag', 'get_notifications',
    'mark_all_notifications_read'
  ] loop
    execute format('revoke execute on function public.%I from public, anon', f);
    execute format('grant execute on function public.%I to authenticated', f);
  end loop;
end;
$$;
