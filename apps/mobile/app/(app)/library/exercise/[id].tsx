// Exercise view (US2 scenario 2): its muscles and every variation, library
// and custom, each with its own history. In pick mode a tap chooses it.
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatShortDate } from '@lymbr/shared';
import { Button, Empty, Loading, Row, Screen, Section, Tag, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/AuthProvider';
import { applyPick, pickQuery, type PickParams } from '@/features/library/pick';
import { musclesSql, trackingLabels, variationEquipmentSql } from '@/features/library/queries';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

interface ExerciseDetail {
  id: string;
  name: string;
  owner_id: string | null;
  category: string | null;
  description: string | null;
  image_url: string | null;
  primary_muscles: string | null;
  secondary_muscles: string | null;
}

interface VariationItem {
  id: string;
  name: string;
  owner_id: string | null;
  tracking_type: string;
  equipment: string | null;
  is_active: number;
  sessions: number;
  last_done: string | null;
}

export default function ExerciseScreen() {
  const router = useRouter();
  const userId = useUserId();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id: string } & PickParams & { mode?: string }>();
  const pick: PickParams = {
    mode: params.mode as PickParams['mode'],
    target: params.target,
    back: params.back,
  };
  const [busy, setBusy] = useState(false);

  const { data: exercises, isLoading } = useQuery<ExerciseDetail>(
    `SELECT e.*, ${musclesSql('e.id', 'primary')} AS primary_muscles, ${musclesSql('e.id', 'secondary')} AS secondary_muscles
     FROM exercises e WHERE e.id = ?`,
    [params.id],
  );
  const { data: variations } = useQuery<VariationItem>(
    `SELECT v.id, v.name, v.owner_id, v.tracking_type, v.is_active, ${variationEquipmentSql('v.id')} AS equipment,
       (SELECT COUNT(DISTINCT s.session_id) FROM sets s WHERE s.variation_id = v.id AND s.deleted_at IS NULL) AS sessions,
       (SELECT MAX(ss.local_date) FROM sets s JOIN sessions ss ON ss.id = s.session_id
        WHERE s.variation_id = v.id AND s.deleted_at IS NULL AND ss.deleted_at IS NULL) AS last_done
     FROM variations v WHERE v.exercise_id = ? AND v.deleted_at IS NULL
     ORDER BY sessions DESC, v.owner_id IS NULL, v.name COLLATE NOCASE`,
    [params.id],
  );
  const exercise = exercises[0];
  if (isLoading) return <Loading />;
  if (!exercise)
    return (
      <Screen title="Exercise">
        <Empty text="This exercise is not on this phone." />
      </Screen>
    );

  async function choose(variationId: string) {
    if (!pick.mode || !pick.target || busy) return router.push(`/library/variation/${variationId}`);
    setBusy(true);
    try {
      await applyPick(userId, pick.mode, pick.target, variationId);
      router.dismissTo((pick.back ?? '/') as Href);
    } catch (e) {
      Alert.alert('Could not add it', e instanceof Error ? e.message : 'Try again.');
      setBusy(false);
    }
  }

  // Inactive library variations stay visible here only if they have history.
  const shown = variations.filter((v) => v.is_active === 1 || v.sessions > 0);

  return (
    <Screen
      title={exercise.name}
      subtitle={
        exercise.category ? (
          <Text variant="small" tone="ink2">
            {exercise.category}
          </Text>
        ) : undefined
      }
    >
      {exercise.image_url ? (
        <Image
          source={{ uri: exercise.image_url }}
          style={{
            height: 180,
            marginTop: space.l,
            borderRadius: radius.lg,
            backgroundColor: colors.surface,
          }}
          contentFit="contain"
          accessibilityLabel={`${exercise.name} illustration`}
        />
      ) : null}
      <Section title="Muscles">
        <Text>{exercise.primary_muscles ?? 'No muscles listed'}</Text>
        {exercise.secondary_muscles ? (
          <Text tone="ink2">Also {exercise.secondary_muscles}</Text>
        ) : null}
      </Section>

      <Section
        title={pick.mode ? 'Choose a variation' : 'Variations'}
        action={
          <Button
            variant="text"
            label="+ Add variation"
            onPress={() =>
              router.push(
                `/library/new-variation?exerciseId=${exercise.id}${pickQuery(pick).replace('?', '&')}`,
              )
            }
          />
        }
      >
        {shown.map((v) => (
          <Row
            key={v.id}
            onPress={() => choose(v.id)}
            accessibilityLabel={pick.mode ? `Choose ${v.name}` : v.name}
            title={
              <View
                style={{
                  flexDirection: 'row',
                  gap: space.s,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <Text variant="bodyStrong">{v.name}</Text>
                {v.owner_id ? <Tag label="Custom" /> : null}
                {v.is_active ? null : <Tag label="Retired" kind="muted" />}
              </View>
            }
            detail={[trackingLabels[v.tracking_type], v.equipment].filter(Boolean).join(' · ')}
            right={
              <Text variant="numS" tone="ink3">
                {v.last_done ? `${formatShortDate(v.last_done).slice(5)}` : 'Never done'}
              </Text>
            }
          />
        ))}
      </Section>

      {exercise.description && !pick.mode ? (
        <Section title="How to">
          <Text tone="ink2">{exercise.description}</Text>
        </Section>
      ) : null}
      {!exercise.owner_id ? (
        <Text variant="small" tone="ink3" style={{ marginTop: space.xl }}>
          From wger.de. Licence and authors are listed on each variation.
        </Text>
      ) : null}
    </Screen>
  );
}
