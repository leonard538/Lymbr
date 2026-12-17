// Progress (design.md 8.7): this week's muscles, the exercises you've
// trained, and the body-weight trend. All local, so it works offline.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  addDays,
  bodyWeightSeries,
  DEFAULT_GUIDE,
  formatNumber,
  formatSets,
  formatShortDate,
  seriesChange,
} from '@lymbr/shared';
import { BodyMap } from '@/components/BodyMap';
import { LineChart } from '@/components/LineChart';
import { Button, Empty, Field, Row, Screen, Section, Text } from '@/components/ui';
import { today } from '@/db/actions';
import { useProfile } from '@/features/auth/AuthProvider';
import { useWeekMuscles } from '@/features/progress/data';
import { space } from '@/theme/tokens';

interface ExerciseItem {
  id: string;
  name: string;
  variations: number;
  last_date: string;
}

export default function Progress() {
  const router = useRouter();
  const { profile } = useProfile();
  const tz = profile?.timezone ?? 'UTC';
  const unit = profile?.display_unit ?? 'kg';
  const date = today(tz);
  const [query, setQuery] = useState('');
  const week = useWeekMuscles(
    date,
    profile?.week_start ?? 1,
    profile?.volume_guide_min ?? DEFAULT_GUIDE.min,
    profile?.volume_guide_max ?? DEFAULT_GUIDE.max,
  );
  const { data: exercises } = useQuery<ExerciseItem>(
    `SELECT x.id, x.name, COUNT(DISTINCT t.variation_id) AS variations, MAX(ss.local_date) AS last_date
     FROM sets t
     JOIN sessions ss ON ss.id = t.session_id
     JOIN variations v ON v.id = t.variation_id
     JOIN exercises x ON x.id = v.exercise_id
     WHERE t.deleted_at IS NULL AND ss.deleted_at IS NULL
     GROUP BY x.id, x.name ORDER BY last_date DESC, x.name COLLATE NOCASE`,
  );
  const { data: metrics } = useQuery<{
    measured_on: string;
    weight_kg: number | null;
    created_at: string;
  }>(
    `SELECT measured_on, weight_kg, created_at FROM body_metrics
     WHERE deleted_at IS NULL AND weight_kg IS NOT NULL AND measured_on >= ?`,
    [addDays(date, -365)],
  );

  const trained = week.stats.filter((s) => s.sets > 0).slice(0, 6);
  const q = query.trim().toLowerCase();
  const shown = q ? exercises.filter((e) => e.name.toLowerCase().includes(q)) : exercises;
  const threeMonths = addDays(date, -90);
  const weights = bodyWeightSeries(
    metrics.map((m) => ({
      measuredOn: m.measured_on,
      weightKg: m.weight_kg,
      createdAt: m.created_at,
    })),
    'year',
    date,
    unit,
  ).filter((p) => p.date >= threeMonths);
  const latest = weights[weights.length - 1];
  const change = seriesChange(weights);

  return (
    <Screen title="Progress" back={false}>
      <Section
        title="This week’s muscles"
        action={<Button variant="text" label="See all" onPress={() => router.push('/muscles')} />}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="This week’s muscles. Open details"
          onPress={() => router.push('/muscles')}
        >
          <BodyMap
            steps={week.steps}
            accessibilityLabel={
              trained.length
                ? `Trained this week: ${trained
                    .map(
                      (s) => `${week.groups.get(s.muscleGroupId)?.name} ${formatSets(s.sets)} sets`,
                    )
                    .join(', ')}`
                : 'Nothing trained this week'
            }
          />
        </Pressable>
        <Text variant="small" tone="ink2" style={{ marginTop: space.s }}>
          {trained.length
            ? trained
                .map(
                  (s) =>
                    `${week.groups.get(s.muscleGroupId)?.name ?? 'Muscle'} ${formatSets(s.sets)}`,
                )
                .join('   ')
            : 'Nothing trained yet this week.'}
        </Text>
      </Section>

      <Section title="Exercises">
        {exercises.length > 0 ? (
          <Field
            placeholder="Search exercises"
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Search exercises"
            autoCorrect={false}
            style={{ marginBottom: space.s }}
          />
        ) : null}
        {exercises.length === 0 ? (
          <Empty text="Exercises you log show up here with their progress." />
        ) : shown.length === 0 ? (
          <Empty text="No exercise matches." />
        ) : null}
        {shown.map((e) => (
          <Row
            key={e.id}
            title={e.name}
            detail={`${e.variations} ${e.variations === 1 ? 'variation' : 'variations'}`}
            right={formatShortDate(e.last_date)}
            onPress={() => router.push(`/progress/exercise/${e.id}`)}
          />
        ))}
      </Section>

      <Section
        title="Body weight"
        action={
          latest ? (
            <Text variant="numS" tone="ink2">
              {formatNumber(latest.value, 1)} {unit}
              {change !== null
                ? `  ${change > 0 ? '+' : change < 0 ? '−' : ''}${formatNumber(Math.abs(change), 1)}`
                : ''}
            </Text>
          ) : undefined
        }
      >
        {weights.length === 0 ? (
          <Empty
            text="No weight logged in the last 3 months."
            action={
              <Button variant="text" label="Log weight" onPress={() => router.push('/body')} />
            }
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Body weight. Open details"
            onPress={() => router.push('/body')}
          >
            <View pointerEvents="none">
              <LineChart
                series={[{ key: 'w', label: 'Weight', points: weights }]}
                height={110}
                labels={false}
                accessibilityLabel={`Body weight over 3 months, latest ${formatNumber(latest!.value, 1)} ${unit}`}
              />
            </View>
          </Pressable>
        )}
      </Section>
    </Screen>
  );
}
