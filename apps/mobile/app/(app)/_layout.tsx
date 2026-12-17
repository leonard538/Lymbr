import { Stack } from 'expo-router';
import { useTheme } from '@/theme/theme';

/** Every screen of a signed-in, onboarded user. */
export default function AppLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
  );
}
