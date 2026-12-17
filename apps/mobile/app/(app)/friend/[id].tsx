// Friend profile (design.md 8.14): who they are, their streak (only if they
// share it), plans they share with you, and recent shared sessions.
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatShortDate } from '@lymbr/shared';
import { Avatar } from '@/components/BodyMap';
import { Button, Empty, Row, Screen, Section, Text } from '@/components/ui';
import { useProfile } from '@/features/auth/AuthProvider';
import { social, useRemote } from '@/features/social/api';
import { nameOf } from '@/features/social/format';
import { PostDivider, SessionPost } from '@/features/social/SessionCardView';
import { space } from '@/theme/tokens';

export default function FriendProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile: me } = useProfile();
  const { data, error, loading, reload } = useRemote(() => social.getFriendProfile(id), [id]);
  const unit = me?.display_unit ?? 'kg';
  const tz = me?.timezone ?? 'UTC';

  if (!data) {
    return (
      <Screen title="Profile">
        {loading ? (
          <Empty text="Loading…" />
        ) : (
          <Empty
            text={error ?? 'Not found.'}
            action={<Button variant="text" label="Try again" onPress={reload} />}
          />
        )}
      </Screen>
    );
  }

  const name = nameOf(data.user);
  const friends = data.friendship?.status === 'accepted';
  const pendingIn =
    data.friendship?.status === 'pending' && data.friendship.direction === 'incoming';
  const pendingOut =
    data.friendship?.status === 'pending' && data.friendship.direction === 'outgoing';

  async function run(fn: () => Promise<unknown>, after?: () => void) {
    try {
      await fn();
      if (after) after();
      else reload();
    } catch (e) {
      Alert.alert('Could not do that', e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <Screen title={name}>
      <View style={{ flexDirection: 'row', gap: space.l, marginTop: space.l }}>
        <Avatar name={name} size={48} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">
            {name} <Text tone="ink2">@{data.user.username}</Text>
          </Text>
          {friends && data.friendship ? (
            <Text variant="small" tone="ink2">
              Friends since {formatShortDate(data.friendship.since.slice(0, 10))}
            </Text>
          ) : null}
          {data.streak_weeks ? (
            <Text variant="small">
              {data.streak_weeks} {data.streak_weeks === 1 ? 'week' : 'weeks'} in a row
            </Text>
          ) : null}
        </View>
      </View>

      {!friends ? (
        <View style={{ marginTop: space.l }}>
          {pendingIn && data.friendship ? (
            <Button
              label="Accept friend request"
              onPress={() => run(() => social.respondFriendRequest(data.friendship!.id, true))}
            />
          ) : pendingOut ? (
            <Text tone="ink2">Request sent. Waiting for them.</Text>
          ) : (
            <Button
              label="Add friend"
              onPress={() => run(() => social.sendFriendRequest(data.user.username))}
            />
          )}
        </View>
      ) : null}

      <Section title="Shared plans">
        {data.plans.length === 0 ? <Empty text="No plans shared with you." /> : null}
        {data.plans.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            detail={`${p.entry_count} ${p.entry_count === 1 ? 'exercise' : 'exercises'}`}
            right="View"
            onPress={() => router.push(`/friend-plan/${p.id}`)}
          />
        ))}
      </Section>

      <Section title="Recent shared sessions">
        {data.sessions.length === 0 ? <Empty text="No shared sessions yet." /> : null}
        {data.sessions.map((s) => (
          <View key={s.id}>
            <SessionPost
              id={s.id}
              author={data.user}
              occurredAt={s.occurred_at}
              card={s.card}
              unit={unit}
              timeZone={tz}
              showAuthor={false}
            />
            <PostDivider />
          </View>
        ))}
      </Section>

      <View style={{ marginTop: space.xxl, alignItems: 'flex-end', gap: space.s }}>
        {friends || pendingOut ? (
          <Button
            variant="destructive"
            label={friends ? 'Remove friend' : 'Cancel request'}
            onPress={() =>
              Alert.alert(
                friends ? `Remove ${name}?` : 'Cancel the request?',
                friends ? 'You stop seeing each other’s shared sessions and plans.' : undefined,
                [
                  { text: 'Keep', style: 'cancel' },
                  {
                    text: friends ? 'Remove' : 'Cancel request',
                    style: 'destructive',
                    onPress: () => run(() => social.removeFriend(data.user.id)),
                  },
                ],
              )
            }
          />
        ) : null}
        <Button
          variant="destructive"
          label="Block"
          onPress={() =>
            Alert.alert(
              `Block ${name}?`,
              'They can’t find you, add you or see anything you share.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Block',
                  style: 'destructive',
                  onPress: () =>
                    run(
                      () => social.blockUser(data.user.id),
                      () => router.back(),
                    ),
                },
              ],
            )
          }
        />
      </View>
    </Screen>
  );
}
