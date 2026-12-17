// A variation with its own history (FR-013, rules.md principle 2): every
// session it was done in, newest first. Other variations never mix in.
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatShortDate } from '@lymbr/shared';
import { Empty, Loading, Row, Screen, Section, Tag, Text } from '@/components/ui';
import { trackingLabels, variationEquipmentSql } from '@/features/library/queries';
import { formatSetSummary, type SetSummaryRow } from '@/features/session/format';
import { space } from '@/theme/tokens';

interface VariationDetail {
  id: string;
  name: string;
  exercise_id: string;
  exercise_name: string;
  owner_id: string | null;
  tracking_type: string;
  default_unit: string | null;
  uses_bodyweight: number;
  is_assisted: number;
  is_unilateral: number;
  equipment: string | null;
  license_name: string | null;
  license_author: string | null;
  override_muscles: string | null;
}

interface HistoryRow extends SetSummaryRow {
  session_id: string;
  local_date: string;
  plan_name_snapshot: string | null;
}

export default function VariationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data: rows, isLoading } = useQuery<VariationDetail>(
    `SELECT v.*, e.name AS exercise_name, ${variationEquipmentSql('v.id')} AS equipment,
       (SELECT group_concat(mg.name, ', ') FROM variation_muscles vm JOIN muscle_groups mg ON mg.id = vm.muscle_group_id
        WHERE vm.variation_id = v.id AND vm.deleted_at IS NULL) AS override_muscles
     FROM variations v JOIN exercises e ON e.id = v.exercise_id WHERE v.id = ?`,
    [id],
  );
  const { data: history } = useQuery<HistoryRow>(
    `SELECT s.*, ss.local_date, ss.plan_name_snapshot FROM sets s
     JOIN sessions ss ON ss.id = s.session_id
     WHERE s.variation_id = ? AND s.deleted_at IS NULL AND ss.deleted_at IS NULL
     ORDER BY ss.started_at DESC, s.position LIMIT 300`,
    [id],
  );
  const v = rows[0];
  if (isLoading) return <Loading />;
  if (!v)
    return (
      <Screen title="Variation">
        <Empty text="This variation is not on this phone." />
      </Screen>
    );

  const bySession = new Map<string, HistoryRow[]>();
  for (const h of history) bySession.set(h.session_id, [...(bySession.get(h.session_id) ?? []), h]);
  const flags = [
    v.uses_bodyweight ? 'Bodyweight' : null,
    v.is_assisted ? 'Assisted' : null,
    v.is_unilateral ? 'One side at a time' : null,
  ].filter(Boolean);

  return (
    <Screen
      title={v.name}
      subtitle={
        <Text
          variant="small"
          tone="ink2"
          onPress={() => router.push(`/library/exercise/${v.exercise_id}`)}
        >
          {v.exercise_name}
        </Text>
      }
    >
      <Section title="Details">
        <Text>
          {trackingLabels[v.tracking_type]}
          {v.default_unit
            ? ` · default ${v.default_unit === 'stack' ? 'stack level' : v.default_unit}`
            : ''}
        </Text>
        {v.equipment ? <Text tone="ink2">{v.equipment}</Text> : null}
        {flags.length ? <Text tone="ink2">{flags.join(' · ')}</Text> : null}
        {v.override_muscles ? <Text tone="ink2">Muscles: {v.override_muscles}</Text> : null}
        {v.owner_id ? (
          <View style={{ marginTop: space.s }}>
            <Tag label="Custom" />
          </View>
        ) : null}
      </Section>
      <Section title="History">
        {bySession.size === 0 ? (
          <Empty text="Not done yet. Its history starts with the first set you log." />
        ) : null}
        {[...bySession.values()].map((sets) => (
          <Row
            key={sets[0]!.session_id}
            title={<Text variant="numM">{formatShortDate(sets[0]!.local_date)}</Text>}
            detail={
              <Text variant="numS" tone="ink2">
                {formatSetSummary(sets)}
              </Text>
            }
            right={sets[0]!.plan_name_snapshot ?? undefined}
            onPress={() => router.push(`/session/${sets[0]!.session_id}`)}
          />
        ))}
      </Section>
      {v.license_name ? (
        <Text variant="small" tone="ink3" style={{ marginTop: space.xl }}>
          From wger.de · {v.license_name}
          {v.license_author ? ` · ${v.license_author}` : ''}
        </Text>
      ) : null}
    </Screen>
  );
}
