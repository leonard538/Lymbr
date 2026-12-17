import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { env } from './env';
import { secureStorage } from './secure-storage';

export const supabase = createClient(env.supabaseUrl, env.supabaseKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // OAuth on a phone returns a code to exchange (Google/Apple, FR-001).
    flowType: 'pkce',
  },
});

// Refresh tokens only while the app is in the foreground (Supabase guidance
// for React Native).
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** RPC errors carry a stable code in `hint` (api.md section 7.1). */
export function friendlyError(
  error: { message: string; hint?: string | null } | null | undefined,
): string {
  switch (error?.hint) {
    case 'USERNAME_TAKEN':
      return 'That username is taken.';
    case 'INVALID_USERNAME':
      return 'Use 3–20 characters: letters, numbers or _.';
    case 'INVALID_INPUT':
      return 'Some values were not accepted. Check them and try again.';
    default:
      return error?.message && /network|fetch/i.test(error.message)
        ? 'No connection. Try again when you are online.'
        : 'Something went wrong. Try again.';
  }
}
