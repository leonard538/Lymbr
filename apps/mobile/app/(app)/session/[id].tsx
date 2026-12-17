// Session logging (US1, design.md 8.2). Every change is saved locally at
// once and only touches this session, never the plan (FR-031).
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  firstError,
  formatShortDate,
  isAvailable,
  formatTarget,
  localTime,
  parseNumberInput,
  pickUnit,
  sessionDateInputSchema,
  speakWeight,
  type SetType,
  type TrackingType,
  type WeightUnit,
} from '@lymbr/shared';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, Field, Loading, Screen, Segmented, Tag, Text } from '@/components/ui';
import {
  addSet,
  changeSessionDate,
  deleteSession,
  deleteSet,
  moveSessionEntry,
  removeSessionEntry,
  setEntrySkipped,
  startSession,
  updateEntryNotes,
  updateSet,
} from '@/db/actions';
import { setSessionGym } from '@/db/gyms';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { Keypad, type KeypadField, type KeypadValues } from '@/features/session/Keypad';
import {
  defaultExtras,
  emptyKeypad,
  extrasFromSet,
  fieldsFor,
  keypadFromSet,
  toSetValues,
  type SetExtras,
  type StoredSet,
} from '@/features/session/editor';
import {
  formatReps,
  formatSet,
  formatSetSummary,
  formatWeightOf,
  setTypeLetter,
  setTypeNames,
  type SetSummaryRow,
} from '@/features/session/format';
import { SyncLine } from '@/features/sync/SyncLine';
import { useTheme } from '@/theme/theme';
import { space } from '@/theme/tokens';
import { formatDistance, formatDuration } from '@lymbr/shared';

interface SessionView {
  id: string;
  status: 'active' | 'finished';
  plan_name_snapshot: string | null;
  started_at: string;
  local_date: string;
  timezone: string;
  gym_id: string | null;
  gym_name: string | null;
  equipment_configured: number | null;
}

interface LastTimeRow extends SetSummaryRow {
  variation_id: string;
  local_date: string;
  gym_name: string | null;
}

interface EntryView {
  id: string;
  position: number;
  variation_id: string;
  exercise_id: string;
  variation_name: string;
  exercise_name: string;
  tracking_type: TrackingType;
  default_unit: WeightUnit | null;
  is_unilateral: number;
  status: 'pending' | 'done' | 'skipped';
  origin: 'planned' | 'added';
  swapped_from_name: string | null;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  notes: string | null;
  last_unit: WeightUnit | null;
  uses_bodyweight: number;
}

interface SetView extends StoredSet {
  id: string;
  session_entry_id: string;
  position: number;
}

