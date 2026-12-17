// Gyms list (US8, FR-080). The last-used gym is the default for new sessions.
import { useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { customEquipmentNameSchema, firstError, formatShortDate } from '@lymbr/shared';
import { Button, Empty, Field, Row, Screen, Section, Text } from '@/components/ui';
import { createGym } from '@/db/gyms';
import { useUserId } from '@/features/auth/AuthProvider';
import { space } from '@/theme/tokens';

export default function Gyms() {
  const router = useRouter();
  const userId = useUserId();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { data: gyms } = useQuery<{
    id: string;
    name: string;
    equipment_configured: number;
    last_used_at: string | null;
    equipment_count: number;
  }>(
    `SELECT g.*, (SELECT COUNT(*) FROM gym_equipment ge WHERE ge.gym_id = g.id AND ge.deleted_at IS NULL) AS equipment_count
     FROM gyms g WHERE g.deleted_at IS NULL ORDER BY g.last_used_at IS NULL, g.last_used_at DESC, g.name`,
  );

  async function add() {
    const parsed = customEquipmentNameSchema.safeParse(name);
    if (!parsed.success) return setError(firstError(parsed.error).replace('equipment', 'gym'));
    try {
      const id = await createGym(userId, parsed.data);
      setName('');
      router.push(`/gyms/${id}`);
    } catch (e) {
      Alert.alert('Could not add the gym', e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <Screen title="Gyms">
      <Text tone="ink2" style={{ marginTop: space.l }}>
        Tell Lymbr what each gym has. Sessions there flag exercises that need missing equipment, and
        swaps suggest what is available.
      </Text>
      <Section title="Your gyms">
        {gyms.length === 0 ? <Empty text="No gyms yet." /> : null}
        {gyms.map((g, i) => (
          <Row
            key={g.id}
            title={g.name}
            detail={[
              g.equipment_configured
                ? `${g.equipment_count} equipment`
                : 'Equipment not set up, nothing is filtered',
              g.last_used_at ? `Last used ${formatShortDate(g.last_used_at.slice(0, 10))}` : null,
              i === 0 && g.last_used_at ? 'Default' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            right={<Text variant="bodyStrong">Edit</Text>}
            onPress={() => router.push(`/gyms/${g.id}`)}
          />
        ))}
      </Section>
      <Section title="Add a gym">
        <Field
          label="Name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError(null);
          }}
          placeholder="Gym B"
          error={error}
          maxLength={60}
        />
        <Button variant="secondary" label="Add gym" onPress={add} />
      </Section>
    </Screen>
  );
}
