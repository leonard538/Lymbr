// Invite link `lymbr://add/<username>` (US11): shows who it is and sends a
// friend request with one tap.
import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from '@/components/BodyMap';
import { Button, Empty, Screen, Text } from '@/components/ui';
import { useProfile } from '@/features/auth/AuthProvider';
import { social, useRemote } from '@/features/social/api';
import { nameOf } from '@/features/social/format';
import { space } from '@/theme/tokens';

export default function AddFriend() {
  const { username = '' } = useLocalSearchParams<{ username: string }>();
  const router = useRouter();
  const { profile } = useProfile();
  const handle = username.replace(/^@/, '').toLowerCase();
  const { data, error, loading, reload } = useRemote(() => social.searchUsers(handle), [handle]);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [sendError, setSendError] = useState<string | null>(null);
  const user = data?.find((u) => u.username.toLowerCase() === handle);
  const isMe = profile?.username?.toLowerCase() === handle;

  async function add() {
    setState('sending');
    setSendError(null);
    try {
      await social.sendFriendRequest(handle);
      setState('sent');
    } catch (e) {
      setState('idle');
      setSendError(e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <Screen title="Add friend">
      {loading ? <Empty text="Looking them up…" /> : null}
      {error && !data ? (
        <Empty text={error} action={<Button variant="text" label="Try again" onPress={reload} />} />
      ) : null}
      {data && isMe ? <Empty text="That’s your own invite link." /> : null}
      {data && !user && !isMe ? <Empty text={`No one with the username @${handle}.`} /> : null}
      {user && !isMe ? (
        <View style={{ marginTop: space.xl, gap: space.l }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l }}>
            <Avatar name={nameOf(user)} size={48} />
            <View>
              <Text variant="h2">{nameOf(user)}</Text>
              <Text tone="ink2">@{user.username}</Text>
            </View>
          </View>
          {user.friendship_status === 'accepted' ? (
            <>
              <Text tone="ink2">You’re already friends.</Text>
              <Button
                variant="secondary"
                label="Open profile"
                onPress={() => router.replace(`/friend/${user.id}`)}
              />
            </>
          ) : user.friendship_status === 'pending' || state === 'sent' ? (
            <Text tone="ink2">Request sent. They’ll see it in Friends.</Text>
          ) : (
            <Button label="Send friend request" onPress={add} loading={state === 'sending'} />
          )}
          {sendError ? <Text tone="danger">{sendError}</Text> : null}
        </View>
      ) : null}
    </Screen>
  );
}
