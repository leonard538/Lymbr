// Finish summary (design.md 8.4, flows.md 5): what was done, the "save these
// changes to the plan?" choice (default No, FR-032), photos (FR-036), notes,
// optional body weight and visibility. Also used to edit a finished session.
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  bodyWeightValueSchema,
  formatRecord,
  formatSets,
  formatShortDate,
  setsPerMuscle,
  variationMuscles,
  localTime,
  parseNumberInput,
  planChangesFromSession,
  summarizeSession,
  type PlanChanges,
  type SessionEntryLike,
} from '@lymbr/shared';
import { BodyMap } from '@/components/BodyMap';
import {
  Button,
  Field,
  Loading,
  Row,
  Screen,
  Section,
  Segmented,
  Tag,
  Text,
} from '@/components/ui';
import {
  MAX_PHOTOS,
  addBodyMetric,
  applyPlanChanges,
  deletePhoto,
  deleteSession,
  finishSession,
  readPlanEntries,
  setCoverPhoto,
  setPhotoVisibility,
  updateSessionDetails,
} from '@/db/actions';
import { db } from '@/db/database';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { addSessionPhoto, photoUri } from '@/features/photos/photos';
import { useMuscleGroups, useSessionBests, useSessionMuscleSets } from '@/features/progress/data';
import { BuddyTagger } from '@/features/social/BuddyTagger';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

interface SessionDetail {
  id: string;
  status: 'active' | 'finished';
  plan_id: string | null;
  plan_exists: number;
  plan_name_snapshot: string | null;
  started_at: string;
  ended_at: string | null;
  local_date: string;
  timezone: string;
  notes: string | null;
  visibility: 'private' | 'friends';
  hide_gym: number;
  gym_name: string | null;
}

interface PhotoRow {
  id: string;
  storage_path: string;
  visibility: 'private' | 'friends';
  is_cover: number;
  upload_status: string | null;
}

