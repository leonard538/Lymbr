// Library search (US2 scenarios 1 and 4, FR-015): name, muscle and equipment
// filters, all from the local database, so it works offline.
import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, Field, Row, Screen, Tag, Text } from '@/components/ui';
import { pickQuery, pickTitles, type PickParams } from '@/features/library/pick';
import {
  exerciseEquipmentSql,
  listText,
  musclesSql,
  useEquipment,
  useMuscleGroups,
} from '@/features/library/queries';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

interface Result {
  id: string;
  name: string;
  owner_id: string | null;
  image_url: string | null;
  primary_muscles: string | null;
  secondary_muscles: string | null;
  equipment: string | null;
  variation_count: number;
}

export default function Library() {
  const router = useRouter();
  const params = useLocalSearchParams<PickParams & { mode?: string }>();
  const pick: PickParams = {
    mode: params.mode as PickParams['mode'],
    target: params.target,
    back: params.back,
  };
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [equipmentId, setEquipmentId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'muscle' | 'equipment' | null>(null);
  const muscles = useMuscleGroups();
  const equipment = useEquipment();

  const like = `%${text.trim()}%`;
  const { data: results, isLoading } = useQuery<Result>(
    `SELECT e.id, e.name, e.owner_id, e.image_url,
       ${musclesSql('e.id', 'primary')} AS primary_muscles,
       ${musclesSql('e.id', 'secondary')} AS secondary_muscles,
       ${exerciseEquipmentSql('e.id')} AS equipment,
       (SELECT COUNT(*) FROM variations v WHERE v.exercise_id = e.id AND v.deleted_at IS NULL AND v.is_active = 1) AS variation_count
     FROM exercises e
     WHERE e.deleted_at IS NULL AND e.is_active = 1
       AND (? = '' OR e.name LIKE ? OR EXISTS (
             SELECT 1 FROM variations v WHERE v.exercise_id = e.id AND v.deleted_at IS NULL AND v.is_active = 1 AND v.name LIKE ?))
       AND (? = '' OR EXISTS (
             SELECT 1 FROM exercise_muscles em WHERE em.exercise_id = e.id AND em.deleted_at IS NULL AND em.muscle_group_id = ?))
       AND (? = '' OR EXISTS (
             SELECT 1 FROM variations v JOIN variation_equipment ve ON ve.variation_id = v.id
             WHERE v.exercise_id = e.id AND v.deleted_at IS NULL AND ve.deleted_at IS NULL AND ve.equipment_id = ?))
     ORDER BY e.owner_id IS NULL, (e.name LIKE ?) DESC, e.name COLLATE NOCASE
     LIMIT 80`,
    [
      text.trim(),
      like,
      like,
      muscle ?? '',
      muscle ?? '',
      equipmentId ?? '',
      equipmentId ?? '',
      `${text.trim()}%`,
    ],
  );

  const muscleName = muscles.find((m) => m.id === muscle)?.name;
  const equipmentName = equipment.find((q) => q.id === equipmentId)?.name;

  return (
    <Screen
      title={pick.mode ? pickTitles[pick.mode] : 'Exercise library'}
      right={
        <Button
          variant="text"
          label="New"
          onPress={() => router.push(`/library/new-exercise${pickQuery(pick)}`)}
          accessibilityLabel="New custom exercise"
        />
      }
    >
      <Field
        value={text}
        onChangeText={setText}
        placeholder="Search by name"
        accessibilityLabel="Search exercises"
        autoCorrect={false}
        style={{ marginTop: space.l, marginBottom: space.s }}
      />
      <View style={{ flexDirection: 'row', gap: space.l }}>
        <Button
          variant="text"
          label={`Muscle: ${muscleName ?? 'Any'}`}
          onPress={() => setSheet('muscle')}
        />
        <Button
          variant="text"
          label={`Equipment: ${equipmentName ?? 'Any'}`}
          onPress={() => setSheet('equipment')}
        />
      </View>

      {!isLoading && results.length === 0 ? (
        <Empty
          text={
            text || muscle || equipmentId
              ? 'Nothing matches. Try fewer filters, or add your own.'
              : 'The library is still downloading. It works offline once it has synced.'
          }
          action={
            <Button
              variant="secondary"
              label="Add a custom exercise"
              onPress={() => router.push(`/library/new-exercise${pickQuery(pick)}`)}
            />
          }
        />
      ) : null}

      {results.map((r) => (
        <Row
          key={r.id}
          onPress={() => router.push(`/library/exercise/${r.id}${pickQuery(pick)}`)}
          accessibilityLabel={r.name}
          title={
            <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
              <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                {r.name}
              </Text>
              {r.owner_id ? <Tag label="Custom" /> : null}
            </View>
          }
          detail={
            <View>
              {r.primary_muscles ? (
                <Text variant="small" tone="ink2">
                  {r.primary_muscles}
                  {r.secondary_muscles ? ` · also ${r.secondary_muscles}` : ''}
                </Text>
              ) : null}
              {r.equipment ? (
                <Text variant="small" tone="ink3">
                  {listText(r.equipment)}
                </Text>
              ) : null}
              <Text variant="small" tone="ink3">
                {r.variation_count} {r.variation_count === 1 ? 'variation' : 'variations'}
              </Text>
            </View>
          }
          right={
            r.image_url ? (
              <Image
                source={{ uri: r.image_url }}
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: radius.sm,
                  backgroundColor: colors.surface,
                }}
                contentFit="contain"
                accessibilityIgnoresInvertColors
              />
            ) : undefined
          }
        />
      ))}
      <Text variant="small" tone="ink3" style={{ marginTop: space.xl }}>
        Exercise data and images from wger.de, shared under Creative Commons licences.
      </Text>

      <Sheet visible={sheet === 'muscle'} title="Muscle" onClose={() => setSheet(null)}>
        <Row
          title="Any muscle"
          selected={muscle === null}
          onPress={() => {
            setMuscle(null);
            setSheet(null);
          }}
        />
        {muscles.map((m) => (
          <Row
            key={m.id}
            title={m.name}
            selected={muscle === m.id}
            onPress={() => {
              setMuscle(m.id);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'equipment'} title="Equipment" onClose={() => setSheet(null)}>
        <Row
          title="Any equipment"
          selected={equipmentId === null}
          onPress={() => {
            setEquipmentId(null);
            setSheet(null);
          }}
        />
        {equipment.map((q) => (
          <Row
            key={q.id}
            title={q.name}
            selected={equipmentId === q.id}
            onPress={() => {
              setEquipmentId(q.id);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}
