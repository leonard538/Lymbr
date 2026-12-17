import {
  Archivo_400Regular,
  Archivo_600SemiBold,
  Archivo_700Bold,
} from '@expo-google-fonts/archivo';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { PowerSyncContext } from '@powersync/react-native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { Button, Loading, Text } from '@/components/ui';
import { db } from '@/db/database';
import { AuthProvider, signOut, useAuth, useProfile } from '@/features/auth/AuthProvider';
import { usePhotoUploader } from '@/features/photos/photos';
import { useReminderScheduler } from '@/features/reminders/reminders';
import { ThemeProvider, useTheme } from '@/theme/theme';
import { gutter, space } from '@/theme/tokens';

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Archivo_400Regular,
    Archivo_600SemiBold,
    Archivo_700Bold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
  });
  return (
    <PowerSyncContext.Provider value={db}>
      <ThemeProvider>
        <AuthProvider>{fontsLoaded ? <Gate /> : <Loading />}</AuthProvider>
      </ThemeProvider>
    </PowerSyncContext.Provider>
  );
}

function Gate() {
  const { session, loading } = useAuth();
  const { profile, isLoading } = useProfile();
  const { colors, dark } = useTheme();
  const signedIn = !!session;
  const onboarded = !!profile?.onboarded_at;
  usePhotoUploader(signedIn);
  useReminderScheduler(signedIn);

  if (loading) return <Loading />;

  // Signed in but the profile hasn't synced down yet (first launch).
  if (signedIn && !profile) {
    return isLoading ? (
      <Loading />
    ) : (
      <View
        style={{ flex: 1, justifyContent: 'center', padding: gutter, backgroundColor: colors.bg }}
      >
        <Text variant="h2">Getting your account ready</Text>
        <Text tone="ink2" style={{ marginTop: space.s }}>
          Lymbr needs a connection once to download your account and the exercise library. This can
          take a moment.
        </Text>
        <Button variant="text" label="Sign out" onPress={signOut} style={{ marginTop: space.l }} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="sign-up" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && onboarded}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
