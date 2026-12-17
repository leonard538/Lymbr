// Sign in with Google or Apple (FR-001) through Supabase Auth: the system
// browser signs in, returns to lymbr://auth/callback with a code, and the
// app exchanges it for a session (PKCE).
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

export type OAuthProvider = 'google' | 'apple';

export const providerNames: Record<OAuthProvider, string> = {
  google: 'Google',
  apple: 'Apple',
};

/** Returns an error message, or null when signed in or cancelled. */
export async function signInWithProvider(provider: OAuthProvider): Promise<string | null> {
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) return 'Could not start sign-in. Check your connection.';
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null;
  const { queryParams } = Linking.parse(result.url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) {
    const reason = queryParams?.error_description;
    return typeof reason === 'string'
      ? reason
      : `${providerNames[provider]} sign-in didn’t finish.`;
  }
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  return exchangeError ? 'Could not finish signing in. Try again.' : null;
}
