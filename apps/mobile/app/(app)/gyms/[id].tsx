// Gym editor (design.md 8.11, FR-080): name, equipment checklist, custom
// equipment, and what Lymbr learned from sessions here (FR-084).
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { customEquipmentNameSchema, firstError, gymInputSchema } from '@lymbr/shared';
import { Button, Empty, Field, Loading, Screen, Section, Text } from '@/components/ui';
import { createCustomEquipment, deleteGym, saveGym } from '@/db/gyms';
import { useUserId } from '@/features/auth/AuthProvider';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

export default function GymEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { colors } = useTheme();
  const { data: gyms, isLoading } = useQuery<{ id: string; name: string }>(
    'SELECT id, name FROM gyms WHERE id = ? AND deleted_at IS NULL',
    [id],
  );
  const { data: current, isLoading: currentLoading } = useQuery<{
    equipment_id: string;
    learned: number;
  }>('SELECT equipment_id, learned FROM gym_equipment WHERE gym_id = ? AND deleted_at IS NULL', [
    id,
  ]);
  const { data: equipment } = useQuery<{ id: string; name: string; owner_id: string | null }>(
    'SELECT id, name, owner_id FROM equipment WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE',
  );

  const gym = gyms[0];
  const [form, setForm] = useState<{ name: string; ids: Set<string> } | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Fill the form once the gym has loaded (render-time state update).
  if (gym && !currentLoading && loadedFor !== gym.id) {
    setLoadedFor(gym.id);
    setForm({ name: gym.name, ids: new Set(current.map((c) => c.equipment_id)) });
  }

  if (isLoading || currentLoading || (gym && !form)) return <Loading />;
  if (!gym || !form)
    return (
      <Screen title="Gym">
        <Empty text="This gym was deleted." />
      </Screen>
    );

  const learned = current
    .filter((c) => c.learned)
    .map((c) => equipment.find((q) => q.id === c.equipment_id)?.name)
    .filter(Boolean);
  const q = search.trim().toLowerCase();
  const shown = q ? equipment.filter((e) => e.name.toLowerCase().includes(q)) : equipment;

  function toggle(equipmentId: string) {
    const ids = new Set(form!.ids);
    if (ids.has(equipmentId)) ids.delete(equipmentId);
    else ids.add(equipmentId);
    setForm({ ...form!, ids });
  }

  async function save() {
    const parsed = gymInputSchema.safeParse({ name: form!.name, equipmentIds: [...form!.ids] });
    if (!parsed.success) return setError(firstError(parsed.error));
    await saveGym(userId, id, parsed.data.name, parsed.data.equipmentIds);
    router.back();
  }

  async function addCustom() {
    const parsed = customEquipmentNameSchema.safeParse(custom);
    if (!parsed.success) return setError(firstError(parsed.error));
    const equipmentId = await createCustomEquipment(userId, parsed.data);
    setForm({ ...form!, ids: new Set([...form!.ids, equipmentId]) });
    setCustom('');
    setError(null);
  }

  return (
    <Screen
      title={form.name || 'Gym'}
      right={<Button variant="text" label="Save" onPress={save} />}
    >
      <Field
        label="Name"
        value={form.name}
        onChangeText={(name) => setForm({ ...form, name })}
        style={{ marginTop: space.l }}
        maxLength={60}
        error={error}
      />
      <Section
        title="Equipment"
        action={
          <Text variant="small" tone="ink2">
            {form.ids.size} selected
          </Text>
        }
      >
        <Field placeholder="Search equipment" value={search} onChangeText={setSearch} />
        <View style={styles.grid}>
          {shown.map((e) => {
            const on = form.ids.has(e.id);
            return (
              <Pressable
                key={e.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggle(e.id)}
                style={styles.item}
              >
                <View
                  style={[
                    styles.box,
                    { borderColor: on ? colors.ink : colors.ruleStrong },
                    on ? { backgroundColor: colors.ink } : null,
                  ]}
                >
                  {on ? (
                    <Text style={{ color: colors.bg, fontSize: 12, lineHeight: 14 }}>✓</Text>
                  ) : null}
                </View>
                <Text numberOfLines={2} style={{ flex: 1 }}>
                  {e.name}
                  {e.owner_id ? ' (yours)' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View
          style={{
            flexDirection: 'row',
            gap: space.m,
            alignItems: 'flex-start',
            marginTop: space.m,
          }}
        >
          <Field
            placeholder="Custom equipment"
            value={custom}
            onChangeText={setCustom}
            style={{ flex: 1 }}
            maxLength={60}
          />
          <Button variant="secondary" label="Add" onPress={addCustom} />
        </View>
        {learned.length > 0 ? (
          <Text variant="small" tone="ink2">
            Learned from your sessions: {learned.join(', ')}
          </Text>
        ) : null}
      </Section>
      <Button
        variant="destructive"
        label="Delete gym"
        style={{ marginTop: space.xxl }}
        onPress={() =>
          Alert.alert('Delete this gym?', 'Past sessions keep their history.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                await deleteGym(id);
                router.back();
              },
            },
          ])
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  item: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 44,
    paddingRight: space.s,
  },
  box: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
