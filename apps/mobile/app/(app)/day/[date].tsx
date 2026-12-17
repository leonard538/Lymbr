// Day detail (design.md 8.6): every session that day with its sets, photos,
// body weight, nutrition and notes. Edit, Repeat or Save as plan.
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  formatLongDate,
  formatNumber,
  formatWeight,
  fromKg,
  isValidLocalDate,
  localTime,
} from '@lymbr/shared';
import { PhotoThumb } from '@/components/PhotoThumb';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, Field, Hairline, Row, Screen, Tag, Text } from '@/components/ui';
import { savePlanFromSession, startSession, today } from '@/db/actions';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { formatSet, setTypeLetter, type SetSummaryRow } from '@/features/session/format';
import { social, useRemote } from '@/features/social/api';
import { useTheme } from '@/theme/theme';
import { space } from '@/theme/tokens';

interface SessionRow {
  id: string;
  status: 'active' | 'finished';
  plan_name_snapshot: string | null;
  started_at: string;
  ended_at: string | null;
  timezone: string | null;
  notes: string | null;
  visibility: 'private' | 'friends';
  gym_name: string | null;
}

interface EntryRow {
  id: string;
  session_id: string;
  status: 'pending' | 'done' | 'skipped';
  swapped_from_variation_id: string | null;
  exercise_name: string;
  variation_name: string;
}

interface SetRow extends SetSummaryRow {
  id: string;
  session_entry_id: string;
  rpe: number | null;
  rir: number | null;
}

