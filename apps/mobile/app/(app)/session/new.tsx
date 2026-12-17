// Log a past session (FR-037): pick the date, start time and a plan (or
// none); the session opens ready to fill in.
import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { addDays, firstError, parseNumberInput, sessionDateInputSchema } from '@lymbr/shared';
import { Button, Field, Row, Screen, Section, Text } from '@/components/ui';
import { startSession, today } from '@/db/actions';
import { db } from '@/db/database';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { space } from '@/theme/tokens';

export default function PastSession() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const userId = useUserId();
  const { profile } = useProfile();
  const tz = profile?.timezone ?? 'UTC';
  const [date, setDate] = useState(params.date ?? addDays(today(tz), -1));
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState('60');
  const [planId, setPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: plans } = useQuery<{ id: string; name: string }>(
    'SELECT id, name FROM plans WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY name COLLATE NOCASE',
  );

  async function start() {
    const parsed = sessionDateInputSchema.safeParse({
      localDate: date.trim(),
      startTime: time.trim(),
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    const duration = parseNumberInput(minutes);
    if (duration === null || Number.isNaN(duration) || duration <= 0 || duration > 600) {
      return setError('Enter a duration in minutes, e.g. 60.');
    }
    const id = await startSession(
      userId,
      tz,
      planId ? { kind: 'plan', planId } : { kind: 'empty' },
      parsed.data,
    );
    // A past session's end is its start plus the duration, not "now".
    await db.execute(
      `UPDATE sessions SET ended_at = strftime('%Y-%m-%dT%H:%M:%fZ', started_at, ?) WHERE id = ?`,
      [`+${Math.round(duration)} minutes`, id],
    );
    router.replace(`/session/${id}`);
  }

  return (
    <Screen title="Log a past session" footer={<Button label="Start logging" onPress={start} />}>
      <View style={{ marginTop: space.l }}>
        <Field
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={(v) => {
            setDate(v);
            setError(null);
          }}
          mono
        />
        <View style={{ flexDirection: 'row', gap: space.m }}>
          <Field
            label="Start time (HH:MM)"
            value={time}
            onChangeText={(v) => {
              setTime(v);
              setError(null);
            }}
            mono
            style={{ flex: 1 }}
          />
          <Field
            label="Minutes"
            value={minutes}
            onChangeText={setMinutes}
            keyboardType="number-pad"
            mono
            style={{ flex: 1 }}
          />
        </View>
        {error ? <Text tone="danger">{error}</Text> : null}
        <Text variant="small" tone="ink3">
          Times are in {tz}.
        </Text>
      </View>
      <Section title="From a plan (optional)">
        <Row title="No plan" selected={planId === null} onPress={() => setPlanId(null)} />
        {plans.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            selected={planId === p.id}
            onPress={() => setPlanId(p.id)}
          />
        ))}
      </Section>
    </Screen>
  );
}