export default function FinishSession() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();

  const { data: sessions, isLoading } = useQuery<SessionDetail>(
    `SELECT s.*, EXISTS (SELECT 1 FROM plans p WHERE p.id = s.plan_id AND p.deleted_at IS NULL) AS plan_exists,
       g.name AS gym_name
     FROM sessions s LEFT JOIN gyms g ON g.id = s.gym_id WHERE s.id = ? AND s.deleted_at IS NULL`,
    [id],
  );
  const { data: entryRows } = useQuery<{
    id: string;
    position: number;
    exercise_id: string;
    variation_id: string;
    plan_entry_id: string | null;
    swapped_from_variation_id: string | null;
    origin: 'planned' | 'added';
    status: 'pending' | 'done' | 'skipped';
  }>('SELECT * FROM session_entries WHERE session_id = ? AND deleted_at IS NULL', [id]);
  const { data: setRows } = useQuery<{ session_entry_id: string }>(
    'SELECT session_entry_id FROM sets WHERE session_id = ? AND deleted_at IS NULL',
    [id],
  );
  const { data: photos } = useQuery<PhotoRow>(
    `SELECT p.id, p.storage_path, p.visibility, p.is_cover,
       (SELECT u.status FROM photo_uploads u WHERE u.photo_id = p.id) AS upload_status
     FROM photos p WHERE p.session_id = ? AND p.deleted_at IS NULL ORDER BY p.created_at`,
    [id],
  );

  const session = sessions[0];
  const [notes, setNotes] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<'private' | 'friends' | null>(null);
  const [bodyWeight, setBodyWeight] = useState('');
  const [bwUnit, setBwUnit] = useState<'kg' | 'lb'>(profile?.default_unit ?? 'kg');
  const [planChanges, setPlanChanges] = useState<PlanChanges | null>(null);
  const [planDecision, setPlanDecision] = useState<'kept' | 'saved' | null>(null);
  const [busy, setBusy] = useState(false);
  const [hideGym, setHideGym] = useState<boolean | null>(null);
  const bests = useSessionBests(id);
  const muscleSets = useSessionMuscleSets(id);
  const groups = useMuscleGroups();

  const entries: SessionEntryLike[] = entryRows.map((e) => ({
    id: e.id,
    position: e.position,
    exerciseId: e.exercise_id,
    variationId: e.variation_id,
    planEntryId: e.plan_entry_id,
    swappedFromVariationId: e.swapped_from_variation_id,
    origin: e.origin,
    status: e.status,
  }));
  const entriesKey = JSON.stringify(entries);

  useEffect(() => {
    if (!session?.plan_id || !session.plan_exists || session.status !== 'active') return;
    readPlanEntries(db, session.plan_id).then((plan) =>
      setPlanChanges(planChangesFromSession(plan, entries)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entriesKey captures entries
  }, [session?.plan_id, session?.plan_exists, session?.status, entriesKey]);

  if (isLoading || !session) return <Loading />;

  const summary = summarizeSession(
    entries,
    setRows.map((s) => ({ sessionEntryId: s.session_entry_id })),
  );
  const currentNotes = notes ?? session.notes ?? '';
  const currentVisibility = visibility ?? session.visibility;
  const currentHideGym = hideGym ?? !!session.hide_gym;
  const unit = profile?.display_unit ?? 'kg';
  // Body map: primary muscles strong, secondary light (FR-070).
  const steps: Record<string, number> = {};
  for (const m of muscleSets.flatMap((x) =>
    variationMuscles(x.exerciseMuscles, x.variationMuscles),
  )) {
    const slug = groups.find((g) => g.id === m.muscleGroupId)?.slug;
    if (slug) steps[slug] = Math.max(steps[slug] ?? 0, m.role === 'primary' ? 3 : 1);
  }
  const perMuscle = [...setsPerMuscle(muscleSets, '0000-01-01', '9999-12-31')]
    .sort((a, b) => b[1] - a[1])
    .map(([mid, n]) => `${groups.find((g) => g.id === mid)?.name ?? 'Muscle'} ${formatSets(n)}`);
  const active = session.status === 'active';
  const started = new Date(session.started_at);
  const ended = session.ended_at ? new Date(session.ended_at) : active ? new Date() : null;

  async function addPhoto(source: 'camera' | 'library') {
    try {
      await addSessionPhoto(userId, id, source);
    } catch (e) {
      Alert.alert('Could not add the photo', e instanceof Error ? e.message : 'Try again.');
    }
  }

  async function done() {
    if (active && summary.sets === 0) {
      return Alert.alert('Discard empty session?', 'No sets were logged.', [
        { text: 'Keep logging', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: async () => {
            await deleteSession(id);
            router.dismissTo('/');
          },
        },
      ]);
    }
    const w = parseNumberInput(bodyWeight);
    if (w !== null && !bodyWeightValueSchema.safeParse(w).success) {
      return Alert.alert('Check your body weight', 'Enter a number like 72.5, or leave it empty.');
    }
    setBusy(true);
    try {
      if (w !== null) {
        await addBodyMetric(userId, {
          measuredOn: session!.local_date,
          weightValue: w,
          weightUnit: bwUnit,
          heightCm: null,
          sessionId: id,
        });
      }
      const fields = {
        notes: currentNotes.trim() || null,
        visibility: currentVisibility,
        hideGym: currentHideGym,
      };
      if (active) await finishSession(id, fields);
      else await updateSessionDetails(id, fields);
      router.dismissTo(active ? '/' : `/session/${id}`);
    } catch (e) {
      setBusy(false);
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    }
  }

  return (
    <Screen
      title={session.plan_name_snapshot ?? 'Session'}
      subtitle={
        <Text variant="small" tone="ink2">
          {formatShortDate(session.local_date)} · {localTime(started, session.timezone)}
          {ended ? `–${localTime(ended, session.timezone)}` : ''}
          {session.gym_name ? ` · ${session.gym_name}` : ''}
        </Text>
      }
      footer={<Button label={active ? 'Finish session' : 'Save'} onPress={done} loading={busy} />}
    >
      {bests.length > 0 ? (
        <View style={{ marginTop: space.l }}>
          <Text variant="h2">
            {bests.length} new {bests.length === 1 ? 'best' : 'bests'}
          </Text>
          {bests.map((b) => (
            <Row
              key={`${b.variationId}-${b.recordType}-${b.setId ?? 'session'}`}
              title={b.variationName}
              right={
                <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
                  <Tag label="PR" kind="accent" />
                  <Text variant="numS">{formatRecord(b, unit)}</Text>
                </View>
              }
            />
          ))}
        </View>
      ) : null}

      <Text variant="numM" style={{ marginTop: space.l }}>
        {summary.exercises} {summary.exercises === 1 ? 'exercise' : 'exercises'} · {summary.sets}{' '}
        {summary.sets === 1 ? 'set' : 'sets'}
        {summary.swapped ? ` · ${summary.swapped} swapped` : ''}
        {summary.skipped ? ` · ${summary.skipped} skipped` : ''}
      </Text>

      {Object.keys(steps).length > 0 ? (
        <Section title="Muscles">
          <BodyMap
            steps={steps}
            width={120}
            accessibilityLabel={`Muscles trained: ${perMuscle.join(', ')}`}
          />
          <Text variant="small" tone="ink2">
            {perMuscle.join('   ')}
          </Text>
        </Section>
      ) : null}

      {active && planChanges?.hasChanges ? (
        <Section title="Your plan">
          {planDecision === null ? (
            <>
              <Text style={{ marginBottom: space.m }}>
                You changed this session from {session.plan_name_snapshot}. Save these changes to
                the plan?
              </Text>
              <View style={{ flexDirection: 'row', gap: space.m }}>
                <Button
                  label="Keep plan as is"
                  onPress={() => setPlanDecision('kept')}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="secondary"
                  label="Save to plan"
                  style={{ flex: 1 }}
                  onPress={async () => {
                    await applyPlanChanges(userId, session.plan_id!, planChanges);
                    setPlanDecision('saved');
                  }}
                />
              </View>
            </>
          ) : (
            <Text tone="ink2">
              {planDecision === 'saved' ? 'Saved to the plan.' : 'The plan stays as it was.'}
            </Text>
          )}
        </Section>
      ) : null}

      <Section
        title="Photos"
        action={
          <Text variant="small" tone="ink3">
            {photos.length} of {MAX_PHOTOS}
          </Text>
        }
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
          {photos.map((p) => (
            <PhotoTile key={p.id} photo={p} sessionId={id} />
          ))}
        </View>
        {photos.length < MAX_PHOTOS ? (
          <View style={{ flexDirection: 'row', gap: space.l }}>
            <Button variant="text" label="Take photo" onPress={() => addPhoto('camera')} />
            <Button variant="text" label="Choose photo" onPress={() => addPhoto('library')} />
          </View>
        ) : null}
      </Section>

      <Section title="Notes">
        <Field
          value={currentNotes}
          onChangeText={setNotes}
          multiline
          accessibilityLabel="Session notes"
        />
      </Section>

      <Section title="Body weight (optional)">
        <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start' }}>
          <Field
            value={bodyWeight}
            onChangeText={setBodyWeight}
            keyboardType="decimal-pad"
            mono
            placeholder="72.4"
            accessibilityLabel="Body weight"
            style={{ flex: 1, marginBottom: 0 }}
          />
          <View style={{ width: 120 }}>
            <Segmented
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lb' },
              ]}
              value={bwUnit}
              onChange={setBwUnit}
              accessibilityLabel="Body weight unit"
            />
          </View>
        </View>
        <Text variant="small" tone="ink3" style={{ marginTop: space.xs }}>
          Always private.
        </Text>
      </Section>

      <Section title="Visibility">
        <Segmented
          options={[
            { value: 'private', label: 'Private' },
            { value: 'friends', label: 'Friends' },
          ]}
          value={currentVisibility}
          onChange={setVisibility}
          accessibilityLabel="Session visibility"
        />
        <Text variant="small" tone="ink2" style={{ marginTop: space.s }}>
          {currentVisibility === 'private'
            ? 'Only you can see this session.'
            : 'Your friends can see this session. Photos stay private unless you share them.'}
        </Text>
        {currentVisibility === 'friends' && session.gym_name ? (
          <View style={{ marginTop: space.m }}>
            <Segmented
              options={[
                { value: 'show', label: 'Show gym' },
                { value: 'hide', label: 'Hide gym' },
              ]}
              value={currentHideGym ? 'hide' : 'show'}
              onChange={(v) => setHideGym(v === 'hide')}
              accessibilityLabel="Gym name for friends"
            />
          </View>
        ) : null}
      </Section>

      <BuddyTagger sessionId={id} />
    </Screen>
  );
}

