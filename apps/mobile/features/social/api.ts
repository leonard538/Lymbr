// Social calls (api.md 4.1–4.8). Online only: friends' data is never synced
// to the phone. Every call throws a SocialError with a calm message.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface PublicProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
}

export interface FriendItem {
  friendship_id: string;
  kind: 'friend' | 'incoming' | 'outgoing' | 'blocked';
  since: string;
  user: PublicProfile;
}

export interface SearchResult extends PublicProfile {
  friendship_status: 'pending' | 'accepted' | 'declined' | 'blocked' | null;
}

export interface CardRecord {
  variation: string;
  record_type: 'heaviest' | 'rep_at_weight' | 'session_volume';
  unit_group: 'mass' | 'stack';
  weight_kg: number | null;
  stack_level: number | null;
  reps: number | null;
  volume_kg: number | null;
  stack_volume: number | null;
}

export interface SessionCard {
  plan_name: string | null;
  local_date: string;
  duration_minutes: number | null;
  gym_name: string | null;
  exercise_count: number;
  set_count: number;
  pr_count: number;
  prs: CardRecord[];
  muscle_groups: string[];
  cover_photo_path: string | null;
  buddies: PublicProfile[];
}

export type FeedItem =
  | {
      type: 'session';
      id: string;
      occurred_at: string;
      author: PublicProfile;
      session: SessionCard;
      like_count: number;
      liked_by_me: boolean;
      comment_count: number;
    }
  | {
      type: 'streak_milestone';
      id: string;
      occurred_at: string;
      author: PublicProfile;
      milestone: { weeks: number };
    };

export interface DetailSet {
  id: string;
  set_type: string;
  weight_value: number | null;
  weight_unit: string | null;
  weight_kg: number | null;
  reps: number | null;
  reps_left: number | null;
  reps_right: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
  rpe: number | null;
  rir: number | null;
  note: string | null;
  is_pr: boolean;
}

export interface SessionDetail {
  id: string;
  author: PublicProfile;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  plan_id: string | null;
  card: SessionCard;
  entries: {
    id: string;
    position: number;
    status: string;
    origin: string;
    exercise: string;
    variation: string;
    tracking_type: string;
    swapped_from: string | null;
    sets: DetailSet[];
  }[];
  photos: { id: string; storage_path: string; is_cover: boolean }[];
  like_count: number;
  liked_by_me: boolean;
  comment_count: number;
}

export interface Comment {
  id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  author: PublicProfile;
  can_edit: boolean;
  can_delete: boolean;
}

export interface FriendProfile {
  user: PublicProfile;
  friendship: {
    id: string;
    status: string;
    direction: 'incoming' | 'outgoing';
    since: string;
  } | null;
  streak_weeks: number | null;
  plans: { id: string; name: string; entry_count: number }[];
  sessions: { id: string; occurred_at: string; card: SessionCard }[];
}

export interface PlanDetail {
  id: string;
  name: string;
  notes: string | null;
  owner: PublicProfile;
  entries: {
    id: string;
    position: number;
    exercise: string;
    variation: string;
    target_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
    notes: string | null;
    alternatives: string[];
  }[];
}

export interface NotificationItem {
  id: string;
  type:
    | 'friend_request'
    | 'friend_accepted'
    | 'like'
    | 'comment'
    | 'plan_shared'
    | 'buddy_invite'
    | 'buddy_accepted'
    | 'streak_milestone'
    | 'plan_reminder';
  created_at: string;
  read_at: string | null;
  actor: PublicProfile | null;
  session_id: string | null;
  plan_id: string | null;
  friendship_id: string | null;
  buddy_tag_id: string | null;
  session_name: string | null;
  plan_name: string | null;
}

export interface BuddyInvite {
  id: string;
  from: PublicProfile;
  plan_name: string | null;
  local_date: string;
  exercise_count: number;
}

export class SocialError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
  }
}

const OFFLINE = 'You’re offline. Friends need a connection.';

function fail(error: { message: string; hint?: string | null; code?: string } | null): never {
  const message = error?.message ?? '';
  if (!error || /network|fetch|timed? ?out/i.test(message))
    throw new SocialError(OFFLINE, 'OFFLINE');
  if (error.hint === 'RATE_LIMITED')
    throw new SocialError('Too many tries. Wait a bit.', 'RATE_LIMITED');
  if (error.code === '42501') throw new SocialError('You can’t do that.', 'NOT_ALLOWED');
  // RPC messages are written for people (api.md 7.1).
  throw new SocialError(message || 'Something went wrong. Try again.', error.hint ?? null);
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (error) fail(error);
    return data as T;
  } catch (e) {
    if (e instanceof SocialError) throw e;
    throw new SocialError(OFFLINE, 'OFFLINE');
  }
}

