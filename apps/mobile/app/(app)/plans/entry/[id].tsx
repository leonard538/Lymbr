// One plan entry (FR-021): preferred variation, alternatives in order,
// target sets, rep range and notes.
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { firstError, parseNumberInput, planEntryInputSchema } from '@lymbr/shared';
import { Button, Empty, Field, Loading, Row, Screen, Section, Text } from '@/components/ui';
import { removeAlternative, removePlanEntry, updatePlanEntry } from '@/db/actions';
import { space } from '@/theme/tokens';

interface EntryDetail {
  id: string;
  plan_id: string;
  exercise_id: string;
  variation_name: string;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  notes: string | null;
}

export default function PlanEntryEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, isLoading } = useQuery<EntryDetail>(
    `SELECT pe.*, v.name AS variation_name FROM plan_entries pe JOIN variations v ON v.id = pe.preferred_variation_id
     WHERE pe.id = ? AND pe.deleted_at IS NULL`,
    [id],
  );
  const { data: alternatives } = useQuery<{ id: string; name: string; exercise_name: string }>(
    `SELECT a.id, v.name, e.name AS exercise_name FROM plan_entry_alternatives a
     JOIN variations v ON v.id = a.variation_id JOIN exercises e ON e.id = v.exercise_id
     WHERE a.plan_entry_id = ? AND a.deleted_at IS NULL ORDER BY a.position`,
    [id],
  );
  const entry = data[0];
  const [sets, setSets] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [notes, setNotes] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fill the form once, when the entry first loads.
  if (entry && !loaded) {
    setSets(entry.target_sets?.toString() ?? '');
    setMin(entry.target_reps_min?.toString() ?? '');
    setMax(entry.target_reps_max?.toString() ?? '');
    setNotes(entry.notes ?? '');
    setLoaded(true);
  }

  if (isLoading || (entry && !loaded)) return <Loading />;
  if (!entry)
    return (
      <Screen title="Exercise">
        <Empty text="This exercise was removed from the plan." />
      </Screen>
    );

  const back = encodeURIComponent(`/plans/entry/${id}`);

  async function save() {
    const parsed = planEntryInputSchema.safeParse({
      targetSets: parseNumberInput(sets),
      targetRepsMin: parseNumberInput(min),
      targetRepsMax: parseNumberInput(max),
      notes: notes.trim() || null,
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    await updatePlanEntry(id, parsed.data);
    router.back();
  }

  return (
    <Screen
      title={entry.variation_name}
      right={<Button variant="text" label="Save" onPress={save} />}
    >
      <Section title="Preferred variation">
        <Row
          title={entry.variation_name}
          right={<Text variant="bodyStrong">Change</Text>}
          onPress={() =>
            router.push(
              `/library/exercise/${entry.exercise_id}?mode=plan-preferred&target=${id}&back=${back}`,
            )
          }
        />
      </Section>
      <Section title="Target">
        <View style={{ flexDirection: 'row', gap: space.m }}>
          <Field
            label="Sets"
            value={sets}
            onChangeText={setSets}
            keyboardType="number-pad"
            mono
            style={{ flex: 1 }}
          />
          <Field
            label="Reps from"
            value={min}
            onChangeText={setMin}
            keyboardType="number-pad"
            mono
            style={{ flex: 1 }}
          />
          <Field
            label="Reps to"
            value={max}
            onChangeText={setMax}
            keyboardType="number-pad"
            mono
            style={{ flex: 1 }}
          />
        </View>
        {error ? <Text tone="danger">{error}</Text> : null}
      </Section>
      <Section title="Alternatives">
        <Text variant="small" tone="ink3" style={{ marginBottom: space.s }}>
          Offered first when you swap during a session. Any exercise with similar muscles works.
        </Text>
        {alternatives.map((a) => (
          <Row
            key={a.id}
            title={a.name}
            detail={a.exercise_name !== a.name ? a.exercise_name : undefined}
            right={<Button variant="text" label="Remove" onPress={() => removeAlternative(a.id)} />}
          />
        ))}
        <Button
          variant="text"
          label="+ Add alternative"
          onPress={() => router.push(`/library?mode=plan-alt&target=${id}&back=${back}`)}
        />
      </Section>
      <Section title="Notes">
        <Field value={notes} onChangeText={setNotes} multiline accessibilityLabel="Notes" />
      </Section>
      <Button
        variant="destructive"
        label="Remove from plan"
        onPress={() =>
          Alert.alert('Remove this exercise from the plan?', 'Past sessions keep it.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Remove',
              style: 'destructive',
              onPress: async () => {
                await removePlanEntry(id);
                router.back();
              },
            },
          ])
        }
      />
    </Screen>
  );
}
