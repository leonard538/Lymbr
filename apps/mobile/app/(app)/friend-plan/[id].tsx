// A friend's shared plan: read-only, with Copy to my plans (US13, flows.md 10).
// The copy is made on the server and arrives with the next sync.
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatTarget } from '@lymbr/shared';
import { Button, Empty, Row, Screen, Section, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/AuthProvider';
import { social, useRemote } from '@/features/social/api';
import { nameOf } from '@/features/social/format';
import { space } from '@/theme/tokens';

export default function FriendPlan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { data, error, loading, reload } = useRemote(() => social.getPlanDetail(id), [id]);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!data) {
    return (
      <Screen title="Plan">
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
  const mine = data.owner.id === userId;

  async function copy() {
    setCopying(true);
    try {
      await social.copyPlan(id);
      setCopied(true);
    } catch (e) {
      Alert.alert('Could not copy the plan', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setCopying(false);
    }
  }

  return (
    <Screen
      title={data.name}
      subtitle={
        <Text variant="small" tone="ink2">
          {mine ? 'Your plan' : `From ${nameOf(data.owner)} @${data.owner.username}`}
        </Text>
      }
      footer={
        mine ? undefined : copied ? (
          <View style={{ gap: space.s }}>
            <Text tone="ink2">Copied. It shows up in your plans once it syncs.</Text>
            <Button
              variant="secondary"
              label="Go to my plans"
              onPress={() => router.push('/plans')}
            />
          </View>
        ) : (
          <Button label="Copy to my plans" onPress={copy} loading={copying} />
        )
      }
    >
      {data.notes ? <Text style={{ marginTop: space.l }}>{data.notes}</Text> : null}
      <Section title={`Exercises · ${data.entries.length}`}>
        {data.entries.length === 0 ? <Empty text="This plan has no exercises." /> : null}
        {data.entries.map((e) => (
          <Row
            key={e.id}
            title={e.variation}
            detail={
              [e.alternatives.length ? `Also: ${e.alternatives.join(', ')}` : null, e.notes]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            right={formatTarget(e.target_sets, e.target_reps_min, e.target_reps_max) ?? undefined}
          />
        ))}
      </Section>
    </Screen>
  );
}