interface EditorState {
  entry: EntryView;
  setId: string | null;
  values: KeypadValues;
  extras: SetExtras;
  active: KeypadField;
  error: string | null;
}

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const { colors } = useTheme();

  const { data: sessions, isLoading } = useQuery<SessionView>(
    `SELECT s.id, s.status, s.plan_name_snapshot, s.started_at, s.local_date, s.timezone, s.gym_id,
       g.name AS gym_name, g.equipment_configured
     FROM sessions s LEFT JOIN gyms g ON g.id = s.gym_id AND g.deleted_at IS NULL
     WHERE s.id = ? AND s.deleted_at IS NULL`,
    [id],
  );
  const { data: entries } = useQuery<EntryView>(
    `SELECT se.*, v.name AS variation_name, e.name AS exercise_name, v.tracking_type, v.default_unit, v.is_unilateral,
       v.uses_bodyweight,
       sv.name AS swapped_from_name,
       (SELECT s.weight_unit FROM sets s WHERE s.variation_id = se.variation_id AND s.deleted_at IS NULL
          AND s.weight_unit IS NOT NULL ORDER BY s.completed_at DESC LIMIT 1) AS last_unit
     FROM session_entries se
     JOIN variations v ON v.id = se.variation_id
     JOIN exercises e ON e.id = se.exercise_id
     LEFT JOIN variations sv ON sv.id = se.swapped_from_variation_id
     WHERE se.session_id = ? AND se.deleted_at IS NULL ORDER BY se.position, se.created_at`,
    [id],
  );
  const { data: sets } = useQuery<SetView>(
    'SELECT * FROM sets WHERE session_id = ? AND deleted_at IS NULL ORDER BY position, created_at',
    [id],
  );

  // "Last time" (FR-040): the latest earlier finished session with this variation.
  const { data: lastTime } = useQuery<LastTimeRow>(
    `SELECT s.variation_id, ss.local_date, g.name AS gym_name, s.set_type, s.weight_value, s.weight_unit, s.reps,
       s.reps_left, s.reps_right, s.duration_seconds, s.distance_m
     FROM sets s
     JOIN sessions ss ON ss.id = s.session_id
     LEFT JOIN gyms g ON g.id = ss.gym_id
     WHERE s.deleted_at IS NULL
       AND s.variation_id IN (SELECT variation_id FROM session_entries WHERE session_id = ?1 AND deleted_at IS NULL)
       AND ss.id = (
         SELECT ss2.id FROM sets s2 JOIN sessions ss2 ON ss2.id = s2.session_id
         WHERE s2.variation_id = s.variation_id AND s2.deleted_at IS NULL AND ss2.deleted_at IS NULL
           AND ss2.status = 'finished' AND ss2.id <> ?1
           AND ss2.started_at < (SELECT started_at FROM sessions WHERE id = ?1)
         ORDER BY ss2.started_at DESC LIMIT 1)
     ORDER BY s.position, s.created_at`,
    [id],
  );
  const { data: prSets } = useQuery<{ set_id: string }>(
    `SELECT DISTINCT set_id FROM personal_records
     WHERE session_id = ? AND improved = 1 AND deleted_at IS NULL AND set_id IS NOT NULL`,
    [id],
  );
  const gymId = sessions[0]?.gym_id ?? '';
  const { data: gymEquipment } = useQuery<{ equipment_id: string }>(
    'SELECT equipment_id FROM gym_equipment WHERE gym_id = ? AND deleted_at IS NULL',
    [gymId],
  );
  const { data: entryEquipment } = useQuery<{ variation_id: string; equipment_id: string }>(
    `SELECT variation_id, equipment_id FROM variation_equipment WHERE deleted_at IS NULL
     AND variation_id IN (SELECT variation_id FROM session_entries WHERE session_id = ? AND deleted_at IS NULL)`,
    [id],
  );
  const { data: gyms } = useQuery<{ id: string; name: string }>(
    'SELECT id, name FROM gyms WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE',
  );
  const [gymSheet, setGymSheet] = useState(false);

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [details, setDetails] = useState<{
    set: SetView;
    entry: EntryView;
    extras: SetExtras;
    effort: 'rpe' | 'rir';
    effortText: string;
    left: string;
    right: string;
  } | null>(null);
  const [entryMenu, setEntryMenu] = useState<{ entry: EntryView; notes: string } | null>(null);
  const [dateSheet, setDateSheet] = useState<{
    date: string;
    time: string;
    error: string | null;
  } | null>(null);

  const session = sessions[0];
  if (isLoading) return <Loading />;
  if (!session)
    return (
      <Screen title="Session">
        <Empty text="This session was deleted." />
      </Screen>
    );

  const setsFor = (entryId: string) => sets.filter((s) => s.session_entry_id === entryId);
  const lastFor = (variationId: string) => lastTime.filter((r) => r.variation_id === variationId);
  const prSetIds = new Set(prSets.map((p) => p.set_id));
  const gym = session.gym_id
    ? {
        configured: !!session.equipment_configured,
        equipmentIds: new Set(gymEquipment.map((g) => g.equipment_id)),
      }
    : null;
  const availableHere = (entry: EntryView) =>
    isAvailable(
      {
        equipmentIds: entryEquipment
          .filter((e) => e.variation_id === entry.variation_id)
          .map((e) => e.equipment_id),
        usesBodyweight: !!entry.uses_bodyweight,
      },
      gym,
    );
  const back = encodeURIComponent(`/session/${id}`);
  const finished = session.status === 'finished';

  function openNewSet(entry: EntryView) {
    const previous = setsFor(entry.id).at(-1);
    const unit = pickUnit(entry.last_unit, entry.default_unit, profile?.default_unit ?? 'kg');
    const values = previous ? { ...keypadFromSet(previous, unit) } : emptyKeypad(unit);
    const extras: SetExtras = previous
      ? { ...defaultExtras, setType: previous.set_type === 'warmup' ? 'warmup' : 'working' }
      : defaultExtras;
    setEditor({
      entry,
      setId: null,
      values,
      extras,
      active: fieldsFor(entry.tracking_type)[0]!,
      error: null,
    });
  }

  function openSet(entry: EntryView, s: SetView, field: KeypadField) {
    const unit = pickUnit(entry.last_unit, entry.default_unit, profile?.default_unit ?? 'kg');
    setEditor({
      entry,
      setId: s.id,
      values: keypadFromSet(s, unit),
      extras: extrasFromSet(s),
      active: field,
      error: null,
    });
  }

  async function saveEditor(andNext: boolean) {
    if (!editor) return;
    const fields = fieldsFor(editor.entry.tracking_type);
    const untouched = !editor.setId && fields.every((f) => !editor.values[f].trim());
    if (untouched) return setEditor(null);
    const result = toSetValues(editor.entry.tracking_type, editor.values, editor.extras);
    if (!result.ok) return setEditor({ ...editor, error: result.error });
    try {
      const celebrations = editor.setId
        ? await updateSet(userId, editor.setId, result.values)
        : (await addSet(userId, editor.entry.id, result.values)).celebrations;
      // A new best: light haptic; the row shows a PR tag (design.md 8.2).
      if (celebrations.length > 0) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {
      return setEditor({
        ...editor,
        error: e instanceof Error ? e.message : 'Could not save the set.',
      });
    }
    if (andNext) {
      setEditor({
        ...editor,
        setId: null,
        active: fields[0]!,
        error: null,
        extras: { ...editor.extras, note: null, rpe: null, rir: null },
      });
    } else {
      setEditor(null);
    }
  }

  function next() {
    if (!editor) return;
    const fields = fieldsFor(editor.entry.tracking_type);
    const index = fields.indexOf(editor.active);
    if (index < fields.length - 1)
      setEditor({ ...editor, active: fields[index + 1]!, error: null });
    else saveEditor(true);
  }

  async function saveDetails() {
    if (!details) return;
    const n = parseNumberInput(details.effortText);
    const extras: SetExtras = {
      ...details.extras,
      rpe: details.effort === 'rpe' ? n : null,
      rir: details.effort === 'rir' && n !== null ? Math.round(n) : null,
      repsLeft: parseNumberInput(details.left),
      repsRight: parseNumberInput(details.right),
    };
    const unit = pickUnit(
      details.entry.last_unit,
      details.entry.default_unit,
      profile?.default_unit ?? 'kg',
    );
    const result = toSetValues(
      details.entry.tracking_type,
      keypadFromSet(details.set, unit),
      extras,
    );
    if (!result.ok) return Alert.alert('Check the set', result.error);
    await updateSet(userId, details.set.id, result.values);
    setDetails(null);
  }

  async function saveDate() {
    if (!dateSheet) return;
    const parsed = sessionDateInputSchema.safeParse({
      localDate: dateSheet.date,
      startTime: dateSheet.time,
    });
    if (!parsed.success) return setDateSheet({ ...dateSheet, error: firstError(parsed.error) });
    await changeSessionDate(id, parsed.data.localDate, parsed.data.startTime, session!.timezone);
    setDateSheet(null);
  }

  const title = session.plan_name_snapshot ?? 'Session';
  const started = new Date(session.started_at);

  return (
    <Screen
      title={title}
      right={
        finished ? (
          <Button
            variant="text"
            label="Details"
            onPress={() => router.push(`/session/finish/${id}`)}
          />
        ) : (
          <Button
            variant="text"
            label="Finish"
            onPress={() => router.push(`/session/finish/${id}`)}
          />
        )
      }
      subtitle={
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Text
            variant="small"
            tone="ink2"
            onPress={() =>
              setDateSheet({
                date: session.local_date,
                time: localTime(started, session.timezone),
                error: null,
              })
            }
            accessibilityRole="button"
            accessibilityHint="Change the date"
          >
            {finished
              ? formatShortDate(session.local_date)
              : `Since ${localTime(started, session.timezone)}`}
            {finished ? ` · ${localTime(started, session.timezone)}` : ''}
          </Text>
          <Text
            variant="small"
            tone="ink2"
            onPress={() => setGymSheet(true)}
            accessibilityRole="button"
            accessibilityHint="Change the gym"
          >
            {session.gym_name ?? 'No gym'}
          </Text>
          <SyncLine />
        </View>
      }
    >
      {entries.length === 0 ? <Empty text="No exercises yet. Add one to start logging." /> : null}

      {entries.map((entry, index) => {
        const entrySets = setsFor(entry.id);
        const skipped = entry.status === 'skipped';
        const fields = fieldsFor(entry.tracking_type);
        const target = formatTarget(
          entry.target_sets,
          entry.target_reps_min,
          entry.target_reps_max,
        );
        return (
          <View key={entry.id} style={[styles.entry, { borderBottomColor: colors.rule }]}>
            <View style={styles.entryHeader}>
              <Text variant="numM" tone="ink3" style={{ width: 24 }}>
                {index + 1}
              </Text>
              <Pressable
                style={{ flex: 1 }}
                onLongPress={() => setEntryMenu({ entry, notes: entry.notes ?? '' })}
                onPress={() => router.push(`/library/variation/${entry.variation_id}`)}
                accessibilityHint="Long press for more actions"
              >
                <Text
                  variant="h2"
                  tone={skipped ? 'ink3' : 'ink'}
                  style={skipped ? { textDecorationLine: 'line-through' } : undefined}
                >
                  {entry.variation_name}
                </Text>
              </Pressable>
              {skipped ? (
                <Button
                  variant="text"
                  label="Undo"
                  onPress={() => setEntrySkipped(entry.id, false)}
                  accessibilityLabel={`Undo skip ${entry.variation_name}`}
                />
              ) : (
                <Button
                  variant="text"
                  label="Swap"
                  onPress={() => router.push(`/session/swap/${entry.id}?back=${back}`)}
                  accessibilityLabel={`Swap ${entry.variation_name}`}
                />
              )}
            </View>
            <View style={{ paddingLeft: 24, gap: space.xs }}>
              <View style={{ flexDirection: 'row', gap: space.s, flexWrap: 'wrap' }}>
                {skipped ? <Tag label="Skipped" kind="muted" /> : null}
                {entry.swapped_from_name ? (
                  <Tag label={`Swapped from ${entry.swapped_from_name}`} />
                ) : null}
                {!skipped && !availableHere(entry) ? (
                  <Tag label="Not at this gym" kind="warn" />
                ) : null}
              </View>
              {!skipped && lastFor(entry.variation_id).length > 0 ? (
                <Text variant="small" tone="ink2">
                  Last time {formatShortDate(lastFor(entry.variation_id)[0]!.local_date)}
                  {lastFor(entry.variation_id)[0]!.gym_name
                    ? ` · ${lastFor(entry.variation_id)[0]!.gym_name}`
                    : ''}
                  {' · '}
                  {formatSetSummary(lastFor(entry.variation_id))}
                </Text>
              ) : null}
              {!skipped && target ? (
                <Text variant="small" tone="ink2">
                  Target {target}
                </Text>
              ) : null}
              {entry.notes ? (
                <Text variant="small" tone="ink2">
                  {entry.notes}
                </Text>
              ) : null}
            </View>

            {!skipped ? (
              <View style={{ paddingLeft: 24, marginTop: space.s }}>
                {entrySets.length ? (
                  <View
                    style={[
                      styles.tableRow,
                      { borderBottomColor: colors.ink, borderBottomWidth: 2 },
                    ]}
                  >
                    <Text variant="label" tone="ink2" style={styles.setCol}>
                      Set
                    </Text>
                    <Text variant="label" tone="ink2" style={styles.prevCol}>
                      Previous
                    </Text>
                    {fields.map((f) => (
                      <Text key={f} variant="label" tone="ink2" style={styles.valueCol}>
                        {
                          {
                            weight: 'Weight',
                            reps: 'Reps',
                            duration: 'Time',
                            distance: 'Distance',
                          }[f]
                        }
                      </Text>
                    ))}
                    <Text variant="label" tone="ink2" style={styles.effortCol}>
                      RPE
                    </Text>
                  </View>
                ) : null}
                {entrySets.map((s, i) => {
                  const working = entrySets
                    .slice(0, i + 1)
                    .filter((x) => x.set_type !== 'warmup').length;
                  const label = setTypeLetter[s.set_type] || String(working);
                  const previous = lastFor(entry.variation_id)[i];
                  const pr = prSetIds.has(s.id);
                  return (
                    <View
                      key={s.id}
                      style={[
                        styles.tableRow,
                        { borderBottomColor: colors.rule },
                        pr
                          ? {
                              backgroundColor: colors.accentWash,
                              borderLeftWidth: 3,
                              borderLeftColor: colors.accent,
                            }
                          : null,
                      ]}
                    >
                      <Pressable
                        style={styles.setCol}
                        onPress={() =>
                          setDetails({
                            set: s,
                            entry,
                            extras: extrasFromSet(s),
                            effort: s.rir !== null ? 'rir' : 'rpe',
                            effortText:
                              s.rir !== null ? String(s.rir) : s.rpe !== null ? String(s.rpe) : '',
                            left: s.reps_left?.toString() ?? '',
                            right: s.reps_right?.toString() ?? '',
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Set ${label}, ${setTypeNames[s.set_type]}. Open details`}
                      >
                        <Text variant="numM">{label}</Text>
                        {pr ? <Tag label="PR" kind="accent" /> : null}
                      </Pressable>
                      <Text variant="numS" tone="ink3" style={styles.prevCol} numberOfLines={1}>
                        {previous ? formatSet(previous) : ''}
                      </Text>
                      {fields.map((f) => (
                        <Pressable
                          key={f}
                          style={styles.valueCol}
                          onPress={() => openSet(entry, s, f)}
                          accessibilityRole="button"
                          accessibilityLabel={
                            f === 'weight'
                              ? s.weight_value !== null
                                ? speakWeight(s.weight_value, s.weight_unit as WeightUnit)
                                : 'No weight'
                              : `${f} ${cell(s, f)}`
                          }
                        >
                          <Text variant="numM">{cell(s, f)}</Text>
                        </Pressable>
                      ))}
                      <Text variant="numS" tone="ink3" style={styles.effortCol}>
                        {s.rpe !== null ? String(s.rpe) : s.rir !== null ? `${s.rir} RIR` : '–'}
                      </Text>
                    </View>
                  );
                })}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Button
                    variant="text"
                    label="+ Add set"
                    onPress={() => openNewSet(entry)}
                    accessibilityLabel={`Add set to ${entry.variation_name}`}
                  />
                  <Button
                    variant="text"
                    label="More"
                    onPress={() => setEntryMenu({ entry, notes: entry.notes ?? '' })}
                    accessibilityLabel={`More actions for ${entry.variation_name}`}
                  />
                </View>
              </View>
            ) : null}
          </View>
        );
      })}

      <Button
        variant="secondary"
        label="+ Add exercise"
        onPress={() => router.push(`/library?mode=session-add&target=${id}&back=${back}`)}
        style={{ marginTop: space.l }}
      />

      {finished ? (
        <View style={{ marginTop: space.xxl, gap: space.xs }}>
          <Button
            variant="text"
            label="Repeat this session"
            onPress={async () => {
              const newId = await startSession(userId, profile?.timezone ?? session.timezone, {
                kind: 'repeat',
                sessionId: id,
              });
              router.replace(`/session/${newId}`);
            }}
          />
          <Button
            variant="destructive"
            label="Delete session"
            onPress={() =>
              Alert.alert('Delete this session?', 'This can’t be undone after 30 days.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    await deleteSession(id);
                    router.back();
                  },
                },
              ])
            }
          />
        </View>
      ) : null}

      <Keypad
        visible={editor !== null}
        title={
          editor
            ? `${editor.entry.variation_name}${editor.setId ? ' · edit set' : ' · new set'}`
            : ''
        }
        fields={editor ? fieldsFor(editor.entry.tracking_type) : []}
        active={editor?.active ?? 'reps'}
        values={editor?.values ?? emptyKeypad('kg')}
        error={editor?.error ?? null}
        onActive={(active) => editor && setEditor({ ...editor, active })}
        onChange={(values) => editor && setEditor({ ...editor, values, error: null })}
        onNext={next}
        onDone={() => saveEditor(false)}
      />

      <Sheet visible={details !== null} title="Set details" onClose={saveDetails}>
        {details ? (
          <View style={{ gap: space.l }}>
            <Segmented<SetType>
              options={[
                { value: 'warmup', label: 'Warm-up' },
                { value: 'working', label: 'Working' },
                { value: 'drop', label: 'Drop' },
                { value: 'failure', label: 'Failure' },
              ]}
              value={details.extras.setType}
              onChange={(setType) =>
                setDetails({ ...details, extras: { ...details.extras, setType } })
              }
              accessibilityLabel="Set type"
            />
            <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start' }}>
              <View style={{ width: 140 }}>
                <Segmented
                  options={[
                    { value: 'rpe', label: 'RPE' },
                    { value: 'rir', label: 'RIR' },
                  ]}
                  value={details.effort}
                  onChange={(effort) => setDetails({ ...details, effort })}
                  accessibilityLabel="Effort scale"
                />
              </View>
              <Field
                value={details.effortText}
                onChangeText={(effortText) => setDetails({ ...details, effortText })}
                keyboardType="decimal-pad"
                mono
                placeholder={details.effort === 'rpe' ? '1–10' : '0–10'}
                accessibilityLabel={details.effort === 'rpe' ? 'RPE' : 'Reps in reserve'}
                style={{ flex: 1, marginBottom: 0 }}
              />
            </View>
            {details.entry.is_unilateral ? (
              <View style={{ flexDirection: 'row', gap: space.m }}>
                <Field
                  label="Left reps"
                  value={details.left}
                  onChangeText={(left) => setDetails({ ...details, left })}
                  keyboardType="number-pad"
                  mono
                  style={{ flex: 1 }}
                />
                <Field
                  label="Right reps"
                  value={details.right}
                  onChangeText={(right) => setDetails({ ...details, right })}
                  keyboardType="number-pad"
                  mono
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
            <Field
              label="Note"
              value={details.extras.note ?? ''}
              onChangeText={(note) =>
                setDetails({ ...details, extras: { ...details.extras, note } })
              }
            />
            <Button
              variant="destructive"
              label="Delete set"
              onPress={async () => {
                await deleteSet(details.set.id);
                setDetails(null);
              }}
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={entryMenu !== null}
        title={entryMenu?.entry.variation_name ?? ''}
        onClose={async () => {
          if (entryMenu) await updateEntryNotes(entryMenu.entry.id, entryMenu.notes.trim() || null);
          setEntryMenu(null);
        }}
      >
        {entryMenu ? (
          <View>
            <Field
              label="Note for this exercise"
              value={entryMenu.notes}
              onChangeText={(notes) => setEntryMenu({ ...entryMenu, notes })}
            />
            {entryMenu.entry.status !== 'skipped' ? (
              <Button
                variant="text"
                label="Skip today"
                onPress={async () => {
                  await setEntrySkipped(entryMenu.entry.id, true);
                  setEntryMenu(null);
                }}
              />
            ) : null}
            <Button
              variant="text"
              label="Move up"
              onPress={() => moveSessionEntry(entryMenu.entry.id, -1)}
            />
            <Button
              variant="text"
              label="Move down"
              onPress={() => moveSessionEntry(entryMenu.entry.id, 1)}
            />
            <Button
              variant="destructive"
              label="Remove from this session"
              onPress={() =>
                Alert.alert(
                  'Remove this exercise?',
                  'Its sets in this session are removed too. Your plan is not changed.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: async () => {
                        await removeSessionEntry(entryMenu.entry.id);
                        setEntryMenu(null);
                      },
                    },
                  ],
                )
              }
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={gymSheet} title="Gym" onClose={() => setGymSheet(false)}>
        <View>
          {[{ id: '', name: 'No gym' }, ...gyms].map((g) => (
            <Button
              key={g.id || 'none'}
              variant="text"
              label={(session.gym_id ?? '') === g.id ? `${g.name} (current)` : g.name}
              onPress={async () => {
                await setSessionGym(id, g.id || null);
                setGymSheet(false);
              }}
            />
          ))}
          <Button
            variant="text"
            label="Manage gyms"
            onPress={() => {
              setGymSheet(false);
              router.push('/gyms');
            }}
          />
        </View>
      </Sheet>

      <Sheet
        visible={dateSheet !== null}
        title="Date and start time"
        onClose={saveDate}
        closeLabel="Save"
      >
        {dateSheet ? (
          <View>
            <Field
              label="Date (YYYY-MM-DD)"
              value={dateSheet.date}
              onChangeText={(date) => setDateSheet({ ...dateSheet, date, error: null })}
              mono
            />
            <Field
              label="Start time (HH:MM)"
              value={dateSheet.time}
              onChangeText={(time) => setDateSheet({ ...dateSheet, time, error: null })}
              mono
              error={dateSheet.error}
              helper={`Times are in ${session.timezone}.`}
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function cell(s: StoredSet, f: KeypadField): string {
  switch (f) {
    case 'weight':
      return formatWeightOf(s) ?? '–';
    case 'reps':
      return formatReps(s) ?? '–';
    case 'duration':
      return s.duration_seconds !== null ? formatDuration(s.duration_seconds) : '–';
    case 'distance':
      return s.distance_m !== null ? formatDistance(s.distance_m) : '–';
  }
}

const styles = StyleSheet.create({
  entry: { paddingVertical: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  entryHeader: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  setCol: { width: 48, minHeight: 52, justifyContent: 'center', paddingLeft: space.xs },
  prevCol: { flex: 1.2, paddingRight: space.s },
  valueCol: {
    flex: 1,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: space.m,
  },
  effortCol: { width: 56, textAlign: 'right' },
});
