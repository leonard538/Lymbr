// Today's Swap (design.md 8.3, flows.md 4, FR-083): plan alternatives first,
// then other variations of the same exercise available at this gym, then
// exercises for the same primary muscles available here; ones you have done
// before rank first. Tapping swaps for this session only.
import { useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatShortDate, rankSwaps, type SwapCandidate } from '@lymbr/shared';
import { Button, Empty, Loading, Row, Screen, Section, Tag, Text } from '@/components/ui';
import { swapSessionEntry } from '@/db/actions';
import { formatSet, type SetSummaryRow } from '@/features/session/format';
import { space } from '@/theme/tokens';

interface OptionRow extends Partial<SetSummaryRow> {
  id: string;
  exercise_id: string;
  name: string;
  exercise_name: string;
  last_date: string | null;
  uses_bodyweight: number;
  equipment: string | null;
  primary_muscles: string | null;
}

// Latest working set of a variation, for the right-hand "last result" column.
const LAST_SET = `
  LEFT JOIN (SELECT s.variation_id, s.set_type, s.weight_value, s.weight_unit, s.reps, s.reps_left, s.reps_right,
               s.duration_seconds, s.distance_m, ss.local_date AS last_date,
               ROW_NUMBER() OVER (PARTITION BY s.variation_id ORDER BY s.completed_at DESC) AS rn
             FROM sets s JOIN sessions ss ON ss.id = s.session_id
             WHERE s.deleted_at IS NULL AND ss.deleted_at IS NULL AND s.set_type <> 'warmup') ls
    ON ls.variation_id = v.id AND ls.rn = 1`;

const COLUMNS = `v.id, v.exercise_id, v.name, e.name AS exercise_name, v.uses_bodyweight,
  (SELECT json_group_array(ve.equipment_id) FROM variation_equipment ve
     WHERE ve.variation_id = v.id AND ve.deleted_at IS NULL) AS equipment,
  (SELECT json_group_array(CAST(em.muscle_group_id AS INTEGER)) FROM exercise_muscles em
     WHERE em.exercise_id = v.exercise_id AND em.role = 'primary' AND em.deleted_at IS NULL) AS primary_muscles,
  ls.set_type, ls.weight_value, ls.weight_unit, ls.reps, ls.reps_left, ls.reps_right, ls.duration_seconds,
  ls.distance_m, ls.last_date`;

const parseList = <T,>(json: string | null): T[] => (json ? (JSON.parse(json) as T[]) : []);

