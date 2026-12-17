// Calendar (US6, design.md 8.5): a month of sessions as square cells. Swipe
// between months; the month name opens a month and year picker.
import { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  addDays,
  dayOfWeek,
  firstOfMonth,
  goalForWeek,
  lastOfMonth,
  monthGrid,
  monthLabel,
  monthOf,
  orderedWeekdays,
  shiftMonth,
  weekdayName,
  weekStartOf,
  type GoalRow,
  type YearMonth,
} from '@lymbr/shared';
import { PhotoThumb } from '@/components/PhotoThumb';
import { Sheet } from '@/components/Sheet';
import { Hairline, Screen, Text } from '@/components/ui';
import { today } from '@/db/actions';
import { useProfile } from '@/features/auth/AuthProvider';
import { useTheme } from '@/theme/theme';
import { gutter, radius, space, type as typeTokens } from '@/theme/tokens';

interface DaySession {
  id: string;
  local_date: string;
  status: string;
  plan_name_snapshot: string | null;
  cover: string | null;
}

const GAP = 2;
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export default function Calendar() {
  const router = useRouter();
  const { profile } = useProfile();
  const { width } = useWindowDimensions();
  const tz = profile?.timezone ?? 'UTC';
  const weekStart = profile?.week_start ?? 1;
  const date = today(tz);
  const [month, setMonth] = useState<YearMonth>(() => monthOf(date));
  const [picking, setPicking] = useState(false);
  const first = firstOfMonth(month);
  const last = lastOfMonth(month);

  const { data: sessions } = useQuery<DaySession>(
    `SELECT s.id, s.local_date, s.status, s.plan_name_snapshot,
       (SELECT p.id || '|' || p.storage_path FROM photos p WHERE p.session_id = s.id AND p.deleted_at IS NULL
          ORDER BY (p.id = s.cover_photo_id) DESC, p.is_cover DESC, p.created_at LIMIT 1) AS cover
     FROM sessions s WHERE s.deleted_at IS NULL AND s.local_date >= ? AND s.local_date <= ?
     ORDER BY s.started_at`,
    [first, last],
  );
  const { data: plans } = useQuery<{ name: string; schedule_days: string | null }>(
    `SELECT name, schedule_days FROM plans
     WHERE deleted_at IS NULL AND archived_at IS NULL AND schedule_days IS NOT NULL
     ORDER BY name COLLATE NOCASE`,
  );
  const { data: goalRows } = useQuery<{ effective_from: string; goal: number | null }>(
    'SELECT effective_from, goal FROM weekly_goals WHERE deleted_at IS NULL',
  );
  const { data: weekSessions } = useQuery<{ local_date: string }>(
    `SELECT local_date FROM sessions WHERE status = 'finished' AND deleted_at IS NULL
       AND local_date >= ? AND local_date <= ?`,
    [addDays(first, -6), addDays(last, 6)],
  );
  const { data: years } = useQuery<{ y: string | null }>(
    'SELECT MIN(substr(local_date, 1, 4)) AS y FROM sessions WHERE deleted_at IS NULL',
  );

  const byDay = useMemo(() => {
    const map = new Map<string, DaySession[]>();
    for (const s of sessions) map.set(s.local_date, [...(map.get(s.local_date) ?? []), s]);
    return map;
  }, [sessions]);
  const scheduledOn = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of plans) {
      for (const d of JSON.parse(p.schedule_days ?? '[]') as number[]) {
        if (!map.has(d)) map.set(d, p.name);
      }
    }
    return map;
  }, [plans]);

  // Weeks that start in this month and have begun, with a goal in effect.
  const weeks = useMemo(() => {
    const goals: GoalRow[] = goalRows.map((g) => ({
      effectiveFrom: g.effective_from,
      goal: g.goal,
    }));
    let total = 0;
    let met = 0;
    for (let w = weekStartOf(first, weekStart); w <= last && w <= date; w = addDays(w, 7)) {
      if (w < first) continue;
      const goal = goalForWeek(goals, w);
      if (goal === null) continue;
      total += 1;
      const end = addDays(w, 6);
      const done = weekSessions.filter((s) => s.local_date >= w && s.local_date <= end).length;
      if (done >= goal) met += 1;
    }
    return { total, met };
  }, [goalRows, weekSessions, first, last, date, weekStart]);

  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -40) setMonth((m) => shiftMonth(m, 1));
        else if (g.dx > 40) setMonth((m) => shiftMonth(m, -1));
      },
    }),
  ).current;

  const cell = Math.floor((width - gutter * 2 - GAP * 6) / 7);
  const days = orderedWeekdays(weekStart);
  const grid = monthGrid(month, weekStart);
  const count = sessions.length;
  const firstYear = Number(years[0]?.y ?? date.slice(0, 4));
  const yearList: number[] = [];
  for (let y = Math.min(firstYear, month.year); y <= Number(date.slice(0, 4)) + 1; y++)
    yearList.push(y);

  return (
    <Screen
      title="Calendar"
      back={false}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${monthLabel(month)}. Pick a month`}
          onPress={() => setPicking(true)}
          hitSlop={8}
        >
          <Text variant="bodyStrong">{monthLabel(month)}</Text>
        </Pressable>
      }
    >
      <View {...swipe.panHandlers} style={{ paddingTop: space.l }}>
        <View style={{ flexDirection: 'row', gap: GAP, marginBottom: space.xs }}>
          {days.map((d) => (
            <Text
              key={d}
              variant="label"
              tone="ink3"
              style={{ width: cell, textAlign: 'center' }}
              accessibilityLabel={weekdayName(d)}
            >
              {weekdayName(d).slice(0, 1)}
            </Text>
          ))}
        </View>
        {grid.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: GAP, marginBottom: GAP }}>
            {row.map((d, j) =>
              d === null ? (
                <View key={j} style={{ width: cell, height: cell }} />
              ) : (
                <DayCell
                  key={d}
                  date={d}
                  size={cell}
                  sessions={byDay.get(d) ?? []}
                  scheduled={d >= date ? (scheduledOn.get(dayOfWeek(d)) ?? null) : null}
                  isToday={d === date}
                  onPress={() => router.push(`/day/${d}`)}
                />
              ),
            )}
          </View>
        ))}
        <Hairline style={{ marginTop: space.m }} />
        <Text variant="small" tone="ink2" style={{ marginTop: space.s }}>
          {count} {count === 1 ? 'session' : 'sessions'} this month
          {weeks.total > 0 ? ` · ${weeks.met} of ${weeks.total} weeks met` : ''}
        </Text>
      </View>

      <Sheet visible={picking} title="Go to month" onClose={() => setPicking(false)}>
        <Text variant="label" tone="ink2">
          Year
        </Text>
        <View style={styles.wrap}>
          {yearList.map((y) => (
            <Chip
              key={y}
              label={String(y)}
              selected={y === month.year}
              onPress={() => setMonth((m) => ({ year: y, month: m.month }))}
            />
          ))}
        </View>
        <Text variant="label" tone="ink2" style={{ marginTop: space.l }}>
          Month
        </Text>
        <View style={styles.wrap}>
          {MONTH_NAMES.map((name, i) => (
            <Chip
              key={name}
              label={name}
              selected={i + 1 === month.month}
              onPress={() => {
                setMonth((m) => ({ year: m.year, month: i + 1 }));
                setPicking(false);
              }}
            />
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setMonth(monthOf(date));
            setPicking(false);
          }}
          style={{ marginTop: space.l, paddingVertical: space.s }}
        >
          <Text tone="accent" variant="bodyStrong">
            This month
          </Text>
        </Pressable>
      </Sheet>
    </Screen>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: colors.rule },
        selected ? { backgroundColor: colors.ink, borderColor: colors.ink } : null,
      ]}
    >
      <Text variant="bodyStrong" style={{ color: selected ? colors.bg : colors.ink2 }}>
        {label}
      </Text>
    </Pressable>
  );
}

function DayCell({
  date,
  size,
  sessions,
  scheduled,
  isToday,
  onPress,
}: {
  date: string;
  size: number;
  sessions: DaySession[];
  scheduled: string | null;
  isToday: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const day = String(Number(date.slice(8)));
  const first = sessions[0];
  const cover = sessions.map((s) => s.cover).find((c) => c !== null) ?? null;
  const [photoId, storagePath] = cover ? cover.split('|') : [null, null];
  const label = first
    ? `${date}. ${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}: ${sessions
        .map((s) => s.plan_name_snapshot ?? 'Session')
        .join(', ')}`
    : scheduled
      ? `${date}. ${scheduled} scheduled`
      : date;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cell,
        { width: size, height: size },
        first && !photoId ? { backgroundColor: colors.surface } : null,
        !first && scheduled
          ? { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.ruleStrong }
          : null,
        pressed ? { opacity: 0.7 } : null,
      ]}
    >
      {photoId && storagePath ? (
        <PhotoThumb
          photoId={photoId}
          storagePath={storagePath}
          size={size}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View
        style={[
          styles.dateTab,
          photoId ? { backgroundColor: colors.bg } : null,
          isToday ? { borderBottomWidth: 2, borderBottomColor: colors.ink } : null,
        ]}
      >
        <Text style={[typeTokens.numS, { color: first || isToday ? colors.ink : colors.ink3 }]}>
          {day}
        </Text>
      </View>
      {first && !photoId ? (
        <Text style={[typeTokens.numM, styles.center, { color: colors.ink }]}>
          {first.plan_name_snapshot
            ? first.plan_name_snapshot.trim().slice(0, 1).toUpperCase()
            : '·'}
        </Text>
      ) : null}
      {!first && scheduled ? (
        <Text style={[typeTokens.numM, styles.center, { color: colors.ink3 }]}>
          {scheduled.trim().slice(0, 1).toUpperCase()}
        </Text>
      ) : null}
      {sessions.length > 1 ? (
        <View style={[styles.badge, { backgroundColor: colors.ink }]}>
          <Text style={[typeTokens.numS, { color: colors.bg, fontSize: 10, lineHeight: 12 }]}>
            {sessions.length}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cell: { borderRadius: radius.sm, overflow: 'hidden', justifyContent: 'center' },
  dateTab: {
    position: 'absolute',
    top: 2,
    left: 2,
    paddingHorizontal: 2,
    borderRadius: 2,
  },
  center: { textAlign: 'center' },
  badge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    minWidth: 14,
    paddingHorizontal: 2,
    borderRadius: 2,
    alignItems: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.s },
  chip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minWidth: 64,
    alignItems: 'center',
  },
});
