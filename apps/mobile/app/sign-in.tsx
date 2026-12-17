import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Button, Field, Screen, Text } from '@/components/ui';
import { providerNames, signInWithProvider, type OAuthProvider } from '@/features/auth/oauth';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';

export default function SignIn() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<OAuthProvider | null>(null);

  async function withProvider(provider: OAuthProvider) {
    setError(null);
    setOauthBusy(provider);
    const message = await signInWithProvider(provider);
    setOauthBusy(null);
    if (message) setError(message);
  }

  async function submit() {
    setError(null);
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (e) {
      setError(
        /invalid/i.test(e.message)
          ? 'Email or password is wrong.'
          : 'Could not sign in. Check your connection and try again.',
      );
    }
  }

  return (
    <Screen title="Lymbr" back={false}>
      <Text tone="ink2" style={{ marginVertical: space.l }}>
        Your training log. Plans are a guide; the gym decides the day.
      </Text>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        error={error}
        onSubmitEditing={submit}
      />
      <Button label="Sign in" onPress={submit} loading={busy} disabled={!email || !password} />
      {env.authProviders.map((p) => (
        <Button
          key={p}
          variant="secondary"
          label={`Continue with ${providerNames[p]}`}
          onPress={() => withProvider(p)}
          loading={oauthBusy === p}
          disabled={oauthBusy !== null}
          style={{ marginTop: space.m }}
        />
      ))}
      <Button
        variant="text"
        label="Create an account"
        onPress={() => router.push('/sign-up')}
        style={{ marginTop: space.m }}
      />
    </Screen>
  );
}