export default function DayDetail() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const tz = profile?.timezone ?? 'UTC';
  const unit = profile?.display_unit ?? 'kg';
  const valid = isValidLocalDate(date ?? '');
  const day = valid ? date : '';

  const { data: sessions } = useQuery<SessionRow>(
    `SELECT s.id, s.status, s.plan_name_snapshot, s.started_at, s.ended_at, s.timezone, s.notes,
       s.visibility, g.name AS gym_name
     FROM sessions s LEFT JOIN gyms g ON g.id = s.gym_id
     WHERE s.local_date = ? AND s.deleted_at IS NULL ORDER BY s.started_at`,
    [day],
  );
  const { data: entries } = useQuery<EntryRow>(
    `SELECT e.id, e.session_id, e.status, e.swapped_from_variation_id,
       x.name AS exercise_name, v.name AS variation_name
     FROM session_entries e
     JOIN sessions s ON s.id = e.session_id
     JOIN variations v ON v.id = e.variation_id
     JOIN exercises x ON x.id = e.exercise_id
     WHERE s.local_date = ? AND s.deleted_at IS NULL AND e.deleted_at IS NULL
     ORDER BY e.position`,
    [day],
  );
  const { data: sets } = useQuery<SetRow>(
    `SELECT t.id, t.session_entry_id, t.set_type, t.weight_value, t.weight_unit, t.reps, t.reps_left,
       t.reps_right, t.duration_seconds, t.distance_m, t.rpe, t.rir
     FROM sets t JOIN sessions s ON s.id = t.session_id
     WHERE s.local_date = ? AND s.deleted_at IS NULL AND t.deleted_at IS NULL
     ORDER BY t.position, t.created_at`,
    [day],
  );
  const { data: prs } = useQuery<{ set_id: string }>(
    `SELECT DISTINCT r.set_id FROM personal_records r JOIN sessions s ON s.id = r.session_id
     WHERE s.local_date = ? AND r.improved = 1 AND r.deleted_at IS NULL AND r.set_id IS NOT NULL`,
    [day],
  );
  const { data: photos } = useQuery<{ id: string; session_id: string; storage_path: string }>(
    `SELECT p.id, p.session_id, p.storage_path FROM photos p JOIN sessions s ON s.id = p.session_id
     WHERE s.local_date = ? AND s.deleted_at IS NULL AND p.deleted_at IS NULL
     ORDER BY p.is_cover DESC, p.created_at`,
    [day],
  );
  const { data: weights } = useQuery<{ weight_kg: number }>(
    `SELECT weight_kg FROM body_metrics WHERE measured_on = ? AND deleted_at IS NULL
       AND weight_kg IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
    [day],
  );
  const { data: nutrition } = useQuery<{
    calories: number | null;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
  }>(
    `SELECT calories, protein_g, carbs_g, fat_g FROM nutrition_logs
     WHERE log_date = ? AND deleted_at IS NULL LIMIT 1`,
    [day],
  );

  if (!valid) {
    return (
      <Screen title="Day">
        <Empty text="That date doesn’t look right." />
      </Screen>
    );
  }

  const prSet = new Set(prs.map((p) => p.set_id));
  const weight = weights[0];
  const food = nutrition[0];
  const foodText = food
    ? [
        food.calories !== null ? `${formatNumber(food.calories, 0)} kcal` : null,
        food.protein_g !== null ? `${formatNumber(food.protein_g, 0)} g protein` : null,
        food.carbs_g !== null ? `${formatNumber(food.carbs_g, 0)} g carbs` : null,
        food.fat_g !== null ? `${formatNumber(food.fat_g, 0)} g fat` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  const isPast = day <= today(tz);

  return (
    <Screen title={formatLongDate(day)}>
      {sessions.length === 0 ? (
        <Empty
          text={isPast ? 'No sessions this day.' : 'Nothing logged yet.'}
          action={
            isPast ? (
              <Button
                variant="text"
                label="Log a past session"
                onPress={() => router.push({ pathname: '/session/new', params: { date: day } })}
              />
            ) : undefined
          }
        />
      ) : null}
      {sessions.map((s) => (
        <SessionBlock
          key={s.id}
          session={s}
          tz={tz}
          entries={entries.filter((e) => e.session_id === s.id)}
          sets={sets}
          prSet={prSet}
          photos={photos.filter((p) => p.session_id === s.id)}
          userId={userId}
        />
      ))}

      {weight || foodText ? (
        <View style={{ marginTop: space.xxl }}>
          <Hairline />
          {weight ? (
            <Row
              title={
                <Text variant="label" tone="ink2">
                  Body weight
                </Text>
              }
              right={formatWeight(fromKg(weight.weight_kg, unit), unit)}
              onPress={() => router.push('/body')}
            />
          ) : null}
          {foodText ? (
            <Row
              title={
                <Text variant="label" tone="ink2">
                  Nutrition
                </Text>
              }
              detail={foodText}
              onPress={() => router.push('/body')}
            />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

function SessionBlock({
  session: s,
  tz,
  entries,
  sets,
  prSet,
  photos,
  userId,
}: {
  session: SessionRow;
  tz: string;
  entries: EntryRow[];
  sets: SetRow[];
  prSet: Set<string>;
  photos: { id: string; storage_path: string }[];
  userId: string;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const [saving, setSaving] = useState(false);
  const [planName, setPlanName] = useState('');
  const [busy, setBusy] = useState(false);
  const zone = s.timezone ?? tz;
  const shared = s.visibility === 'friends' && s.status === 'finished';
  // Likes and comments live online; show them when there is a connection.
  const remote = useRemote(
    () => (shared ? social.getSessionDetail(s.id) : Promise.resolve(null)),
    [s.id, shared],
  );
  const time = `${localTime(new Date(s.started_at), zone)}${
    s.ended_at ? `–${localTime(new Date(s.ended_at), zone)}` : ''
  }`;
  const likes = remote.data?.like_count ?? 0;
  const comments = remote.data?.comment_count ?? 0;
  const meta = [
    time,
    s.gym_name,
    remote.data ? `${likes} ${likes === 1 ? 'like' : 'likes'}` : null,
    remote.data ? `${comments} ${comments === 1 ? 'comment' : 'comments'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  async function repeat() {
    if (busy) return;
    setBusy(true);
    try {
      const id = await startSession(userId, tz, { kind: 'repeat', sessionId: s.id });
      router.push(`/session/${id}`);
    } catch (e) {
      Alert.alert('Could not start the session', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAsPlan() {
    if (busy) return;
    setBusy(true);
    try {
      const planId = await savePlanFromSession(userId, s.id, planName);
      setSaving(false);
      router.push(`/plans/${planId}`);
    } catch (e) {
      Alert.alert('Could not save the plan', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ marginTop: space.xl }}>
      {photos.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: space.m }}
        >
          <View style={{ flexDirection: 'row', gap: space.s }}>
            {photos.map((p) => (
              <PhotoThumb key={p.id} photoId={p.id} storagePath={p.storage_path} size={112} />
            ))}
          </View>
        </ScrollView>
      ) : null}
      <View style={styles.titleRow}>
        <Text variant="h2" style={{ flex: 1 }}>
          {s.plan_name_snapshot ?? 'Session'}
        </Text>
        {s.status === 'active' ? <Tag label="Active" kind="accent" /> : null}
        {shared ? <Tag label="Friends" kind="muted" /> : null}
      </View>
      <Text variant="small" tone="ink2">
        {meta}
      </Text>

      {entries.length === 0 ? (
        <Text tone="ink3" style={{ marginTop: space.m }}>
          No exercises logged.
        </Text>
      ) : null}
      {entries.map((e) => {
        const entrySets = sets.filter((t) => t.session_entry_id === e.id);
        const hasPr = entrySets.some((t) => prSet.has(t.id));
        let n = 0;
        return (
          <View key={e.id} style={{ marginTop: space.l }}>
            <View style={styles.titleRow}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {e.variation_name}
              </Text>
              {e.swapped_from_variation_id ? <Tag label="Swapped" kind="muted" /> : null}
              {hasPr ? <Tag label="PR" kind="accent" /> : null}
            </View>
            {e.status === 'skipped' ? (
              <Text variant="small" tone="ink3">
                Skipped
              </Text>
            ) : null}
            {entrySets.map((t) => {
              if (t.set_type !== 'warmup') n += 1;
              const letter = setTypeLetter[t.set_type] || String(n);
              const effort =
                t.rpe !== null
                  ? `RPE ${formatNumber(t.rpe, 1)}`
                  : t.rir !== null
                    ? `RIR ${t.rir}`
                    : null;
              return (
                <View key={t.id} style={styles.setRow}>
                  <Text variant="numS" tone="ink3" style={styles.setType}>
                    {letter}
                  </Text>
                  <Text
                    variant="numM"
                    style={{ flex: 1, color: prSet.has(t.id) ? colors.accent : colors.ink }}
                  >
                    {formatSet(t)}
                  </Text>
                  {effort ? (
                    <Text variant="numS" tone="ink2">
                      {effort}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}

      {s.notes ? (
        <View style={{ marginTop: space.l }}>
          <Text variant="label" tone="ink2">
            Notes
          </Text>
          <Text>{s.notes}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button
          variant="text"
          label={s.status === 'active' ? 'Continue' : 'Edit session'}
          onPress={() => router.push(`/session/${s.id}`)}
        />
        {s.status === 'finished' ? <Button variant="text" label="Repeat" onPress={repeat} /> : null}
        {s.status === 'finished' && entries.length > 0 ? (
          <Button
            variant="text"
            label="Save as plan"
            onPress={() => {
              setPlanName(s.plan_name_snapshot ? `${s.plan_name_snapshot} copy` : 'New plan');
              setSaving(true);
            }}
          />
        ) : null}
      </View>
      <Hairline style={{ marginTop: space.s }} />

      <Sheet
        visible={saving}
        title="Save as plan"
        onClose={() => setSaving(false)}
        closeLabel="Cancel"
      >
        <Field
          label="Plan name"
          value={planName}
          onChangeText={setPlanName}
          autoFocus
          maxLength={80}
        />
        <Text variant="small" tone="ink2" style={{ marginTop: space.s }}>
          The plan gets this session’s exercises, set counts and rep ranges. Skipped exercises are
          left out.
        </Text>
        <View style={{ marginTop: space.xl }}>
          <Button
            label="Save plan"
            onPress={saveAsPlan}
            loading={busy}
            disabled={!planName.trim()}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  setRow: { flexDirection: 'row', alignItems: 'center', minHeight: 28, gap: space.m },
  setType: { width: 20 },
  actions: { flexDirection: 'row', gap: space.xl, marginTop: space.l, flexWrap: 'wrap' },
});
