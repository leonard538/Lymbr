// Exercise progression (US7, design.md 8.8): every variation of one exercise
// on one chart, each its own line, then the variations with their bests.
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatRecord, formatShortDate } from '@lymbr/shared';
import { Button, Empty, Row, Screen, Section } from '@/components/ui';
import { today } from '@/db/actions';
import { useProfile } from '@/features/auth/AuthProvider';
import { ProgressChart, useProgressRows } from '@/features/progress/ProgressChart';
import { recordFromRow, type PrRow } from '@/features/progress/data';

export default function ExerciseProgress() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile } = useProfile();
  const unit = profile?.display_unit ?? 'kg';
  const date = today(profile?.timezone ?? 'UTC');
  const { data: exercise } = useQuery<{ name: string }>('SELECT name FROM exercises WHERE id = ?', [
    id,
  ]);
  const { rows, prs } = useProgressRows('exercise', id);
  const { data: variations } = useQuery<{ id: string; name: string; last_date: string }>(
    `SELECT v.id, v.name, MAX(ss.local_date) AS last_date
     FROM sets t JOIN sessions ss ON ss.id = t.session_id JOIN variations v ON v.id = t.variation_id
     WHERE v.exercise_id = ? AND t.deleted_at IS NULL AND ss.deleted_at IS NULL
     GROUP BY v.id, v.name ORDER BY last_date DESC`,
    [id],
  );
  const { data: bests } = useQuery<PrRow>(
    `SELECT r.* FROM personal_records r JOIN variations v ON v.id = r.variation_id
     WHERE v.exercise_id = ? AND r.record_type = 'heaviest' AND r.superseded_at IS NULL
       AND r.deleted_at IS NULL`,
    [id],
  );

  return (
    <Screen title={exercise[0]?.name ?? 'Exercise'}>
      {rows.length === 0 ? (
        <Empty
          text="No sets logged for this exercise yet."
          action={
            <Button
              variant="text"
              label="Exercise details"
              onPress={() => router.push(`/library/exercise/${id}`)}
            />
          }
        />
      ) : (
        <ProgressChart rows={rows} prs={prs} unit={unit} today={date} />
      )}

      {variations.length > 0 ? (
        <Section title="Variations">
          {variations.map((v) => {
            const best = bests
              .filter((b) => b.variation_id === v.id)
              .map((b) => formatRecord(recordFromRow(b), unit).replace(/^Heaviest/, 'Best'));
            return (
              <Row
                key={v.id}
                title={v.name}
                detail={best.join(' · ') || undefined}
                right={formatShortDate(v.last_date)}
                onPress={() => router.push(`/progress/variation/${v.id}`)}
              />
            );
          })}
        </Section>
      ) : null}
    </Screen>
  );
}
