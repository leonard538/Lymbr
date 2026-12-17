// Public settings only (rules.md section 3): Expo inlines EXPO_PUBLIC_* at
// build time. See apps/mobile/.env.example.

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `${name} is not set. Copy apps/mobile/.env.example to apps/mobile/.env and fill it in.`,
    );
  }
  return value;
}

export const env = {
  supabaseUrl: required('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabaseKey: required(
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ),
  powersyncUrl: required('EXPO_PUBLIC_POWERSYNC_URL', process.env.EXPO_PUBLIC_POWERSYNC_URL),
  /** NestJS API base, e.g. http://192.168.1.10:3000/v1. Needed only for account deletion. */
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
  /** OAuth providers enabled in Supabase Auth, e.g. "google,apple". Buttons show only for these. */
  authProviders: String(process.env.EXPO_PUBLIC_AUTH_PROVIDERS ?? '')
    .split(',')
    .map((p: string) => p.trim().toLowerCase())
    .filter((p: string): p is 'google' | 'apple' => p === 'google' || p === 'apple'),
};
