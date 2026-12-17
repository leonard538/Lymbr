// Onboarding (US4 scenario 1, FR-003, flows.md 1, design.md 8.15): one
// question per screen; every step except the username can be skipped, and
// skipping the username keeps the temporary one.
import { useState } from 'react';
import { View } from 'react-native';
import {
  bodyWeightValueSchema,
  heightCmSchema,
  orderedWeekdays,
  parseNumberInput,
  usernameSchema,
  weekdayName,
} from '@lymbr/shared';
import { Button, Field, Screen, Segmented, Text } from '@/components/ui';
import { addBodyMetric, today, updateProfile } from '@/db/actions';
import { setWeeklyGoal } from '@/db/wellness';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { friendlyError, supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';

const STEPS = ['username', 'height', 'weight', 'units', 'goal', 'week'] as const;

export default function Onboarding() {
  const userId = useUserId();
  const { profile } = useProfile();
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [username, setUsername] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg');
  const [goal, setGoal] = useState<number | null>(null);
  const [weekStart, setWeekStart] = useState(1);

  const current = STEPS[step]!;
  const next = () => {
    setError(null);
    setStep((s) => s + 1);
  };

  async function finish(fields: { weekStart: number }) {
    setBusy(true);
    try {
      const h = parseNumberInput(height);
      const w = parseNumberInput(weight);
      if (h !== null || w !== null) {
        await addBodyMetric(userId, {
          measuredOn: today(deviceTz),
          weightValue: w,
          weightUnit: unit,
          heightCm: h,
        });
      }
      await updateProfile(userId, {
        default_unit: unit,
        display_unit: unit,
        week_start: fields.weekStart,
        timezone: deviceTz,
        weekly_goal: goal,
        onboarded_at: new Date().toISOString(),
      });
      // The goal's history starts this week (FR-090).
      if (goal !== null) await setWeeklyGoal(userId, goal, today(deviceTz), fields.weekStart);
    } finally {
      setBusy(false);
    }
  }

  async function continueStep() {
    setError(null);
    if (current === 'username') {
      const parsed = usernameSchema.safeParse(username);
      if (!parsed.success) return setError(parsed.error.issues[0]!.message);
      setBusy(true);
      // Needs a connection for the uniqueness check (api.md 4.1).
      const { error: e } = await supabase.rpc('update_profile', { p_username: parsed.data });
      setBusy(false);
      if (e) return setError(friendlyError(e));
      return next();
    }
    if (current === 'height') {
      const h = parseNumberInput(height);
      if (h !== null && !heightCmSchema.safeParse(h).success)
        return setError('Enter your height in centimetres, e.g. 175.');
      return next();
    }
    if (current === 'weight') {
      const w = parseNumberInput(weight);
      if (w !== null && !bodyWeightValueSchema.safeParse(w).success)
        return setError('Enter a weight, e.g. 72.5.');
      return next();
    }
    if (current === 'week') return finish({ weekStart });
    return next();
  }

  const skip = () => {
    if (current === 'height') setHeight('');
    if (current === 'weight') setWeight('');
    if (current === 'goal') setGoal(null);
    if (current === 'week') return finish({ weekStart: 1 });
    next();
  };

  return (
    <Screen
      title={
        {
          username: 'Pick a username',
          height: 'Your height',
          weight: 'Your weight',
          units: 'Default unit',
          goal: 'Weekly goal',
          week: 'Week starts on',
        }[current]
      }
      back={false}
      subtitle={<Text variant="small" tone="ink3">{`${step + 1} of ${STEPS.length}`}</Text>}
      footer={
        <View style={{ gap: space.s }}>
          <Button
            label={current === 'week' ? 'Finish' : 'Continue'}
            onPress={continueStep}
            loading={busy}
          />
          <Button
            variant="text"
            label={
              current === 'username'
                ? `Keep ${profile?.username ?? 'the temporary name'} for now`
                : 'Skip'
            }
            onPress={skip}
            disabled={busy}
          />
        </View>
      }
    >
      <View style={{ marginTop: space.xl }}>
        {current === 'username' ? (
          <Field
            label="Username"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            helper="Friends find you by this. Letters, numbers and _."
            error={error}
          />
        ) : null}
        {current === 'height' ? (
          <Field
            label="Height (cm)"
            value={height}
            onChangeText={setHeight}
            keyboardType="decimal-pad"
            mono
            error={error}
            helper="Optional. You can change it later."
          />
        ) : null}
        {current === 'weight' ? (
          <>
            <Segmented
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lb' },
              ]}
              value={unit}
              onChange={setUnit}
              accessibilityLabel="Weight unit"
            />
            <Field
              label={`Weight (${unit})`}
              value={weight}
              onChangeText={setWeight}
              keyboardType="decimal-pad"
              mono
              error={error}
              style={{ marginTop: space.l }}
              helper="Always private."
            />
          </>
        ) : null}
        {current === 'units' ? (
          <>
            <Segmented
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lb' },
              ]}
              value={unit}
              onChange={setUnit}
              accessibilityLabel="Default unit"
            />
            <Text tone="ink2" style={{ marginTop: space.m }}>
              New sets start in this unit. You can switch any set to kg, lb or a machine stack
              level.
            </Text>
          </>
        ) : null}
        {current === 'goal' ? (
          <>
            <Text tone="ink2" style={{ marginBottom: space.m }}>
              Sessions per week.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <Button
                  key={n}
                  variant={goal === n ? 'primary' : 'secondary'}
                  label={String(n)}
                  onPress={() => setGoal(n)}
                  style={{ width: 48 }}
                  accessibilityLabel={`${n} sessions per week`}
                />
              ))}
            </View>
          </>
        ) : null}
        {current === 'week' ? (
          <Segmented
            options={orderedWeekdays(1)
              .filter((d) => d === 1 || d === 0 || d === 6)
              .map((d) => ({ value: d, label: weekdayName(d) }))}
            value={weekStart}
            onChange={setWeekStart}
            accessibilityLabel="Week starts on"
          />
        ) : null}
        {error && current !== 'username' && current !== 'height' && current !== 'weight' ? (
          <Text tone="danger">{error}</Text>
        ) : null}
      </View>
    </Screen>
  );
}