async function run(
  q: PromiseLike<{ error: { message: string; hint?: string | null; code?: string } | null }>,
) {
  try {
    const { error } = await q;
    if (error) fail(error);
  } catch (e) {
    if (e instanceof SocialError) throw e;
    throw new SocialError(OFFLINE, 'OFFLINE');
  }
}

export const social = {
  listFriends: () => rpc<FriendItem[]>('list_friends'),
  searchUsers: (query: string) =>
    rpc<SearchResult[]>('search_users', { p_query: query, p_limit: 20 }),
  sendFriendRequest: (username: string) =>
    rpc<unknown>('send_friend_request', { p_username: username }),
  respondFriendRequest: (id: string, accept: boolean) =>
    rpc<unknown>('respond_friend_request', { p_friendship_id: id, p_accept: accept }),
  removeFriend: (userId: string) => rpc<void>('remove_friend', { p_user_id: userId }),
  blockUser: (userId: string) => rpc<void>('block_user', { p_user_id: userId }),
  unblockUser: (userId: string) => rpc<void>('unblock_user', { p_user_id: userId }),

  getFeed: (before?: string) =>
    rpc<FeedItem[]>('get_feed', { p_before: before ?? null, p_limit: 20 }),
  getSessionDetail: (id: string) => rpc<SessionDetail>('get_session_detail', { p_session_id: id }),
  getComments: (sessionId: string) => rpc<Comment[]>('get_comments', { p_session_id: sessionId }),
  addComment: (userId: string, sessionId: string, body: string) =>
    run(supabase.from('comments').insert({ session_id: sessionId, user_id: userId, body })),
  editComment: (id: string, body: string) =>
    run(
      supabase.from('comments').update({ body, edited_at: new Date().toISOString() }).eq('id', id),
    ),
  deleteComment: (id: string) =>
    run(supabase.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', id)),
  like: (userId: string, sessionId: string) =>
    run(supabase.from('likes').insert({ session_id: sessionId, user_id: userId })),
  unlike: (userId: string, sessionId: string) =>
    run(supabase.from('likes').delete().eq('session_id', sessionId).eq('user_id', userId)),

  getFriendProfile: (userId: string) =>
    rpc<FriendProfile>('get_friend_profile', { p_user_id: userId }),
  sharePlan: (planId: string, userIds: string[]) =>
    rpc<void>('share_plan', { p_plan_id: planId, p_recipient_ids: userIds }),
  unsharePlan: (planId: string, userId: string) =>
    rpc<void>('unshare_plan', { p_plan_id: planId, p_recipient_id: userId }),
  getPlanShares: (planId: string) => rpc<PublicProfile[]>('get_plan_shares', { p_plan_id: planId }),
  getPlanDetail: (planId: string) => rpc<PlanDetail>('get_plan_detail', { p_plan_id: planId }),
  copyPlan: (planId: string) => rpc<{ plan_id: string }>('copy_plan', { p_plan_id: planId }),

  tagBuddies: (sessionId: string, userIds: string[]) =>
    rpc<void>('tag_buddies', { p_session_id: sessionId, p_user_ids: userIds }),
  untagBuddy: (id: string) => rpc<void>('untag_buddy', { p_buddy_tag_id: id }),
  getSessionBuddies: (sessionId: string) =>
    rpc<{ id: string; status: string; user: PublicProfile }[]>('get_session_buddies', {
      p_session_id: sessionId,
    }),
  getBuddyInvites: () => rpc<BuddyInvite[]>('get_buddy_invites'),
  respondBuddyTag: (id: string, accept: boolean) =>
    rpc<{ session_id: string | null }>('respond_buddy_tag', {
      p_buddy_tag_id: id,
      p_accept: accept,
    }),

  getNotifications: () => rpc<NotificationItem[]>('get_notifications', { p_limit: 50 }),
  markAllRead: () => rpc<void>('mark_all_notifications_read'),
};

/** Loads online data; `reload` re-runs it. Errors are messages, never crashes. */
export function useRemote<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [tick, setTick] = useState(0);
  // The latest loader; it re-runs only when the caller's deps change.
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });
  const key = JSON.stringify(deps);
  useEffect(() => {
    let alive = true;
    loadRef
      .current()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch(
        (e: unknown) =>
          alive &&
          setState((s) => ({
            data: s.data,
            error: e instanceof Error ? e.message : 'Something went wrong.',
            loading: false,
          })),
      );
    return () => {
      alive = false;
    };
  }, [key, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
