// Custom variation under an exercise (US2 scenario 3): own equipment,
// optional muscle override and default unit, its own history.
import { useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { customVariationInputSchema, firstError } from '@lymbr/shared';
import { Button, Screen, Text } from '@/components/ui';
import { createCustomVariation } from '@/db/actions';
import { useUserId } from '@/features/auth/AuthProvider';
import { applyPick, type PickParams } from '@/features/library/pick';
import {
  MusclePicker,
  VariationFields,
  emptyVariation,
  type VariationDraft,
} from '@/features/library/VariationFields';
import { space } from '@/theme/tokens';

export default function NewVariation() {
  const router = useRouter();
  const userId = useUserId();
  const params = useLocalSearchParams<{ exerciseId: string } & PickParams & { mode?: string }>();
  const { data } = useQuery<{ name: string }>('SELECT name FROM exercises WHERE id = ?', [
    params.exerciseId,
  ]);
  const [variation, setVariation] = useState<VariationDraft>(emptyVariation);
  const [primary, setPrimary] = useState<number[]>([]);
  const [secondary, setSecondary] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = customVariationInputSchema.safeParse({
      ...variation,
      primaryMuscleIds: primary,
      secondaryMuscleIds: secondary,
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    setBusy(true);
    try {
      const variationId = await createCustomVariation(userId, params.exerciseId, parsed.data);
      if (params.mode && params.target) {
        await applyPick(
          userId,
          params.mode as NonNullable<PickParams['mode']>,
          params.target,
          variationId,
        );
        router.dismissTo((params.back ?? '/') as Href);
      } else {
        router.back();
      }
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
      setBusy(false);
    }
  }

  return (
    <Screen
      title="New variation"
      subtitle={
        <Text variant="small" tone="ink2">
          {data[0]?.name ?? ''}
        </Text>
      }
      footer={<Button label="Save variation" onPress={save} loading={busy} />}
    >
      <Text tone="ink2" style={{ marginVertical: space.l }}>
        A variation keeps its own weights and history, e.g. “Hammer Strength Chest Press”.
      </Text>
      <VariationFields
        value={variation}
        onChange={setVariation}
        nameLabel="Variation name"
        nameError={error}
      />
      <MusclePicker
        title="Muscles (optional, overrides the exercise)"
        primary={primary}
        secondary={secondary}
        onChange={(p, s) => {
          setPrimary(p);
          setSecondary(s);
        }}
      />
    </Screen>
  );
}