export default function SwapSheet() {
  const { entryId, back } = useLocalSearchParams<{ entryId: string; back?: string }>();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { data: entries, isLoading } = useQuery<{
    id: string;
    session_id: string;
    variation_id: string;
    exercise_id: string;
    name: string;
    gym_id: string | null;
    gym_name: string | null;
    equipment_configured: number | null;
    primary_muscles: string | null;
  }>(
    `SELECT se.id, se.session_id, se.variation_id, se.exercise_id, COALESCE(fv.name, v.name) AS name,
       ss.gym_id, g.name AS gym_name, g.equipment_configured,
       (SELECT json_group_array(CAST(em.muscle_group_id AS INTEGER)) FROM exercise_muscles em
          WHERE em.exercise_id = se.exercise_id AND em.role = 'primary' AND em.deleted_at IS NULL) AS primary_muscles
     FROM session_entries se
     JOIN sessions ss ON ss.id = se.session_id
     LEFT JOIN gyms g ON g.id = ss.gym_id AND g.deleted_at IS NULL
     JOIN variations v ON v.id = se.variation_id
     LEFT JOIN variations fv ON fv.id = se.swapped_from_variation_id
     WHERE se.id = ?`,
    [entryId],
  );
  const entry = entries[0];

  // Candidate pools; rankSwaps orders and filters them.
  const { data: planRows } = useQuery<OptionRow & { position: number }>(
    `SELECT ${COLUMNS}, a.position FROM session_entries se
     JOIN plan_entry_alternatives a ON a.plan_entry_id = se.plan_entry_id AND a.deleted_at IS NULL
     JOIN variations v ON v.id = a.variation_id JOIN exercises e ON e.id = v.exercise_id
     ${LAST_SET}
     WHERE se.id = ?1
     UNION ALL
     SELECT ${COLUMNS}, -1 FROM session_entries se
     JOIN variations v ON v.id = se.swapped_from_variation_id JOIN exercises e ON e.id = v.exercise_id
     ${LAST_SET}
     WHERE se.id = ?1`,
    [entryId],
  );
  const { data: sameExercise } = useQuery<OptionRow>(
    `SELECT ${COLUMNS} FROM session_entries se
     JOIN variations v ON v.exercise_id = se.exercise_id JOIN exercises e ON e.id = v.exercise_id
     ${LAST_SET}
     WHERE se.id = ? AND v.deleted_at IS NULL AND v.is_active = 1
     ORDER BY ls.last_date IS NULL, ls.last_date DESC LIMIT 80`,
    [entryId],
  );
  const { data: sameMuscles } = useQuery<OptionRow>(
    `SELECT ${COLUMNS} FROM variations v JOIN exercises e ON e.id = v.exercise_id
     ${LAST_SET}
     WHERE v.deleted_at IS NULL AND v.is_active = 1 AND e.deleted_at IS NULL AND e.is_active = 1
       AND e.id <> (SELECT exercise_id FROM session_entries WHERE id = ?1)
       AND EXISTS (SELECT 1 FROM exercise_muscles em WHERE em.exercise_id = e.id AND em.role = 'primary' AND em.deleted_at IS NULL
         AND em.muscle_group_id IN (SELECT em2.muscle_group_id FROM exercise_muscles em2
           WHERE em2.exercise_id = (SELECT exercise_id FROM session_entries WHERE id = ?1)
             AND em2.role = 'primary' AND em2.deleted_at IS NULL))
     ORDER BY ls.last_date IS NULL, ls.last_date DESC LIMIT 120`,
    [entryId],
  );
  const { data: gymEquipment } = useQuery<{ equipment_id: string }>(
    'SELECT equipment_id FROM gym_equipment WHERE gym_id = ? AND deleted_at IS NULL',
    [entry?.gym_id ?? ''],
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

  const rows = new Map<string, OptionRow>();
  for (const r of [...planRows, ...sameExercise, ...sameMuscles])
    if (!rows.has(r.id)) rows.set(r.id, r);
  const candidates: SwapCandidate[] = [...rows.values()].map((r) => ({
    variationId: r.id,
    exerciseId: r.exercise_id,
    name: r.name,
    equipmentIds: parseList<string>(r.equipment),
    usesBodyweight: !!r.uses_bodyweight,
    primaryMuscles: parseList<number>(r.primary_muscles),
    lastUsedAt: r.last_date,
  }));
  const gym = entry.gym_id
    ? {
        configured: !!entry.equipment_configured,
        equipmentIds: new Set(gymEquipment.map((g) => g.equipment_id)),
      }
    : null;
  const ranked = rankSwaps({
    current: {
      variationId: entry.variation_id,
      exerciseId: entry.exercise_id,
      primaryMuscles: parseList<number>(entry.primary_muscles),
    },
    alternativeIds: [...planRows].sort((a, b) => a.position - b.position).map((r) => r.id),
    candidates,
    gym,
  });

  const option = (id: string, available = true) => {
    const o = rows.get(id)!;
    return (
      <Row
        key={o.id}
        title={o.name}
        detail={
          <>
            {o.exercise_name !== o.name ? (
              <Text variant="small" tone="ink2">
                {o.exercise_name}
              </Text>
            ) : o.last_date ? (
              <Text variant="small" tone="ink2">
                Last done {formatShortDate(o.last_date)}
              </Text>
            ) : null}
            {!available ? <Tag label="Not at this gym" kind="warn" /> : null}
          </>
        }
        right={
          <Text variant="numS" tone="ink3">
            {o.last_date
              ? formatSet(o as SetSummaryRow)
              : o.uses_bodyweight
                ? 'Bodyweight'
                : 'Never done'}
          </Text>
        }
        onPress={() => swap(o.id)}
        accessibilityLabel={`Swap to ${o.name}${available ? '' : ', not at this gym'}`}
      />
    );
  };

  const empty =
    ranked.fromPlan.length + ranked.sameExercise.length + ranked.sameMuscles.length === 0;

  return (
    <Screen
      title={`Swap ${entry.name}`}
      subtitle={
        <Text variant="small" tone="ink2">
          {entry.gym_name ? `${entry.gym_name} · ` : ''}For this session only. Your plan stays as it
          is.
        </Text>
      }
    >
      {ranked.fromPlan.length ? (
        <Section title="From your plan">
          {ranked.fromPlan.map((c) => option(c.variationId, c.available))}
        </Section>
      ) : null}
      {ranked.sameExercise.length ? (
        <Section title={entry.gym_name ? 'Available here' : 'Same exercise'}>
          {ranked.sameExercise.map((c) => option(c.variationId))}
        </Section>
      ) : null}
      {ranked.sameMuscles.length ? (
        <Section title="Same muscles">
          {ranked.sameMuscles.map((c) => option(c.variationId))}
        </Section>
      ) : null}
      {empty ? <Empty text="No suggestions here. Search all exercises instead." /> : null}
      <Button
        variant="secondary"
        label="Search all exercises"
        onPress={() =>
          router.push(
            `/library?mode=swap&target=${entryId}&back=${encodeURIComponent(back ?? `/session/${entry.session_id}`)}` as Href,
          )
        }
        style={{ marginTop: space.xxl }}
      />
    </Screen>
  );
}