function PhotoTile({ photo, sessionId }: { photo: PhotoRow; sessionId: string }) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    photoUri(photo.id, photo.storage_path)
      .then(setUri)
      .catch(() => setUri(null));
  }, [photo.id, photo.storage_path]);
  const pending = photo.upload_status === 'pending';
  const failed = photo.upload_status === 'failed';
  return (
    <View style={{ width: 96 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={photo.is_cover ? 'Cover photo' : 'Photo. Make it the cover'}
        onPress={() => !photo.is_cover && setCoverPhoto(sessionId, photo.id)}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{ width: 96, height: 96, borderRadius: radius.sm }}
            contentFit="cover"
          />
        ) : (
          <View
            style={{ width: 96, height: 96, borderRadius: radius.sm, backgroundColor: colors.rule }}
          />
        )}
      </Pressable>
      <View style={{ flexDirection: 'row', gap: space.xs, marginTop: space.xs, flexWrap: 'wrap' }}>
        {photo.is_cover ? <Tag label="Cover" /> : null}
        {pending ? <Tag label="Pending" kind="muted" /> : null}
        {failed ? <Tag label="Not uploaded" kind="warn" /> : null}
      </View>
      <Button
        variant="text"
        label={photo.visibility === 'private' ? 'Private' : 'Friends'}
        accessibilityLabel={`Visibility ${photo.visibility}. Change`}
        onPress={() =>
          setPhotoVisibility(photo.id, photo.visibility === 'private' ? 'friends' : 'private')
        }
      />
      <Button
        variant="destructive"
        label="Remove"
        onPress={() => deletePhoto(sessionId, photo.id)}
      />
    </View>
  );
}
