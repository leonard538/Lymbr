// Friends (US11–15, design.md 8.12): the feed, the friend list with search and
// requests, and notifications. Online only: friends' data is never synced.
import { useCallback, useEffect, useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { formatShortDate } from '@lymbr/shared';
import { Avatar } from '@/components/BodyMap';
import {
  Button,
  Empty,
  Field,
  Hairline,
  Row,
  Screen,
  Section,
  Segmented,
  Text,
} from '@/components/ui';
import { useProfile } from '@/features/auth/AuthProvider';
import {
  social,
  useRemote,
  type FeedItem,
  type FriendItem,
  type NotificationItem,
  type SearchResult,
} from '@/features/social/api';
import { formatWhen, nameOf } from '@/features/social/format';
import { PostDivider, SessionPost } from '@/features/social/SessionCardView';
import { space } from '@/theme/tokens';

type Tab = 'feed' | 'friends' | 'notifications';

export default function Friends() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'feed');
  const [focusTick, setFocusTick] = useState(0);
  // A link like /friends?tab=friends switches the segment (adjusting state
  // during render: react.dev/learn/you-might-not-need-an-effect).
  const [seenTab, setSeenTab] = useState(params.tab);
  if (params.tab !== seenTab) {
    setSeenTab(params.tab);
    if (params.tab) setTab(params.tab);
  }
  useFocusEffect(useCallback(() => setFocusTick((t) => t + 1), []));
  const friends = useRemote(() => social.listFriends(), [focusTick]);
  const notifications = useRemote(() => social.getNotifications(), [focusTick]);
  const incoming = (friends.data ?? []).filter((f) => f.kind === 'incoming');
  const unread = (notifications.data ?? []).filter((n) => !n.read_at).length;

  return (
    <Screen
      title="Friends"
      back={false}
      right={
        incoming.length > 0 ? (
          <Button
            variant="text"
            label={`Requests ${incoming.length}`}
            onPress={() => setTab('friends')}
          />
        ) : undefined
      }
      subtitle={
        <Segmented
          options={[
            { value: 'feed', label: 'Feed' },
            { value: 'friends', label: 'Friends' },
            { value: 'notifications', label: unread ? `Alerts ${unread}` : 'Alerts' },
          ]}
          value={tab}
          onChange={setTab}
          accessibilityLabel="Friends section"
        />
      }
    >
      {tab === 'feed' ? (
        <Feed tick={focusTick} hasFriends={(friends.data ?? []).some((f) => f.kind === 'friend')} />
      ) : null}
      {tab === 'friends' ? <FriendList friends={friends} /> : null}
      {tab === 'notifications' ? (
        <Notifications notifications={notifications} onOpenRequests={() => setTab('friends')} />
      ) : null}
    </Screen>
  );
}

