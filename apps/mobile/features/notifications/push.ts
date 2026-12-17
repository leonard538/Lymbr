// Push notifications for social events (api.md 4.8, 6.2). The phone registers
// its Expo push token with Supabase; the API sends through Expo Push. Tapping
// a notification opens the matching screen.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { routeForPush, type PushData } from './routes';

const CHANNEL = 'social';
let registeredToken: string | null = null;

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

/**
 * Registers this phone for pushes. Asks for permission only when `ask` is
 * true (from Settings); on app start it registers only if already allowed.
 * Returns why it could not, or null when registered.
 */
export async function registerForPush(userId: string, ask = false): Promise<string | null> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Friends',
      // eslint-disable-next-line import/namespace -- re-exported via export *, checked by tsc
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && ask) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return 'Notifications are turned off for Lymbr in system settings.';
  const id = projectId();
  if (!id) return 'Push isn’t set up for this build yet (no EAS project id).';
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const { error } = await supabase.from('push_tokens').upsert(
      {
        owner_id: userId,
        token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'token' },
    );
    if (error) return 'Could not register for notifications. Try again later.';
    registeredToken = token;
    return null;
  } catch {
    // Emulators and builds without push credentials can't get a token.
    return 'This device can’t receive push notifications.';
  }
}

/** On sign-out: this phone stops getting the account's pushes. */
export async function unregisterPush(): Promise<void> {
  if (!registeredToken) return;
  try {
    await supabase.from('push_tokens').delete().eq('token', registeredToken);
  } catch {
    // Offline: the API prunes tokens Expo reports as unregistered.
  }
  registeredToken = null;
}

/** Registers when allowed and routes notification taps, while signed in. */
export function usePush(userId: string | null) {
  useEffect(() => {
    if (!userId) return;
    void registerForPush(userId);
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data as PushData | undefined;
      const route = data ? routeForPush(data) : null;
      if (route) router.push(route as never);
    };
    void Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [userId]);
}
