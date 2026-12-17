// Fully custom exercise (US2 scenario 5): needs at least one primary muscle.
import { useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { customExerciseInputSchema, firstError } from '@lymbr/shared';
import { Button, Field, Screen, Section, Text } from '@/components/ui';
import { createCustomExercise } from '@/db/actions';
import { useUserId } from '@/features/auth/AuthProvider';
import { applyPick, type PickParams } from '@/features/library/pick';
import {
  MusclePicker,
  VariationFields,
  emptyVariation,
  type VariationDraft,
} from '@/features/library/VariationFields';
import { space } from '@/theme/tokens';

export default function NewExercise() {
  const router = useRouter();
  const userId = useUserId();
  const params = useLocalSearchParams<PickParams & { mode?: string }>();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [primary, setPrimary] = useState<number[]>([]);
  const [secondary, setSecondary] = useState<number[]>([]);
  const [variation, setVariation] = useState<VariationDraft>(emptyVariation);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const input = {
      name,
      category: category.trim() || null,
      primaryMuscleIds: primary,
      secondaryMuscleIds: secondary,
      variation: { ...variation, name: variation.name.trim() || name },
    };
    const parsed = customExerciseInputSchema.safeParse(input);
    if (!parsed.success) return setError(firstError(parsed.error));
    setBusy(true);
    try {
      const { exerciseId, variationId } = await createCustomExercise(userId, parsed.data);
      if (params.mode && params.target) {
        await applyPick(
          userId,
          params.mode as NonNullable<PickParams['mode']>,
          params.target,
          variationId,
        );
        router.dismissTo((params.back ?? '/') as Href);
      } else {
        router.replace(`/library/exercise/${exerciseId}`);
      }
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
      setBusy(false);
    }
  }

  return (
    <Screen
      title="New exercise"
      footer={<Button label="Save exercise" onPress={save} loading={busy} />}
    >
      <Field
        label="Exercise name"
        value={name}
        onChangeText={setName}
        placeholder="Chest press"
        style={{ marginTop: space.l }}
      />
      <Field
        label="Category (optional)"
        value={category}
        onChangeText={setCategory}
        placeholder="Chest"
      />
      <MusclePicker
        title="Muscles"
        primary={primary}
        secondary={secondary}
        onChange={(p, s) => {
          setPrimary(p);
          setSecondary(s);
        }}
        error={error === 'Choose at least one primary muscle.' ? error : null}
      />
      <Section title="First variation">
        <VariationFields
          value={variation}
          onChange={setVariation}
          nameLabel="Variation name (optional)"
        />
      </Section>
      {error && error !== 'Choose at least one primary muscle.' ? (
        <Text tone="danger" style={{ marginTop: space.l }}>
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}