function Feed({ tick, hasFriends }: { tick: number; hasFriends: boolean }) {
  const { profile } = useProfile();
  const unit = profile?.display_unit ?? 'kg';
  const tz = profile?.timezone ?? 'UTC';
  const feed = useRemote(() => social.getFeed(), [tick]);
  const invites = useRemote(() => social.getBuddyInvites(), [tick]);
  const [more, setMore] = useState<FeedItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [end, setEnd] = useState(false);
  // A fresh first page drops the older pages loaded before.
  const [firstPage, setFirstPage] = useState(feed.data);
  if (feed.data !== firstPage) {
    setFirstPage(feed.data);
    setMore([]);
    setEnd(false);
  }
  const items = [...(feed.data ?? []), ...more];

  async function loadMore() {
    const last = items[items.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await social.getFeed(last.occurred_at);
      if (next.length === 0) setEnd(true);
      setMore((m) => [...m, ...next]);
    } catch (e) {
      Alert.alert('Could not load more', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setLoadingMore(false);
    }
  }

  async function answer(id: string, accept: boolean) {
    try {
      await social.respondBuddyTag(id, accept);
      invites.reload();
    } catch (e) {
      Alert.alert('Could not answer', e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <View>
      {(invites.data ?? []).length > 0 ? (
        <Section title="Trained with you?">
          {invites.data!.map((inv) => (
            <Row
              key={inv.id}
              title={`${nameOf(inv.from)} tagged you`}
              detail={`${inv.plan_name ?? 'Session'} · ${formatShortDate(inv.local_date)} · ${inv.exercise_count} exercises`}
              right={
                <View style={{ flexDirection: 'row', gap: space.m }}>
                  <Button variant="text" label="Accept" onPress={() => answer(inv.id, true)} />
                  <Button variant="text" label="Decline" onPress={() => answer(inv.id, false)} />
                </View>
              }
            />
          ))}
        </Section>
      ) : null}
      {feed.error && !feed.data ? (
        <Empty
          text={feed.error}
          action={<Button variant="text" label="Try again" onPress={feed.reload} />}
        />
      ) : null}
      {feed.loading && !feed.data ? <Empty text="Loading…" /> : null}
      {feed.data && items.length === 0 ? (
        <Empty
          text={
            hasFriends
              ? 'Nothing yet. Sessions your friends share show up here.'
              : 'Add friends to see their sessions here.'
          }
        />
      ) : null}
      {items.map((item) => (
        <View key={`${item.type}-${item.id}`}>
          {item.type === 'session' ? (
            <SessionPost
              id={item.id}
              author={item.author}
              occurredAt={item.occurred_at}
              card={item.session}
              likeCount={item.like_count}
              likedByMe={item.liked_by_me}
              commentCount={item.comment_count}
              unit={unit}
              timeZone={tz}
            />
          ) : (
            <View style={{ paddingVertical: space.l }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                <Avatar name={nameOf(item.author)} />
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {nameOf(item.author)}
                </Text>
                <Text variant="small" tone="ink3">
                  {formatWhen(item.occurred_at, tz)}
                </Text>
              </View>
              <Text variant="h2" style={{ marginTop: space.s }}>
                {item.milestone.weeks} weeks in a row
              </Text>
            </View>
          )}
          <PostDivider />
        </View>
      ))}
      {items.length >= 20 && !end ? (
        <Button variant="text" label={loadingMore ? 'Loading…' : 'Load more'} onPress={loadMore} />
      ) : null}
    </View>
  );
}

function FriendList({ friends }: { friends: ReturnType<typeof useRemote<FriendItem[]>> }) {
  const router = useRouter();
  const { profile } = useProfile();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<{
    q: string;
    results: SearchResult[] | null;
    error: string | null;
  }>({
    q: '',
    results: null,
    error: null,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const list = friends.data ?? [];
  const incoming = list.filter((f) => f.kind === 'incoming');
  const outgoing = list.filter((f) => f.kind === 'outgoing');
  const accepted = list.filter((f) => f.kind === 'friend');
  const blocked = list.filter((f) => f.kind === 'blocked');

  // Search as the user types, after a short pause. Results belong to the
  // query they were for, so stale ones never show.
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      social
        .searchUsers(q)
        .then((r) => setSearch({ q, results: r, error: null }))
        .catch((e: unknown) =>
          setSearch({ q, results: null, error: e instanceof Error ? e.message : 'Search failed.' }),
        );
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);
  const current = q.length >= 2 && search.q === q ? search : null;
  const results = current?.results ?? null;
  const searchError = current?.error ?? null;
  const setResults = (update: (rs: SearchResult[] | null) => SearchResult[] | null) =>
    setSearch((s) => ({ ...s, results: update(s.results) }));

  async function act(key: string, fn: () => Promise<unknown>, after?: () => void) {
    setBusy(key);
    try {
      await fn();
      friends.reload();
      after?.();
    } catch (e) {
      Alert.alert('Could not do that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  }

  function invite() {
    if (!profile?.username) return;
    void Share.share({
      message: `Add me on Lymbr: lymbr://add/${profile.username} (username @${profile.username})`,
    });
  }

  return (
    <View>
      <View style={{ marginTop: space.l }}>
        <Field
          placeholder="Find by username"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Find friends by username"
          error={searchError}
        />
      </View>
      {results ? (
        <View>
          {results.length === 0 ? <Empty text="No one by that name." /> : null}
          {results.map((r) => (
            <Row
              key={r.id}
              title={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                  <Avatar name={nameOf(r)} size={24} />
                  <Text>{nameOf(r)}</Text>
                </View>
              }
              detail={`@${r.username}`}
              right={
                r.friendship_status === 'accepted' ? (
                  <Text variant="small" tone="ink3">
                    Friends
                  </Text>
                ) : r.friendship_status === 'pending' ? (
                  <Text variant="small" tone="ink3">
                    Requested
                  </Text>
                ) : r.friendship_status === 'blocked' ? undefined : (
                  <Button
                    variant="text"
                    label="Add"
                    loading={busy === r.id}
                    onPress={() =>
                      act(
                        r.id,
                        () => social.sendFriendRequest(r.username),
                        () =>
                          setResults((rs) =>
                            rs
                              ? rs.map((x) =>
                                  x.id === r.id ? { ...x, friendship_status: 'pending' } : x,
                                )
                              : rs,
                          ),
                      )
                    }
                  />
                )
              }
            />
          ))}
        </View>
      ) : null}

      {friends.error && !friends.data ? (
        <Empty
          text={friends.error}
          action={<Button variant="text" label="Try again" onPress={friends.reload} />}
        />
      ) : null}

      {incoming.length > 0 ? (
        <Section title="Requests">
          {incoming.map((f) => (
            <Row
              key={f.friendship_id}
              title={nameOf(f.user)}
              detail={`@${f.user.username}`}
              right={
                <View style={{ flexDirection: 'row', gap: space.m }}>
                  <Button
                    variant="text"
                    label="Accept"
                    loading={busy === f.friendship_id}
                    onPress={() =>
                      act(f.friendship_id, () => social.respondFriendRequest(f.friendship_id, true))
                    }
                  />
                  <Button
                    variant="text"
                    label="Decline"
                    onPress={() =>
                      act(f.friendship_id, () =>
                        social.respondFriendRequest(f.friendship_id, false),
                      )
                    }
                  />
                </View>
              }
            />
          ))}
        </Section>
      ) : null}

      <Section title={`Friends${accepted.length ? ` · ${accepted.length}` : ''}`}>
        {friends.data && accepted.length === 0 ? (
          <Empty text="No friends yet. Search by username or send your invite link." />
        ) : null}
        {accepted.map((f) => (
          <Row
            key={f.friendship_id}
            title={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                <Avatar name={nameOf(f.user)} size={24} />
                <Text>{nameOf(f.user)}</Text>
              </View>
            }
            detail={`@${f.user.username} · since ${formatShortDate(f.since.slice(0, 10))}`}
            onPress={() => router.push(`/friend/${f.user.id}`)}
          />
        ))}
        <Button variant="text" label="Share invite link" onPress={invite} />
      </Section>

      {outgoing.length > 0 ? (
        <Section title="Sent">
          {outgoing.map((f) => (
            <Row
              key={f.friendship_id}
              title={nameOf(f.user)}
              detail={`@${f.user.username} · waiting`}
              right={
                <Button
                  variant="text"
                  label="Cancel"
                  onPress={() => act(f.friendship_id, () => social.removeFriend(f.user.id))}
                />
              }
            />
          ))}
        </Section>
      ) : null}

      {blocked.length > 0 ? (
        <Section title="Blocked">
          {blocked.map((f) => (
            <Row
              key={f.friendship_id}
              title={nameOf(f.user)}
              detail={`@${f.user.username}`}
              right={
                <Button
                  variant="text"
                  label="Unblock"
                  onPress={() => act(f.friendship_id, () => social.unblockUser(f.user.id))}
                />
              }
            />
          ))}
        </Section>
      ) : null}
    </View>
  );
}

const NOTIFICATION_TEXT: Record<NotificationItem['type'], (n: NotificationItem) => string> = {
  friend_request: () => 'wants to be friends',
  friend_accepted: () => 'accepted your friend request',
  like: (n) => `liked your ${n.session_name ?? 'session'}`,
  comment: (n) => `commented on your ${n.session_name ?? 'session'}`,
  plan_shared: (n) => `shared ${n.plan_name ?? 'a plan'} with you`,
  buddy_invite: (n) => `tagged you in ${n.session_name ?? 'a session'}`,
  buddy_accepted: (n) => `added your ${n.session_name ?? 'session'} to their log`,
  streak_milestone: () => 'reached a streak milestone',
  plan_reminder: (n) => `Time for ${n.plan_name ?? 'your plan'}`,
};

function Notifications({
  notifications,
  onOpenRequests,
}: {
  notifications: ReturnType<typeof useRemote<NotificationItem[]>>;
  onOpenRequests: () => void;
}) {
  const router = useRouter();
  const { profile } = useProfile();
  const tz = profile?.timezone ?? 'UTC';
  const list = notifications.data ?? [];
  const hasUnread = list.some((n) => !n.read_at);

  // Seeing the list marks everything read (the dot clears next time).
  useEffect(() => {
    if (hasUnread) void social.markAllRead().catch(() => undefined);
  }, [hasUnread]);

  function open(n: NotificationItem) {
    if (n.type === 'friend_request') return onOpenRequests();
    if (n.type === 'plan_shared' && n.plan_id) return router.push(`/friend-plan/${n.plan_id}`);
    if (n.type === 'buddy_invite') return router.push('/friends?tab=feed');
    if (n.session_id) return router.push(`/friend-session/${n.session_id}`);
    if (n.actor) return router.push(`/friend/${n.actor.id}`);
  }

  return (
    <View>
      {notifications.error && !notifications.data ? (
        <Empty
          text={notifications.error}
          action={<Button variant="text" label="Try again" onPress={notifications.reload} />}
        />
      ) : null}
      {notifications.data && list.length === 0 ? <Empty text="Nothing new." /> : null}
      {list.map((n) => (
        <Row
          key={n.id}
          title={
            <Text variant={n.read_at ? 'body' : 'bodyStrong'}>
              {n.type === 'plan_reminder' ? '' : `${nameOf(n.actor)} `}
              {NOTIFICATION_TEXT[n.type](n)}
            </Text>
          }
          detail={formatWhen(n.created_at, tz)}
          onPress={() => open(n)}
        />
      ))}
      <Hairline />
    </View>
  );
}
