// Plan editor (US3, FR-020–026, design.md 8.10).
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  combineMuscles,
  dayLetter,
  firstError,
  formatTarget,
  orderedWeekdays,
  planInputSchema,
  variationMuscles,
  weekdayName,
  type MuscleRow,
} from '@lymbr/shared';
import {
  Button,
  DayToggles,
  Empty,
  Field,
  Loading,
  Row,
  Screen,
  Section,
  Segmented,
  Text,
} from '@/components/ui';
import {
  deletePlan,
  duplicatePlan,
  movePlanEntry,
  setPlanArchived,
  startSession,
  updatePlan,
} from '@/db/actions';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { useMuscleGroups } from '@/features/library/queries';
import { ensureReminderPermission } from '@/features/reminders/reminders';
import { PlanSharing } from '@/features/social/PlanSharing';
import { space } from '@/theme/tokens';

interface PlanDetail {
  id: string;
  name: string;
  notes: string | null;
  schedule_days: string | null;
  reminder_enabled: number;
  reminder_time: string | null;
  archived_at: string | null;
  visibility: 'private' | 'friends';
  copied_from_user_id: string | null;
}

interface EntryItem {
  id: string;
  variation_name: string;
  exercise_name: string;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  alternatives: string | null;
}

export default function PlanEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const muscleGroups = useMuscleGroups();

  const { data: plans, isLoading } = useQuery<PlanDetail>(
    'SELECT * FROM plans WHERE id = ? AND deleted_at IS NULL',
    [id],
  );
  const { data: entries } = useQuery<EntryItem>(
    `SELECT pe.id, pe.target_sets, pe.target_reps_min, pe.target_reps_max,
       v.name AS variation_name, e.name AS exercise_name,
       (SELECT group_concat(name, ', ') FROM (SELECT av.name FROM plan_entry_alternatives a
          JOIN variations av ON av.id = a.variation_id
          WHERE a.plan_entry_id = pe.id AND a.deleted_at IS NULL ORDER BY a.position)) AS alternatives
     FROM plan_entries pe JOIN variations v ON v.id = pe.preferred_variation_id JOIN exercises e ON e.id = pe.exercise_id
     WHERE pe.plan_id = ? AND pe.deleted_at IS NULL ORDER BY pe.position, pe.created_at`,
    [id],
  );
  const { data: muscleRows } = useQuery<{
    entry_id: string;
    src: 'e' | 'v';
    muscle_group_id: string;
    role: 'primary' | 'secondary';
  }>(
    `SELECT pe.id AS entry_id, 'e' AS src, em.muscle_group_id, em.role FROM plan_entries pe
       JOIN exercise_muscles em ON em.exercise_id = pe.exercise_id AND em.deleted_at IS NULL
       WHERE pe.plan_id = ? AND pe.deleted_at IS NULL
     UNION ALL
     SELECT pe.id, 'v', vm.muscle_group_id, vm.role FROM plan_entries pe
       JOIN variation_muscles vm ON vm.variation_id = pe.preferred_variation_id AND vm.deleted_at IS NULL
       WHERE pe.plan_id = ? AND pe.deleted_at IS NULL`,
    [id, id],
  );

  const plan = plans[0];
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [days, setDays] = useState<number[]>([]);
  const [reminder, setReminder] = useState(false);
  const [time, setTime] = useState('07:00');
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  // Fill the form once, when the plan first loads (adjusting state during
  // render, not in an effect: react.dev/learn/you-might-not-need-an-effect).
  if (plan && !loaded) {
    setName(plan.name);
    setNotes(plan.notes ?? '');
    setDays(plan.schedule_days ? JSON.parse(plan.schedule_days) : []);
    setReminder(plan.reminder_enabled === 1);
    setTime(plan.reminder_time?.slice(0, 5) ?? '07:00');
    setLoaded(true);
  }

  if (isLoading || (plan && !loaded)) return <Loading />;
  if (!plan)
    return (
      <Screen title="Plan">
        <Empty text="This plan was deleted." />
      </Screen>
    );

  const edit =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      setDirty(true);
    };

  async function save() {
    const parsed = planInputSchema.safeParse({
      name,
      notes: notes.trim() || null,
      scheduleDays: days,
      reminderEnabled: reminder,
      reminderTime: reminder ? time : null,
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    if (parsed.data.reminderEnabled && !(await ensureReminderPermission())) {
      return setError(
        'Notifications are off for Lymbr. Allow them in your phone settings to get reminders.',
      );
    }
    setError(null);
    await updatePlan(id, parsed.data);
    setDirty(false);
  }

  // Muscles trained (US3 scenario 3).
  const perEntry = new Map<string, { e: MuscleRow[]; v: MuscleRow[] }>();
  for (const r of muscleRows) {
    const bucket = perEntry.get(r.entry_id) ?? { e: [], v: [] };
    bucket[r.src].push({ muscleGroupId: Number(r.muscle_group_id), role: r.role });
    perEntry.set(r.entry_id, bucket);
  }
  const trained = combineMuscles([...perEntry.values()].map((b) => variationMuscles(b.e, b.v)));
  const muscleName = (mid: number) => muscleGroups.find((m) => Number(m.id) === mid)?.name ?? '';

  async function startNow() {
    const sessionId = await startSession(userId, profile?.timezone ?? 'UTC', {
      kind: 'plan',
      planId: id,
    });
    router.push(`/session/${sessionId}`);
  }

  function confirmDelete() {
    Alert.alert('Delete this plan?', 'Past sessions that used it stay as they are.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete plan',
        style: 'destructive',
        onPress: async () => {
          await deletePlan(id);
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen
      title={plan.name}
      right={<Button variant="text" label="Save" onPress={save} disabled={!dirty} />}
      subtitle={
        plan.archived_at ? (
          <Text variant="small" tone="ink3">
            Archived
          </Text>
        ) : undefined
      }
    >
      <Field
        label="Name"
        value={name}
        onChangeText={edit(setName)}
        style={{ marginTop: space.l }}
      />

      <Section title="Schedule (optional)">
        <DayToggles
          days={orderedWeekdays(profile?.week_start ?? 1)}
          selected={days}
          onToggle={(d) =>
            edit(setDays)(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])
          }
          labels={(d) => weekdayName(d) || dayLetter(d)}
        />
        <Text variant="small" tone="ink3" style={{ marginTop: space.s }}>
          {days.length
            ? 'Suggested on Today on these days. Skipping is fine.'
            : 'Unscheduled: start it whenever you like.'}
        </Text>
        <View
          style={{ marginTop: space.l, flexDirection: 'row', alignItems: 'center', gap: space.m }}
        >
          <Text style={{ flex: 1 }}>Reminder</Text>
          <View style={{ width: 140 }}>
            <Segmented
              options={[
                { value: 'off', label: 'Off' },
                { value: 'on', label: 'On' },
              ]}
              value={reminder ? 'on' : 'off'}
              onChange={(v) => edit(setReminder)(v === 'on')}
              accessibilityLabel="Reminder"
            />
          </View>
        </View>
        {reminder ? (
          <Field
            label="Time (HH:MM)"
            value={time}
            onChangeText={edit(setTime)}
            keyboardType="numbers-and-punctuation"
            mono
            style={{ marginTop: space.m }}
          />
        ) : null}
      </Section>

      <Section title="Exercises">
        {entries.length === 0 ? <Empty text="No exercises yet." /> : null}
        {entries.map((e, i) => (
          <Row
            key={e.id}
            onPress={() => router.push(`/plans/entry/${e.id}`)}
            title={<Text variant="bodyStrong">{e.variation_name}</Text>}
            detail={
              <View>
                {e.exercise_name !== e.variation_name ? (
                  <Text variant="small" tone="ink3">
                    {e.exercise_name}
                  </Text>
                ) : null}
                {e.alternatives ? (
                  <Text variant="small" tone="ink2">
                    Also: {e.alternatives}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: space.l }}>
                  {i > 0 ? (
                    <Button
                      variant="text"
                      label="Move up"
                      onPress={() => movePlanEntry(e.id, -1)}
                    />
                  ) : null}
                  {i < entries.length - 1 ? (
                    <Button
                      variant="text"
                      label="Move down"
                      onPress={() => movePlanEntry(e.id, 1)}
                    />
                  ) : null}
                </View>
              </View>
            }
            right={
              <Text variant="numM">
                {formatTarget(e.target_sets, e.target_reps_min, e.target_reps_max) ?? ''}
              </Text>
            }
          />
        ))}
        <Button
          variant="text"
          label="+ Add exercise"
          onPress={() =>
            router.push(
              `/library?mode=plan-add&target=${id}&back=${encodeURIComponent(`/plans/${id}`)}`,
            )
          }
        />
      </Section>

      {trained.primary.length ? (
        <Section title="Muscles trained">
          <Text>{trained.primary.map(muscleName).join(', ')}</Text>
          {trained.secondary.length ? (
            <Text tone="ink2">Also {trained.secondary.map(muscleName).join(', ')}</Text>
          ) : null}
        </Section>
      ) : null}

      <Section title="Notes">
        <Field
          value={notes}
          onChangeText={edit(setNotes)}
          multiline
          accessibilityLabel="Plan notes"
        />
      </Section>
      {error ? <Text tone="danger">{error}</Text> : null}
      {dirty ? <Button label="Save changes" onPress={save} /> : null}

      <PlanSharing
        planId={id}
        visibility={plan.visibility === 'friends' ? 'friends' : 'private'}
        copiedFromUserId={plan.copied_from_user_id}
      />

      <Section title="Plan">
        {entries.length > 0 && !plan.archived_at ? (
          <Button
            variant="secondary"
            label="Start session"
            onPress={startNow}
            style={{ marginBottom: space.m }}
          />
        ) : null}
        <Button
          variant="text"
          label="Duplicate"
          onPress={async () => router.replace(`/plans/${await duplicatePlan(userId, id)}`)}
        />
        <Button
          variant="text"
          label={plan.archived_at ? 'Unarchive' : 'Archive'}
          onPress={() => setPlanArchived(id, !plan.archived_at)}
        />
        <Button variant="destructive" label="Delete plan" onPress={confirmDelete} />
      </Section>
    </Screen>
  );
}
