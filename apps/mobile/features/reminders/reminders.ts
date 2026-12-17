// Plan reminders (FR-026): local weekly notifications, off by default, set
// from each plan's schedule. They work offline (api.md 6.2).
import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useQuery } from '@powersync/react-native';
import { planReminders } from '@lymbr/shared';

const CHANNEL = 'plan-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function ensureReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Plan reminders',
      // Re-exported via `export *`, which eslint-plugin-import can't follow; tsc checks it.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

interface ReminderPlanRow {
  id: string;
  name: string;
  schedule_days: string | null;
  reminder_enabled: number;
  reminder_time: string | null;
  archived_at: string | null;
}

/** Re-schedules every reminder whenever plans change. */
export function useReminderScheduler(enabled: boolean) {
  const { data } = useQuery<ReminderPlanRow>(
    `SELECT id, name, schedule_days, reminder_enabled, reminder_time, archived_at FROM plans
     WHERE deleted_at IS NULL AND reminder_enabled = 1`,
  );
  const key = JSON.stringify(data);
  useEffect(() => {
    if (!enabled) return;
    (async () => {
      const wanted = data.flatMap((p) =>
        planReminders({
          scheduleDays: p.schedule_days ? (JSON.parse(p.schedule_days) as number[]) : [],
          reminderEnabled: p.reminder_enabled === 1,
          reminderTime: p.reminder_time,
          archived: p.archived_at !== null,
        }).map((r) => ({ ...r, plan: p.name })),
      );
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (wanted.length === 0) return;
      const { granted } = await Notifications.getPermissionsAsync();
      if (!granted) return;
      for (const r of wanted) {
        await Notifications.scheduleNotificationAsync({
          content: { title: r.plan, body: 'Scheduled for today. Start it whenever you are ready.' },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: r.weekday,
            hour: r.hour,
            minute: r.minute,
            channelId: CHANNEL,
          },
        });
      }
    })().catch((e: unknown) => console.warn('Could not schedule reminders', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the plan rows
  }, [enabled, key]);
}
