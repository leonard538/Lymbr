// Text-only tab bar (design.md 7.1) with the active session bar above it
// (7.2). No icons; the active tab has a 2 px accent bar above its label.
import { Pressable, StyleSheet, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@powersync/react-native';
import { localTime } from '@lymbr/shared';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { gutter, space } from '@/theme/tokens';

const LABELS: Record<string, string> = {
  index: 'Today',
  calendar: 'Calendar',
  progress: 'Progress',
  friends: 'Friends',
};

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
      tabBar={(props) => (
        <TabBar
          index={props.state.index}
          routes={props.state.routes}
          onPress={(key) => props.navigateToTab(key)}
        />
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="calendar" />
      <Tabs.Screen name="progress" />
      <Tabs.Screen name="friends" />
    </Tabs>
  );
}

function TabBar({
  index,
  routes,
  onPress,
}: {
  index: number;
  routes: { key: string; name: string }[];
  onPress: (routeKey: string) => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: colors.bg }}>
      <ActiveSessionBar />
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          { borderTopColor: colors.rule, paddingBottom: insets.bottom + space.xs },
        ]}
      >
        {routes.map((route, i) => {
          const active = i === index;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onPress(route.key)}
              style={styles.tab}
            >
              <View
                style={[styles.marker, { backgroundColor: active ? colors.accent : 'transparent' }]}
              />
              <Text variant="label" tone={active ? 'ink' : 'ink3'}>
                {LABELS[route.name] ?? route.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** "IN SESSION  Push Day · Gym B · since 9:12   Open" — a start time, never a timer. */
function ActiveSessionBar() {
  const router = useRouter();
  const { colors } = useTheme();
  const { data } = useQuery<{
    id: string;
    plan_name_snapshot: string | null;
    started_at: string;
    timezone: string;
    gym_name: string | null;
  }>(
    `SELECT s.id, s.plan_name_snapshot, s.started_at, s.timezone, g.name AS gym_name
     FROM sessions s LEFT JOIN gyms g ON g.id = s.gym_id
     WHERE s.status = 'active' AND s.deleted_at IS NULL ORDER BY s.started_at DESC LIMIT 1`,
  );
  const s = data[0];
  if (!s) return null;
  const detail = [
    s.plan_name_snapshot ?? 'Session',
    s.gym_name,
    `since ${localTime(new Date(s.started_at), s.timezone)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`In session: ${detail}. Open`}
      onPress={() => router.push(`/session/${s.id}`)}
      style={[styles.session, { borderTopColor: colors.rule, backgroundColor: colors.surface }]}
    >
      <Text variant="label" tone="accent">
        In session
      </Text>
      <Text variant="small" tone="ink2" numberOfLines={1} style={{ flex: 1 }}>
        {detail}
      </Text>
      <Text variant="bodyStrong">Open</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tab: { flex: 1, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  marker: { position: 'absolute', top: 0, left: '20%', right: '20%', height: 2 },
  session: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: gutter,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
