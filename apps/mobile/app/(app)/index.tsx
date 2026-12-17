// Today (design.md 8.1). Suggests plans scheduled today (FR-024) without
// ever marking anything as missed (FR-025).
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  dayOfWeek,
  formatLongDate,
  formatSchedule,
  formatShortDate,
  localTime,
  plansScheduledOn,
} from '@lymbr/shared';
import { Button, Empty, Row, Screen, Section, Text } from '@/components/ui';
import { startSession, today, type SessionSource } from '@/db/actions';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { SyncLine } from '@/features/sync/SyncLine';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

interface PlanItem {
  id: string;
  name: string;
  schedule_days: string | null;
  entry_count: number;
  last_done: string | null;
}

export default function Today() {
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const { colors } = useTheme();
  const [starting, setStarting] = useState(false);
  const tz = profile?.timezone ?? 'UTC';
  const date = today(tz);

  const { data: active } = useQuery<{
    id: string;
    plan_name_snapshot: string | null;
    started_at: string;
  }>(
    `SELECT id, plan_name_snapshot, started_at FROM sessions
     WHERE status = 'active' AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1`,
  );
  const { data: plans } = useQuery<PlanItem>(
    `SELECT p.id, p.name, p.schedule_days,
       (SELECT COUNT(*) FROM plan_entries e WHERE e.plan_id = p.id AND e.deleted_at IS NULL) AS entry_count,
       (SELECT MAX(s.local_date) FROM sessions s WHERE s.plan_id = p.id AND s.deleted_at IS NULL AND s.status = 'finished') AS last_done
     FROM plans p WHERE p.deleted_at IS NULL AND p.archived_at IS NULL ORDER BY p.name COLLATE NOCASE`,
  );
  const { data: lastSession } = useQuery<{
    id: string;
    plan_name_snapshot: string | null;
    local_date: string;
  }>(
    `SELECT id, plan_name_snapshot, local_date FROM sessions WHERE status = 'finished' AND deleted_at IS NULL
     ORDER BY started_at DESC LIMIT 1`,
  );

  const parsed = plans.map((p) => ({
    ...p,
    days: p.schedule_days ? (JSON.parse(p.schedule_days) as number[]) : [],
  }));
  const scheduled = plansScheduledOn(
    parsed.map((p) => ({ ...p, scheduleDays: p.days, archived: false })),
    dayOfWeek(date),
  );
  const current = active[0];

  async function start(source: SessionSource) {
    if (starting) return;
    setStarting(true);
    try {
      const id = await startSession(userId, tz, source);
      router.push(`/session/${id}`);
    } catch (e) {
      Alert.alert('Could not start the session', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setStarting(false);
    }
  }

  const initials = (profile?.display_name ?? profile?.username ?? '?')
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <Screen
      title="Today"
      back={false}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile and settings"
          onPress={() => router.push('/settings')}
          style={{
            width: 32,
            height: 32,
            borderRadius: radius.sm,
            backgroundColor: colors.rule,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="label">{initials}</Text>
        </Pressable>
      }
      subtitle={
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="small" tone="ink2">
            {formatLongDate(date)}
          </Text>
          <SyncLine />
        </View>
      }
    >
      {current ? (
        <Section title="In session">
          <Row
            title={current.plan_name_snapshot ?? 'Session'}
            detail={`Since ${localTime(new Date(current.started_at), tz)}`}
            right={<Text variant="bodyStrong">Open</Text>}
            onPress={() => router.push(`/session/${current.id}`)}
            accessibilityLabel="Open the session in progress"
          />
        </Section>
      ) : (
        <Section title={scheduled.length ? 'Scheduled today' : 'Start'}>
          {scheduled.length === 0 ? (
            <Text tone="ink2" style={{ marginBottom: space.m }}>
              No plan scheduled today.
            </Text>
          ) : (
            scheduled.map((p) => (
              <View key={p.id} style={{ marginBottom: space.l }}>
                <Row
                  title={<Text variant="h2">{p.name}</Text>}
                  detail={
                    p.last_done ? `Last done ${formatShortDate(p.last_done)}` : 'Not done yet'
                  }
                  right={`${p.entry_count} ${p.entry_count === 1 ? 'exercise' : 'exercises'}`}
                />
                <Button
                  label="Start session"
                  onPress={() => start({ kind: 'plan', planId: p.id })}
                  loading={starting}
                  style={{ marginTop: space.m }}
                />
              </View>
            ))
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Button
              variant="text"
              label="Start empty session"
              onPress={() => start({ kind: 'empty' })}
              disabled={starting}
            />
            {lastSession[0] ? (
              <Button
                variant="text"
                label="Repeat last session"
                onPress={() => start({ kind: 'repeat', sessionId: lastSession[0]!.id })}
                disabled={starting}
              />
            ) : null}
          </View>
          <Button
            variant="text"
            label="Log a past session"
            onPress={() => router.push('/session/new')}
          />
        </Section>
      )}

      <Section
        title="Your plans"
        action={<Button variant="text" label="All plans" onPress={() => router.push('/plans')} />}
      >
        {parsed.length === 0 ? (
          <Empty
            text="No plans yet."
            action={
              <Button
                variant="secondary"
                label="Create a plan"
                onPress={() => router.push('/plans')}
              />
            }
          />
        ) : (
          parsed.map((p) => (
            <Row
              key={p.id}
              title={p.name}
              right={formatSchedule(p.days, profile?.week_start ?? 1)}
              onPress={() => router.push(`/plans/${p.id}`)}
              accessibilityLabel={`Plan ${p.name}`}
            />
          ))
        )}
        {!current && parsed.length > 0 && scheduled.length === 0 ? (
          <Text variant="small" tone="ink3" style={{ marginTop: space.s }}>
            Open a plan to start it.
          </Text>
        ) : null}
      </Section>

      <Section title="More">
        <Row title="Exercise library" onPress={() => router.push('/library')} />
        <Row title="Body weight" onPress={() => router.push('/body')} />
        <Row
          title="History"
          detail="Past sessions, repeat or edit them"
          onPress={() => router.push('/history')}
        />
      </Section>
    </Screen>
  );
}
