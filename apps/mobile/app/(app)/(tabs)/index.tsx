// Today (design.md 8.1). Suggests plans scheduled today (FR-024) without ever
// marking anything as missed (FR-025); shows the week's goal, the streak
// (FR-090–092) and recovery at a glance.
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  dayOfWeek,
  formatLongDate,
  formatRecovery,
  formatSchedule,
  formatShortDate,
  formatStreak,
  localTime,
  plansScheduledOn,
} from '@lymbr/shared';
import { Avatar } from '@/components/BodyMap';
import { Button, Empty, Row, Screen, Section, Text } from '@/components/ui';
import { startSession, today, type SessionSource } from '@/db/actions';
import { ensureGoalHistory } from '@/db/wellness';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { useMuscleGroups, useRecovery, useStreak } from '@/features/progress/data';
import { SyncLine } from '@/features/sync/SyncLine';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

interface PlanItem {
  id: string;
  name: string;
  schedule_days: string | null;
  entry_count: number;
  last_done: string | null;
  last_gym: string | null;
}

/** A session open this long is probably forgotten (flows.md 2). */
const STALE_HOURS = 4;

export default function Today() {
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const { colors } = useTheme();
  const [starting, setStarting] = useState(false);
  const [staleDismissed, setStaleDismissed] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  // Recovery and the stale-session check use the time the tab was last shown.
  useFocusEffect(useCallback(() => setNow(new Date()), []));
  const tz = profile?.timezone ?? 'UTC';
  const weekStart = profile?.week_start ?? 1;
  const date = today(tz);

  const { data: active } = useQuery<{
    id: string;
    plan_name_snapshot: string | null;
    started_at: string;
    gym_name: string | null;
  }>(
    `SELECT s.id, s.plan_name_snapshot, s.started_at, g.name AS gym_name FROM sessions s
     LEFT JOIN gyms g ON g.id = s.gym_id
     WHERE s.status = 'active' AND s.deleted_at IS NULL ORDER BY s.started_at DESC LIMIT 1`,
  );
  const { data: plans } = useQuery<PlanItem>(
    `SELECT p.id, p.name, p.schedule_days,
       (SELECT COUNT(*) FROM plan_entries e WHERE e.plan_id = p.id AND e.deleted_at IS NULL) AS entry_count,
       (SELECT MAX(s.local_date) FROM sessions s WHERE s.plan_id = p.id AND s.deleted_at IS NULL AND s.status = 'finished') AS last_done,
       (SELECT g.name FROM sessions s JOIN gyms g ON g.id = s.gym_id WHERE s.plan_id = p.id AND s.deleted_at IS NULL
          AND s.status = 'finished' ORDER BY s.local_date DESC LIMIT 1) AS last_gym
     FROM plans p WHERE p.deleted_at IS NULL AND p.archived_at IS NULL ORDER BY p.name COLLATE NOCASE`,
  );
  const { data: lastSession } = useQuery<{ id: string }>(
    `SELECT id FROM sessions WHERE status = 'finished' AND deleted_at IS NULL
     ORDER BY started_at DESC LIMIT 1`,
  );
  const { week, streak, hasGoals } = useStreak(date, weekStart);
  const recovery = useRecovery(date, now);
  const groups = useMuscleGroups();

  // Goals set before weekly_goals existed: record them once.
  useEffect(() => {
    if (profile?.weekly_goal && !hasGoals) {
      void ensureGoalHistory(
        userId,
        profile.weekly_goal,
        (profile.onboarded_at ?? date).slice(0, 10),
        weekStart,
      );
    }
  }, [profile?.weekly_goal, profile?.onboarded_at, hasGoals, userId, date, weekStart]);

  const parsed = plans.map((p) => ({
    ...p,
    days: p.schedule_days ? (JSON.parse(p.schedule_days) as number[]) : [],
  }));
  const scheduled = plansScheduledOn(
    parsed.map((p) => ({ ...p, scheduleDays: p.days, archived: false })),
    dayOfWeek(date),
  );
  const current = active[0];
  const staleHours = current ? (now.getTime() - Date.parse(current.started_at)) / 3_600_000 : 0;
  const stale = current && staleHours >= STALE_HOURS && staleDismissed !== current.id;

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

  // Muscles trained in the last days, least recovered first (design.md 8.1).
  const recent = [...recovery.values()]
    .sort((a, b) => b.hoursLeft - a.hoursLeft || b.lastTrainedAt.localeCompare(a.lastTrainedAt))
    .slice(0, 3);
  const nameOf = (id: number) => groups.find((g) => g.id === id)?.name ?? 'Muscle';
  const goal = week.goal;
  const streakText = formatStreak(streak.current);

  return (
    <Screen
      title="Today"
      back={false}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile and settings"
          onPress={() => router.push('/settings')}
          hitSlop={8}
        >
          <Avatar name={profile?.display_name ?? profile?.username ?? '?'} />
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
      {stale ? (
        <View
          style={{
            marginTop: space.l,
            padding: space.m,
            borderWidth: 1,
            borderColor: colors.warn,
            borderRadius: radius.md,
          }}
        >
          <Text>
            {current.plan_name_snapshot ?? 'Your session'} started {Math.floor(staleHours)} hours
            ago. Still training?
          </Text>
          <View style={{ flexDirection: 'row', gap: space.l }}>
            <Button
              variant="text"
              label="Finish it"
              onPress={() => router.push(`/session/finish/${current.id}`)}
            />
            <Button
              variant="text"
              label="Keep going"
              onPress={() => setStaleDismissed(current.id)}
            />
          </View>
        </View>
      ) : null}

      <Section title="This week">
        {goal ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="bodyStrong">
                {week.done} of {goal} {goal === 1 ? 'session' : 'sessions'}
              </Text>
              {streakText ? <Text tone="ink2">{streakText}</Text> : null}
            </View>
            <View
              accessibilityLabel={`${week.done} of ${goal} sessions this week`}
              style={{ flexDirection: 'row', gap: space.xs, marginTop: space.s }}
            >
              {Array.from({ length: Math.max(goal, week.done) }, (_, i) => (
                <View
                  key={i}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 2,
                    borderWidth: 1,
                    borderColor: week.met ? colors.accent : colors.ink,
                    backgroundColor:
                      i < week.done ? (week.met ? colors.accent : colors.ink) : 'transparent',
                  }}
                />
              ))}
            </View>
          </>
        ) : (
          <Empty
            text={`${week.done} ${week.done === 1 ? 'session' : 'sessions'} this week. No weekly goal set.`}
            action={
              <Button variant="text" label="Set a goal" onPress={() => router.push('/settings')} />
            }
          />
        )}
      </Section>

      {current ? (
        <Section title="In session">
          <Row
            title={current.plan_name_snapshot ?? 'Session'}
            detail={[current.gym_name, `Since ${localTime(new Date(current.started_at), tz)}`]
              .filter(Boolean)
              .join(' · ')}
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
                    p.last_done
                      ? `Last done ${formatShortDate(p.last_done)}${p.last_gym ? ` · ${p.last_gym}` : ''}`
                      : 'Not done yet'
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
        title="Recovery"
        action={<Button variant="text" label="See all" onPress={() => router.push('/muscles')} />}
      >
        {recent.length === 0 ? (
          <Text tone="ink2">Nothing trained in the last days.</Text>
        ) : (
          recent.map((r) => (
            <Row
              key={r.muscleGroupId}
              title={nameOf(r.muscleGroupId)}
              right={formatRecovery(r)}
              onPress={() => router.push('/muscles')}
            />
          ))
        )}
      </Section>

      <Section
        title="Your plans"
        action={<Button variant="text" label="See all" onPress={() => router.push('/plans')} />}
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
              right={formatSchedule(p.days, weekStart)}
              onPress={() => router.push(`/plans/${p.id}`)}
              accessibilityLabel={`Plan ${p.name}`}
            />
          ))
        )}
      </Section>

      <Section title="More">
        <Row title="Gyms" detail="Equipment at each gym" onPress={() => router.push('/gyms')} />
        <Row
          title="Body"
          detail="Weight, nutrition and recovery"
          onPress={() => router.push('/body')}
        />
        <Row title="Exercise library" onPress={() => router.push('/library')} />
        <Row
          title="History"
          detail="Past sessions, repeat or edit them"
          onPress={() => router.push('/history')}
        />
      </Section>
    </Screen>
  );
}
