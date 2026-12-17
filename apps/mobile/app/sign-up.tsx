import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Button, Field, Screen, Text } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';

export default function SignUp() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    setBusy(true);
    const { data, error: e } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          display_name: name.trim() || undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      },
    });
    setBusy(false);
    if (e) {
      setError(
        /registered|exists/i.test(e.message)
          ? 'An account with this email already exists.'
          : e.message,
      );
      return;
    }
    // With email confirmation on (hosted projects), there is no session yet.
    if (!data.session) setNotice('Check your email to confirm your account, then sign in.');
  }

  return (
    <Screen title="Create account">
      {notice ? (
        <>
          <Text style={{ marginVertical: space.l }}>{notice}</Text>
          <Button label="Back to sign in" onPress={() => router.back()} />
        </>
      ) : (
        <>
          <Text tone="ink2" style={{ marginVertical: space.l }}>
            Everything you log is private unless you choose to share it.
          </Text>
          <Field
            label="Name"
            value={name}
            onChangeText={setName}
            autoComplete="name"
            textContentType="name"
          />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            helper="At least 8 characters."
            error={error}
          />
          <Button
            label="Create account"
            onPress={submit}
            loading={busy}
            disabled={!email || !password}
          />
        </>
      )}
    </Screen>
  );
}
