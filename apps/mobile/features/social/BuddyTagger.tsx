// Gym buddies (US14, FR-106): tag friends you trained with. When they accept,
// they get the same exercises with empty sets. Needs a connection.
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Row, Section, Tag, Text } from '@/components/ui';
import { space } from '@/theme/tokens';
import { social, useRemote } from './api';

const STATUS: Record<string, string> = {
  pending: 'Invited',
  accepted: 'Joined',
  declined: 'Declined',
};

export function BuddyTagger({ sessionId }: { sessionId: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buddies = useRemote(() => social.getSessionBuddies(sessionId), [sessionId]);
  const friends = useRemote(() => (open ? social.listFriends() : Promise.resolve([])), [open]);

  const tagged = new Set((buddies.data ?? []).map((b) => b.user.id));
  const candidates = (friends.data ?? []).filter(
    (f) => f.kind === 'friend' && !tagged.has(f.user.id),
  );

  async function tag(userId: string) {
    setError(null);
    try {
      await social.tagBuddies(sessionId, [userId]);
      buddies.reload();
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === 'NOT_FOUND'
          ? 'This session hasn’t synced yet. Try again in a moment.'
          : e instanceof Error
            ? e.message
            : 'Could not tag.',
      );
    }
  }

  async function untag(id: string) {
    setError(null);
    try {
      await social.untagBuddy(id);
      buddies.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove.');
    }
  }

  return (
    <Section
      title="Trained with"
      action={
        !open ? <Button variant="text" label="Tag friends" onPress={() => setOpen(true)} /> : null
      }
    >
      {(buddies.data ?? []).map((b) => (
        <Row
          key={b.id}
          title={b.user.display_name}
          detail={`@${b.user.username}`}
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              <Tag
                label={STATUS[b.status] ?? b.status}
                kind={b.status === 'accepted' ? 'accent' : 'plain'}
              />
              {b.status === 'pending' ? (
                <Button variant="text" label="Remove" onPress={() => untag(b.id)} />
              ) : null}
            </View>
          }
        />
      ))}
      {open ? (
        friends.loading ? (
          <Text tone="ink2">Loading friends…</Text>
        ) : friends.error ? (
          <Text tone="ink2">{friends.error}</Text>
        ) : candidates.length === 0 ? (
          <Text tone="ink2">No more friends to tag.</Text>
        ) : (
          candidates.map((f) => (
            <Row
              key={f.user.id}
              title={f.user.display_name}
              detail={`@${f.user.username}`}
              right={<Text variant="bodyStrong">Tag</Text>}
              onPress={() => tag(f.user.id)}
              accessibilityLabel={`Tag ${f.user.display_name}`}
            />
          ))
        )
      ) : (buddies.data ?? []).length === 0 ? (
        <Text variant="small" tone="ink2">
          Tag friends you trained with. They get the same exercises to fill in.
        </Text>
      ) : null}
      {error ? (
        <Text tone="danger" style={{ marginTop: space.s }}>
          {error}
        </Text>
      ) : null}
    </Section>
  );
}
