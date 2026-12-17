// Variation progression (design.md 8.8): the chart for one variation, its
// personal bests, and the most reps done at each weight.
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatNumber, formatRecord, formatShortDate, fromKg } from '@lymbr/shared';
import { Button, Empty, Row, Screen, Section, Text } from '@/components/ui';
import { today } from '@/db/actions';
import { useProfile } from '@/features/auth/AuthProvider';
import { ProgressChart, useProgressRows } from '@/features/progress/ProgressChart';
import { recordFromRow, type PrRow } from '@/features/progress/data';
import { useTheme } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function VariationProgress() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile } = useProfile();
  const { colors } = useTheme();
  const unit = profile?.display_unit ?? 'kg';
  const date = today(profile?.timezone ?? 'UTC');
  const { data: variation } = useQuery<{ name: string; exercise_name: string }>(
    `SELECT v.name, x.name AS exercise_name FROM variations v JOIN exercises x ON x.id = v.exercise_id
     WHERE v.id = ?`,
    [id],
  );
  const { rows, prs } = useProgressRows('variation', id);
  const { data: records } = useQuery<PrRow>(
    `SELECT * FROM personal_records WHERE variation_id = ? AND superseded_at IS NULL AND deleted_at IS NULL
     ORDER BY record_type, unit_group, COALESCE(weight_kg, stack_level)`,
    [id],
  );
  const bests = records.filter((r) => r.record_type !== 'rep_at_weight');
  const repsAt = records.filter((r) => r.record_type === 'rep_at_weight');
  const weightText = (r: PrRow) =>
    r.unit_group === 'stack'
      ? `Stack ${formatNumber(r.stack_level ?? 0)}`
      : `${formatNumber(fromKg(r.weight_kg ?? 0, unit), 1)} ${unit}`;

  return (
    <Screen
      title={variation[0]?.name ?? 'Variation'}
      subtitle={
        variation[0] ? (
          <Text variant="small" tone="ink2">
            {variation[0].exercise_name}
          </Text>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <Empty text="No sets logged for this variation yet." />
      ) : (
        <ProgressChart rows={rows} prs={prs} unit={unit} today={date} single />
      )}

      <Section title="Personal bests">
        {bests.length === 0 ? <Empty text="Bests appear after your first working set." /> : null}
        {bests.map((r) => (
          <Row
            key={r.id}
            title={formatRecord(recordFromRow(r), unit)}
            right={formatShortDate(r.achieved_on)}
            onPress={() => router.push(`/day/${r.achieved_on}`)}
          />
        ))}
      </Section>

      {repsAt.length > 0 ? (
        <Section title="Reps at weight">
          <View style={[styles.head, { borderBottomColor: colors.ink }]}>
            <Text variant="label" tone="ink2" style={{ flex: 1 }}>
              Weight
            </Text>
            <Text variant="label" tone="ink2" style={styles.reps}>
              Best reps
            </Text>
            <Text variant="label" tone="ink2" style={styles.date}>
              Date
            </Text>
          </View>
          {repsAt.map((r) => (
            <View key={r.id} style={[styles.row, { borderBottomColor: colors.rule }]}>
              <Text variant="numM" style={{ flex: 1 }}>
                {weightText(r)}
              </Text>
              <Text variant="numM" style={styles.reps}>
                {r.reps ?? '–'}
              </Text>
              <Text variant="numS" tone="ink2" style={styles.date}>
                {formatShortDate(r.achieved_on)}
              </Text>
            </View>
          ))}
        </Section>
      ) : null}

      <View style={{ marginTop: space.xl, alignItems: 'flex-start' }}>
        <Button
          variant="text"
          label="Variation details"
          onPress={() => router.push(`/library/variation/${id}`)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', paddingBottom: space.xs, borderBottomWidth: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reps: { width: 88, textAlign: 'right' },
  date: { width: 80, textAlign: 'right' },
});
