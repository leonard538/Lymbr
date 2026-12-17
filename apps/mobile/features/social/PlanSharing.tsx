// Plan visibility and sharing (US13, FR-100–101, design.md 8.10): Private or
// Friends, plus sharing with chosen friends. Sharing needs a connection.
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, Row, Section, Segmented, Text } from '@/components/ui';
import { setPlanVisibility } from '@/db/actions';
import { social, useRemote } from '@/features/social/api';
import { nameOf } from '@/features/social/format';
import { space } from '@/theme/tokens';

export function PlanSharing({
  planId,
  visibility,
  copiedFromUserId,
}: {
  planId: string;
  visibility: 'private' | 'friends';
  copiedFromUserId: string | null;
}) {
  const shares = useRemote(() => social.getPlanShares(planId), [planId]);
  const [picking, setPicking] = useState(false);
  const friends = useRemote(
    () => (picking ? social.listFriends() : Promise.resolve(null)),
    [picking],
  );
  const credit = useRemote(
    () =>
      copiedFromUserId
        ? social
            .getFriendProfile(copiedFromUserId)
            .then((p) => p.user)
            .catch(() => null)
        : Promise.resolve(null),
    [copiedFromUserId],
  );
  const sharedIds = new Set((shares.data ?? []).map((s) => s.id));
  const candidates = (friends.data ?? []).filter(
    (f) => f.kind === 'friend' && !sharedIds.has(f.user.id),
  );

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      shares.reload();
    } catch (e) {
      Alert.alert('Could not update sharing', e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <Section title="Visibility">
      <Segmented
        options={[
          { value: 'private', label: 'Private' },
          { value: 'friends', label: 'Friends' },
        ]}
        value={visibility}
        onChange={(v) => void setPlanVisibility(planId, v)}
        accessibilityLabel="Who can see this plan"
      />
      <Text variant="small" tone="ink2" style={{ marginTop: space.s }}>
        {visibility === 'friends'
          ? 'All your friends can see and copy this plan.'
          : 'Only you, and friends you share it with below.'}
      </Text>
      {copiedFromUserId ? (
        <Text variant="small" tone="ink3" style={{ marginTop: space.xs }}>
          Copied from{' '}
          {credit.data ? `${nameOf(credit.data)} @${credit.data.username}` : 'a friend’s plan'}.
        </Text>
      ) : null}

      <View style={{ marginTop: space.l }}>
        <Text variant="label" tone="ink2">
          Shared with
        </Text>
        {shares.error && !shares.data ? (
          <Text variant="small" tone="ink3">
            {shares.error}
          </Text>
        ) : null}
        {shares.data && shares.data.length === 0 ? (
          <Text variant="small" tone="ink3" style={{ marginTop: space.xs }}>
            No one yet.
          </Text>
        ) : null}
        {(shares.data ?? []).map((u) => (
          <Row
            key={u.id}
            title={nameOf(u)}
            detail={`@${u.username}`}
            right={
              <Button
                variant="text"
                label="Remove"
                onPress={() => run(() => social.unsharePlan(planId, u.id))}
              />
            }
          />
        ))}
        <Button variant="text" label="Share with a friend" onPress={() => setPicking(true)} />
      </View>

      <Sheet visible={picking} title="Share with" onClose={() => setPicking(false)}>
        {friends.loading ? <Empty text="Loading friends…" /> : null}
        {friends.error ? <Empty text={friends.error} /> : null}
        {friends.data && candidates.length === 0 ? (
          <Empty text="No friends left to share with. Add friends in the Friends tab." />
        ) : null}
        {candidates.map((f) => (
          <Row
            key={f.user.id}
            title={nameOf(f.user)}
            detail={`@${f.user.username}`}
            onPress={() =>
              run(async () => {
                await social.sharePlan(planId, [f.user.id]);
                setPicking(false);
              })
            }
          />
        ))}
      </Sheet>
    </Section>
  );
}
