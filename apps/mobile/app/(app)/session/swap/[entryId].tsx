// Today's Swap (design.md 8.3, flows.md 4): plan alternatives first, then
// other variations of the same exercise, then exercises for the same
// primary muscles; ones you have done before rank first. Tapping swaps for
// this session only. Gym-aware ranking arrives with gym profiles (US8).
import { useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatShortDate } from '@lymbr/shared';
import { Button, Empty, Loading, Row, Screen, Section, Text } from '@/components/ui';
import { swapSessionEntry } from '@/db/actions';
import { formatSet, type SetSummaryRow } from '@/features/session/format';

interface Option extends Partial<SetSummaryRow> {
  id: string;
  name: string;
  exercise_name: string;
  last_date: string | null;
}

// Latest set of a variation, for the right-hand "last result" column.
const lastSet = (col: string) => `
  LEFT JOIN (SELECT s.variation_id, s.set_type, s.weight_value, s.weight_unit, s.reps, s.reps_left, s.reps_right,
               s.duration_seconds, s.distance_m, ss.local_date AS last_date,
               ROW_NUMBER() OVER (PARTITION BY s.variation_id ORDER BY s.completed_at DESC) AS rn
             FROM sets s JOIN sessions ss ON ss.id = s.session_id
             WHERE s.deleted_at IS NULL AND ss.deleted_at IS NULL AND s.set_type <> 'warmup') ls
    ON ls.variation_id = ${col} AND ls.rn = 1`;

export default function SwapSheet() {
  const { entryId, back } = useLocalSearchParams<{ entryId: string; back?: string }>();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { data: entries, isLoading } = useQuery<{
    id: string;
    session_id: string;
    variation_id: string;
    exercise_id: string;
    plan_entry_id: string | null;
    swapped_from_variation_id: string | null;
    name: string;
  }>(
    `SELECT se.*, COALESCE(fv.name, v.name) AS name FROM session_entries se
     JOIN variations v ON v.id = se.variation_id
     LEFT JOIN variations fv ON fv.id = se.swapped_from_variation_id
     WHERE se.id = ?`,
    [entryId],
  );
  const entry = entries[0];
  const params = [entryId];

  const { data: fromPlan } = useQuery<Option>(
    `SELECT v.id, v.name, e.name AS exercise_name, ls.* FROM session_entries se
     JOIN plan_entry_alternatives a ON a.plan_entry_id = se.plan_entry_id AND a.deleted_at IS NULL
     JOIN variations v ON v.id = a.variation_id JOIN exercises e ON e.id = v.exercise_id
     ${lastSet('v.id')}
     WHERE se.id = ? AND v.id <> se.variation_id
     UNION ALL
     SELECT v.id, v.name, e.name, ls.* FROM session_entries se
     JOIN variations v ON v.id = se.swapped_from_variation_id JOIN exercises e ON e.id = v.exercise_id
     ${lastSet('v.id')}
     WHERE se.id = ?`,
    [entryId, entryId],
  );
  const { data: sameExercise } = useQuery<Option>(
    `SELECT v.id, v.name, e.name AS exercise_name, ls.* FROM session_entries se
     JOIN variations v ON v.exercise_id = se.exercise_id JOIN exercises e ON e.id = v.exercise_id
     ${lastSet('v.id')}
     WHERE se.id = ? AND v.id <> se.variation_id AND v.deleted_at IS NULL AND v.is_active = 1
     ORDER BY ls.last_date IS NULL, ls.last_date DESC, v.name COLLATE NOCASE LIMIT 30`,
    params,
  );
  const { data: sameMuscles } = useQuery<Option>(
    `SELECT v.id, v.name, e.name AS exercise_name, ls.* FROM variations v JOIN exercises e ON e.id = v.exercise_id
     ${lastSet('v.id')}
     WHERE v.deleted_at IS NULL AND v.is_active = 1 AND e.deleted_at IS NULL AND e.is_active = 1
       AND e.id <> (SELECT exercise_id FROM session_entries WHERE id = ?)
       AND EXISTS (SELECT 1 FROM exercise_muscles em WHERE em.exercise_id = e.id AND em.role = 'primary' AND em.deleted_at IS NULL
         AND em.muscle_group_id IN (SELECT em2.muscle_group_id FROM exercise_muscles em2
           WHERE em2.exercise_id = (SELECT exercise_id FROM session_entries WHERE id = ?) AND em2.role = 'primary' AND em2.deleted_at IS NULL))
     ORDER BY ls.last_date IS NULL, ls.last_date DESC, e.name COLLATE NOCASE LIMIT 25`,
    [entryId, entryId],
  );

  if (isLoading) return <Loading />;
  if (!entry)
    return (
      <Screen title="Swap">
        <Empty text="This exercise is no longer in the session." />
      </Screen>
    );

  async function swap(variationId: string) {
    if (busy) return;
    setBusy(true);
    try {
      await swapSessionEntry(entryId, variationId);
      router.back();
    } catch (e) {
      Alert.alert('Could not swap', e instanceof Error ? e.message : 'Try again.');
      setBusy(false);
    }
  }

  const seen = new Set<string>();
  const unique = (list: Option[]) =>
    list.filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)));
  const groups: [string, Option[]][] = [
    ['From your plan', unique(fromPlan)],
    ['Same exercise', unique(sameExercise)],
    ['Same muscles', unique(sameMuscles)],
  ];

  const option = (o: Option) => (
    <Row
      key={o.id}
      title={o.name}
      detail={
        o.exercise_name !== o.name
          ? o.exercise_name
          : o.last_date
            ? `Last done ${formatShortDate(o.last_date)}`
            : undefined
      }
      right={
        <Text variant="numS" tone="ink3">
          {o.last_date ? formatSet(o as SetSummaryRow) : 'Never done'}
        </Text>
      }
      onPress={() => swap(o.id)}
      accessibilityLabel={`Swap to ${o.name}`}
    />
  );

  return (
    <Screen
      title={`Swap ${entry.name}`}
      subtitle={
        <Text variant="small" tone="ink2">
          For this session only. Your plan stays as it is.
        </Text>
      }
    >
      {groups.map(([title, list]) =>
        list.length ? (
          <Section key={title} title={title}>
            {list.map(option)}
          </Section>
        ) : null,
      )}
      <Button
        variant="secondary"
        label="Search all exercises"
        onPress={() =>
          router.push(
            `/library?mode=swap&target=${entryId}&back=${encodeURIComponent(back ?? `/session/${entry.session_id}`)}` as Href,
          )
        }
        style={{ marginTop: 32 }}
      />
    </Screen>
  );
}
