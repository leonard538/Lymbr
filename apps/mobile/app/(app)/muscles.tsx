// This week's muscles and recovery (US9, FR-071–074, design.md 8.9). Sets per
// muscle against the user's guide range, a recovery estimate with its reasons,
// and how the user feels. A guide, never medical advice.
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  DEFAULT_GUIDE,
  formatRecovery,
  formatSets,
  formatShortDate,
  isRecovered,
  localDate,
} from '@lymbr/shared';
import { BodyMap, HeatLegend } from '@/components/BodyMap';
import { Sheet } from '@/components/Sheet';
import { Button, Hairline, Screen, Section, Segmented, Text } from '@/components/ui';
import { today } from '@/db/actions';
import { saveMuscleInput, saveReadiness } from '@/db/wellness';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { useRecovery, useWeekMuscles } from '@/features/progress/data';
import { useTheme } from '@/theme/theme';
import { space } from '@/theme/tokens';

const SORENESS = [
  { value: 0, label: 'None' },
  { value: 1, label: 'Mild' },
  { value: 2, label: 'Sore' },
  { value: 3, label: 'Very' },
];

export default function Muscles() {
  const userId = useUserId();
  const { profile } = useProfile();
  const { colors } = useTheme();
  const tz = profile?.timezone ?? 'UTC';
  const date = today(tz);
  const min = profile?.volume_guide_min ?? DEFAULT_GUIDE.min;
  const max = profile?.volume_guide_max ?? DEFAULT_GUIDE.max;
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));
  const week = useWeekMuscles(date, profile?.week_start ?? 1, min, max);
  const recovery = useRecovery(date, now);
  const [selected, setSelected] = useState<number | null>(null);
  const [soreOpen, setSoreOpen] = useState(false);

  const { data: todays } = useQuery<{ readiness: number }>(
    `SELECT readiness FROM recovery_inputs WHERE deleted_at IS NULL AND readiness IS NOT NULL
       AND substr(recorded_at, 1, 10) >= ? ORDER BY recorded_at DESC LIMIT 1`,
    [date],
  );
  const { data: soreToday } = useQuery<{ muscle_group_id: number; soreness: number | null }>(
    `SELECT ms.muscle_group_id, ms.soreness FROM muscle_soreness ms
     JOIN recovery_inputs ri ON ri.id = ms.recovery_input_id
     WHERE ms.deleted_at IS NULL AND ri.deleted_at IS NULL AND ms.soreness IS NOT NULL
       AND substr(ri.recorded_at, 1, 10) >= ?
     ORDER BY ri.recorded_at`,
    [date],
  );
  const soreNow = new Map<number, number>();
  for (const s of soreToday) soreNow.set(Number(s.muscle_group_id), s.soreness ?? 0);

  const selectedGroup = selected !== null ? week.groups.get(selected) : undefined;
  const selectedEstimate = selected !== null ? recovery.get(selected) : undefined;

  async function mark(override: 'recovered' | 'not_recovered') {
    if (selected === null) return;
    try {
      await saveMuscleInput(userId, selected, { soreness: null, override });
      setSelected(null);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <Screen
      title="This week’s muscles"
      subtitle={
        <Text variant="small" tone="ink2">
          {formatShortDate(week.from)} – {formatShortDate(week.to)}
        </Text>
      }
    >
      <BodyMap
        steps={week.steps}
        selected={selectedGroup?.slug ?? null}
        onSelect={(slug) => {
          const g = [...week.groups.values()].find((x) => x.slug === slug);
          if (g) setSelected(g.id);
        }}
        accessibilityLabel="Muscle map. Tap a muscle for its recovery"
      />
      <HeatLegend min={min} max={max} />

      <View style={[styles.tableHead, { borderBottomColor: colors.ink }]}>
        <Text variant="label" tone="ink2" style={styles.colName}>
          Muscle
        </Text>
        <Text variant="label" tone="ink2" style={styles.colNum}>
          Sets
        </Text>
        <Text variant="label" tone="ink2" style={styles.colGuide}>
          Guide
        </Text>
        <Text variant="label" tone="ink2" style={styles.colRecovery}>
          Recovery
        </Text>
      </View>
      {week.stats.map((s) => {
        const g = week.groups.get(s.muscleGroupId);
        const est = recovery.get(s.muscleGroupId);
        const ready = isRecovered(est);
        return (
          <Pressable
            key={s.muscleGroupId}
            accessibilityRole="button"
            accessibilityLabel={`${g?.name}. ${formatSets(s.sets)} sets, guide ${min} to ${max}. Recovery ${formatRecovery(est)}`}
            onPress={() => setSelected(s.muscleGroupId)}
            style={({ pressed }) => [
              styles.tableRow,
              { borderBottomColor: colors.rule },
              pressed ? { backgroundColor: colors.accentWash } : null,
            ]}
          >
            <Text style={styles.colName}>{g?.name ?? 'Muscle'}</Text>
            <Text variant="numM" style={styles.colNum}>
              {formatSets(s.sets)}
            </Text>
            <Text variant="numS" tone="ink3" style={styles.colGuide}>
              {min}–{max}
            </Text>
            <Text
              variant="small"
              tone={est ? (ready ? 'ink' : 'warn') : 'ink3'}
              style={styles.colRecovery}
            >
              {formatRecovery(est)}
            </Text>
          </Pressable>
        );
      })}

      <Section title="How do you feel?">
        <Text variant="small" tone="ink2" style={{ marginBottom: space.s }}>
          Readiness today (1 = drained, 5 = great)
        </Text>
        <Segmented
          options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
          value={todays[0]?.readiness ?? null}
          onChange={(n) => void saveReadiness(userId, n, date)}
          accessibilityLabel="Readiness"
        />
        <View style={styles.soreRow}>
          <View style={{ flex: 1 }}>
            <Text>Sore muscles</Text>
            <Text variant="small" tone="ink2">
              {soreNow.size
                ? [...soreNow.entries()]
                    .filter(([, v]) => v > 0)
                    .map(([id, v]) => `${week.groups.get(id)?.name} ${v}`)
                    .join(' · ') || 'None today'
                : 'None today'}
            </Text>
          </View>
          <Button
            variant="text"
            label={soreNow.size ? 'Edit' : 'Add'}
            onPress={() => setSoreOpen(true)}
          />
        </View>
        <Hairline />
        <Text variant="small" tone="ink3" style={{ marginTop: space.l }}>
          Recovery times are a guide based on volume and how you feel. Not medical advice.
        </Text>
      </Section>

      <Sheet
        visible={selected !== null}
        title={selectedGroup?.name ?? 'Muscle'}
        onClose={() => setSelected(null)}
      >
        <Text variant="h2">{formatRecovery(selectedEstimate)}</Text>
        {selectedEstimate ? (
          <>
            <Text variant="small" tone="ink2" style={{ marginTop: space.xs }}>
              Last trained{' '}
              {formatShortDate(localDate(new Date(selectedEstimate.lastTrainedAt), tz))} · window{' '}
              {selectedEstimate.windowHours} h
            </Text>
            <View style={{ marginTop: space.m }}>
              {selectedEstimate.reasons.map((r) => (
                <Text key={r} variant="small">
                  {r}
                </Text>
              ))}
            </View>
          </>
        ) : (
          <Text variant="small" tone="ink2" style={{ marginTop: space.xs }}>
            Not trained in the last 10 days.
          </Text>
        )}
        {selected !== null ? (
          <View style={{ marginTop: space.l }}>
            <Text variant="label" tone="ink2" style={{ marginBottom: space.s }}>
              Soreness now
            </Text>
            <Segmented
              options={SORENESS}
              value={soreNow.get(selected) ?? null}
              onChange={(v) =>
                void saveMuscleInput(userId, selected, { soreness: v, override: null })
              }
              accessibilityLabel="Soreness"
            />
          </View>
        ) : null}
        {selectedEstimate ? (
          <View style={{ flexDirection: 'row', gap: space.xl, marginTop: space.l }}>
            <Button variant="text" label="Mark as recovered" onPress={() => mark('recovered')} />
            <Button
              variant="text"
              label="Mark as not recovered"
              onPress={() => mark('not_recovered')}
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={soreOpen} title="Sore muscles" onClose={() => setSoreOpen(false)}>
        <Text variant="small" tone="ink2" style={{ marginBottom: space.m }}>
          Soreness after a session adds recovery time to that muscle.
        </Text>
        {[...week.groups.values()].map((g) => (
          <View key={g.id} style={{ marginBottom: space.m }}>
            <Text style={{ marginBottom: space.xs }}>{g.name}</Text>
            <Segmented
              options={SORENESS}
              value={soreNow.get(g.id) ?? null}
              onChange={(v) => void saveMuscleInput(userId, g.id, { soreness: v, override: null })}
              accessibilityLabel={`${g.name} soreness`}
            />
          </View>
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tableHead: {
    flexDirection: 'row',
    marginTop: space.xl,
    paddingBottom: space.xs,
    borderBottomWidth: 1,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  colName: { flex: 1 },
  colNum: { width: 48, textAlign: 'right' },
  colGuide: { width: 64, textAlign: 'right' },
  colRecovery: { width: 112, textAlign: 'right' },
  soreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.l,
    paddingBottom: space.s,
  },
});
