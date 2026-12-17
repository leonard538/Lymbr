// Settings (FR-003, FR-004, FR-006): units, week start, weekly goal,
// username, changes that couldn't sync, sign out, delete account.
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { useQuery } from '@powersync/react-native';
import { orderedWeekdays, usernameSchema, weekdayName, firstError } from '@lymbr/shared';
import { Button, Field, Row, Screen, Section, Segmented, Text } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { updateProfile } from '@/db/actions';
import { db } from '@/db/database';
import { signOut, useAuth, useProfile, useUserId } from '@/features/auth/AuthProvider';
import { retryFailedPhotos } from '@/features/photos/photos';
import { env } from '@/lib/env';
import { friendlyError, supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';

interface FailedRow {
  id: string;
  table_name: string;
  op: string;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
}

export default function Settings() {
  const userId = useUserId();
  const { session } = useAuth();
  const { profile } = useProfile();
  const [username, setUsername] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSaved, setUsernameSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { data: failed } = useQuery<FailedRow>(
    'SELECT * FROM failed_uploads ORDER BY created_at DESC',
  );
  const { data: failedPhotos } = useQuery<{ n: number }>(
    "SELECT COUNT(*) AS n FROM photo_uploads WHERE status = 'failed'",
  );

  if (!profile) return null;
  const currentUsername = username ?? profile.username ?? '';

  async function saveUsername() {
    const parsed = usernameSchema.safeParse(currentUsername);
    if (!parsed.success) return setUsernameError(firstError(parsed.error));
    setBusy(true);
    // Needs a connection: the server checks it is free (api.md 4.1).
    const { error } = await supabase.rpc('update_profile', { p_username: parsed.data });
    setBusy(false);
    if (error) return setUsernameError(friendlyError(error));
    setUsernameError(null);
    setUsernameSaved(true);
  }

  return (
    <Screen
      title="Settings"
      subtitle={
        <Text variant="small" tone="ink2">
          {session?.user.email}
        </Text>
      }
    >
      <Section title="Username">
        <Field
          value={currentUsername}
          onChangeText={(v) => {
            setUsername(v);
            setUsernameError(null);
            setUsernameSaved(false);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          error={usernameError}
          helper={
            usernameSaved ? 'Saved.' : 'Friends find you by this. Needs a connection to change.'
          }
          accessibilityLabel="Username"
        />
        <Button
          variant="secondary"
          label="Save username"
          onPress={saveUsername}
          loading={busy}
          disabled={currentUsername === profile.username}
        />
      </Section>

      <Section title="Units">
        <Text variant="small" tone="ink2" style={{ marginBottom: space.s }}>
          New sets start in
        </Text>
        <Segmented
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
          value={profile.default_unit}
          onChange={(u) => updateProfile(userId, { default_unit: u })}
          accessibilityLabel="Default unit for new sets"
        />
        <Text variant="small" tone="ink2" style={{ marginTop: space.l, marginBottom: space.s }}>
          Show totals and body weight in
        </Text>
        <Segmented
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
          value={profile.display_unit}
          onChange={(u) => updateProfile(userId, { display_unit: u })}
          accessibilityLabel="Display unit"
        />
      </Section>

      <Section title="Week starts on">
        <Segmented
          options={orderedWeekdays(1).map((d) => ({ value: d, label: weekdayName(d).slice(0, 3) }))}
          value={profile.week_start ?? 1}
          onChange={(d) => updateProfile(userId, { week_start: d })}
          accessibilityLabel="First day of the week"
        />
      </Section>

      <Section title="Weekly goal">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l }}>
          <Button
            variant="secondary"
            label="−"
            accessibilityLabel="Fewer sessions"
            onPress={() =>
              updateProfile(userId, { weekly_goal: Math.max(1, (profile.weekly_goal ?? 3) - 1) })
            }
          />
          <Text variant="numL">{profile.weekly_goal ?? '—'}</Text>
          <Button
            variant="secondary"
            label="+"
            accessibilityLabel="More sessions"
            onPress={() =>
              updateProfile(userId, { weekly_goal: Math.min(14, (profile.weekly_goal ?? 2) + 1) })
            }
          />
          <Text tone="ink2">sessions a week</Text>
        </View>
      </Section>

      {failed.length > 0 || (failedPhotos[0]?.n ?? 0) > 0 ? (
        <Section title="Couldn’t sync">
          <Text variant="small" tone="ink2" style={{ marginBottom: space.s }}>
            The server refused these changes. They stay on this phone only.
          </Text>
          {failed.map((f) => (
            <Row
              key={f.id}
              title={`${f.op === 'DELETE' ? 'Delete' : 'Change'} in ${f.table_name.replace(/_/g, ' ')}`}
              detail={f.error_message ?? f.error_code ?? undefined}
              right={
                <Button
                  variant="text"
                  label="Dismiss"
                  onPress={() => db.execute('DELETE FROM failed_uploads WHERE id = ?', [f.id])}
                />
              }
            />
          ))}
          {(failedPhotos[0]?.n ?? 0) > 0 ? (
            <Row
              title={`${failedPhotos[0]!.n} photo${failedPhotos[0]!.n === 1 ? '' : 's'} not uploaded`}
              right={<Button variant="text" label="Retry" onPress={() => retryFailedPhotos()} />}
            />
          ) : null}
        </Section>
      ) : null}

      <Section title="Exercise data">
        <Text variant="small" tone="ink2">
          Exercise library from wger (wger.de), licensed CC-BY-SA. Each variation lists its own
          licence and author.
        </Text>
        <Button
          variant="text"
          label="Open wger.de"
          onPress={() => Linking.openURL('https://wger.de')}
        />
      </Section>

      <Section title="Account">
        <Button
          variant="secondary"
          label="Sign out"
          onPress={() =>
            Alert.alert(
              'Sign out?',
              'This phone’s copy of your data is removed. Changes not yet synced are lost.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
              ],
            )
          }
        />
        <Button
          variant="destructive"
          label="Delete account"
          onPress={() => setDeleting(true)}
          style={{ marginTop: space.l }}
        />
      </Section>

      <DeleteAccountSheet
        visible={deleting}
        email={session?.user.email ?? ''}
        onClose={() => setDeleting(false)}
      />
    </Screen>
  );
}

/** Re-enter the password, then the API deletes everything (FR-006, api.md). */
function DeleteAccountSheet({
  visible,
  email,
  onClose,
}: {
  visible: boolean;
  email: string;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!env.apiUrl) return setError('Account deletion needs EXPO_PUBLIC_API_URL to be set.');
    setBusy(true);
    setError(null);
    try {
      // Signing in again gives a fresh token; the API refuses old ones.
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authError || !data.session) throw new Error('That password is not right.');
      const res = await fetch(`${env.apiUrl.replace(/\/$/, '')}/account`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (res.status !== 204) throw new Error('The account could not be deleted. Try again.');
      await signOut();
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof Error && e.message !== 'Network request failed'
          ? e.message
          : 'No connection. Try again when you are online.',
      );
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Delete account">
      <Text style={{ marginBottom: space.m }}>
        This deletes your account, sessions, plans, photos and body data for good. It can’t be
        undone.
      </Text>
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        error={error}
        autoCapitalize="none"
      />
      <Button
        variant="destructive"
        label="Delete my account"
        onPress={confirm}
        loading={busy}
        disabled={!password}
      />
      <Button variant="text" label="Cancel" onPress={onClose} />
    </Sheet>
  );
}
