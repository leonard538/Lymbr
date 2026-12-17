// Body (US4, FR-110–111): weight and height on any date, a daily nutrition
// log, and their trends. Always private.
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import {
  bodyMetricInputSchema,
  bodyWeightSeries,
  firstError,
  formatNumber,
  formatShortDate,
  fromKg,
  isValidLocalDate,
  nutritionInputSchema,
  parseNumberInput,
  rangeStart,
  seriesChange,
  type BodyRange,
} from '@lymbr/shared';
import { LineChart } from '@/components/LineChart';
import { Button, Empty, Field, Row, Screen, Section, Segmented, Text } from '@/components/ui';
import { addBodyMetric, deleteBodyMetric, today } from '@/db/actions';
import { deleteNutrition, saveNutrition } from '@/db/wellness';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { space } from '@/theme/tokens';

interface MetricRow {
  id: string;
  measured_on: string;
  weight_value: number | null;
  weight_unit: 'kg' | 'lb' | null;
  weight_kg: number | null;
  height_cm: number | null;
  created_at: string;
}

interface NutritionRow {
  id: string;
  log_date: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  note: string | null;
}

const RANGES: { value: BodyRange; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All' },
];

type Tab = 'weight' | 'nutrition';

export default function Body() {
  const router = useRouter();
  const { profile } = useProfile();
  const [tab, setTab] = useState<Tab>('weight');
  const tz = profile?.timezone ?? 'UTC';
  const now = today(tz);
  return (
    <Screen
      title="Body"
      subtitle={
        <Text variant="small" tone="ink2">
          Only you can see this.
        </Text>
      }
    >
      <View style={{ marginTop: space.l }}>
        <Segmented
          options={[
            { value: 'weight', label: 'Weight' },
            { value: 'nutrition', label: 'Nutrition' },
          ]}
          value={tab}
          onChange={setTab}
          accessibilityLabel="Body section"
        />
      </View>
      {tab === 'weight' ? <Weight now={now} /> : <Nutrition now={now} />}
      <Section title="Recovery">
        <Row
          title="Muscles and recovery"
          detail="Sets this week, recovery, soreness and readiness"
          onPress={() => router.push('/muscles')}
        />
      </Section>
    </Screen>
  );
}

function Weight({ now }: { now: string }) {
  const userId = useUserId();
  const { profile } = useProfile();
  const unit = profile?.display_unit ?? 'kg';
  const [range, setRange] = useState<BodyRange>('month');
  const [date, setDate] = useState(now);
  const [weight, setWeight] = useState('');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lb'>(profile?.default_unit ?? 'kg');
  const [height, setHeight] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: rows } = useQuery<MetricRow>(
    `SELECT id, measured_on, weight_value, weight_unit, weight_kg, height_cm, created_at
     FROM body_metrics WHERE deleted_at IS NULL ORDER BY measured_on DESC, created_at DESC`,
  );

  const series = bodyWeightSeries(
    rows.map((r) => ({
      measuredOn: r.measured_on,
      weightKg: r.weight_kg,
      createdAt: r.created_at,
    })),
    range,
    now,
    unit,
  );
  const change = seriesChange(series);
  const latest = rows.find((r) => r.weight_kg !== null);
  const latestHeight = rows.find((r) => r.height_cm !== null);

  async function save() {
    const parsed = bodyMetricInputSchema.safeParse({
      measuredOn: date.trim(),
      weightValue: parseNumberInput(weight),
      weightUnit,
      heightCm: parseNumberInput(height),
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    if (parsed.data.measuredOn > now) return setError('The date can’t be in the future.');
    await addBodyMetric(userId, parsed.data);
    setWeight('');
    setHeight('');
    setError(null);
  }

  return (
    <>
      <View style={{ marginTop: space.l, flexDirection: 'row', gap: space.xl }}>
        <View>
          <Text variant="label" tone="ink2">
            Weight
          </Text>
          <Text variant="numL">
            {latest ? `${formatNumber(fromKg(latest.weight_kg!, unit), 1)} ${unit}` : '—'}
          </Text>
        </View>
        <View>
          <Text variant="label" tone="ink2">
            Height
          </Text>
          <Text variant="numL">
            {latestHeight ? `${formatNumber(latestHeight.height_cm!, 1)} cm` : '—'}
          </Text>
        </View>
      </View>

      <Section title="Trend">
        <Segmented
          options={RANGES}
          value={range}
          onChange={setRange}
          accessibilityLabel="Trend range"
        />
        {series.length === 0 ? (
          <Empty text="No weight logged in this range." />
        ) : (
          <>
            <LineChart
              series={[
                {
                  key: 'weight',
                  label: 'Weight',
                  points: series.map((p) => ({
                    ...p,
                    detail: `${formatNumber(p.value, 1)} ${unit}`,
                  })),
                },
              ]}
              labels={false}
              height={160}
              accessibilityLabel={`Body weight from ${formatNumber(series[0]!.value, 1)} to ${formatNumber(
                series[series.length - 1]!.value,
                1,
              )} ${unit}`}
            />
            <Text variant="small" tone="ink2">
              {series.length} {series.length === 1 ? 'entry' : 'entries'}
              {change !== null
                ? ` · ${change > 0 ? '+' : change < 0 ? '−' : ''}${formatNumber(Math.abs(change), 1)} ${unit}`
                : ''}
            </Text>
          </>
        )}
      </Section>

      <Section title="Log weight">
        <Field
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={(v) => {
            setDate(v);
            setError(null);
          }}
          mono
        />
        <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-end' }}>
          <Field
            label="Weight"
            value={weight}
            onChangeText={(v) => {
              setWeight(v);
              setError(null);
            }}
            keyboardType="decimal-pad"
            mono
            placeholder="72.4"
            style={{ flex: 1 }}
          />
          <View style={{ width: 120, marginBottom: space.l }}>
            <Segmented
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lb' },
              ]}
              value={weightUnit}
              onChange={setWeightUnit}
              accessibilityLabel="Weight unit"
            />
          </View>
        </View>
        <Field
          label="Height (cm)"
          value={height}
          onChangeText={(v) => {
            setHeight(v);
            setError(null);
          }}
          keyboardType="decimal-pad"
          mono
          placeholder="175"
        />
        {error ? (
          <Text tone="danger" style={{ marginBottom: space.m }}>
            {error}
          </Text>
        ) : null}
        <Button label="Save" onPress={save} />
      </Section>

      <Section title="History">
        {rows.length === 0 ? <Empty text="Nothing logged yet." /> : null}
        {rows.map((r) => (
          <Row
            key={r.id}
            title={formatShortDate(r.measured_on)}
            detail={[
              r.weight_value !== null ? `${formatNumber(r.weight_value)} ${r.weight_unit}` : null,
              r.height_cm !== null ? `${formatNumber(r.height_cm)} cm` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            right={
              <Button
                variant="destructive"
                label="Delete"
                accessibilityLabel={`Delete entry from ${formatShortDate(r.measured_on)}`}
                onPress={() =>
                  Alert.alert('Delete this entry?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => deleteBodyMetric(r.id) },
                  ])
                }
              />
            }
          />
        ))}
      </Section>
    </>
  );
}

const numText = (n: number | null) => (n === null ? '' : formatNumber(n, 1));

function Nutrition({ now }: { now: string }) {
  const userId = useUserId();
  const [range, setRange] = useState<BodyRange>('month');
  const [date, setDate] = useState(now);
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const { data: rows } = useQuery<NutritionRow>(
    `SELECT id, log_date, calories, protein_g, carbs_g, fat_g, note FROM nutrition_logs
     WHERE deleted_at IS NULL ORDER BY log_date DESC`,
  );
  const existing = rows.find((r) => r.log_date === date.trim());

  // Picking a valid date fills the form with that day's log, if any
  // (adjusting state during render, not in an effect).
  const formKey = isValidLocalDate(date.trim()) ? `${date.trim()}|${existing?.id ?? ''}` : null;
  const [filledFor, setFilledFor] = useState<string | null>(null);
  if (formKey !== null && formKey !== filledFor) {
    setFilledFor(formKey);
    setCalories(existing?.calories != null ? String(existing.calories) : '');
    setProtein(numText(existing?.protein_g ?? null));
    setCarbs(numText(existing?.carbs_g ?? null));
    setFat(numText(existing?.fat_g ?? null));
    setNote(existing?.note ?? '');
    setSaved(false);
  }

  const start = rangeStart(range, now);
  const inRange = rows.filter((r) => (start === null || r.log_date >= start) && r.log_date <= now);
  const caloriePoints = inRange
    .filter((r) => r.calories !== null)
    .map((r) => ({
      date: r.log_date,
      value: r.calories!,
      detail: `${formatNumber(r.calories!, 0)} kcal`,
    }))
    .reverse();
  const proteinPoints = inRange
    .filter((r) => r.protein_g !== null)
    .map((r) => ({
      date: r.log_date,
      value: r.protein_g!,
      detail: `${formatNumber(r.protein_g!, 0)} g protein`,
    }))
    .reverse();
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const avgCalories = avg(caloriePoints.map((p) => p.value));
  const avgProtein = avg(proteinPoints.map((p) => p.value));

  async function save() {
    const parsed = nutritionInputSchema.safeParse({
      logDate: date.trim(),
      calories: parseNumberInput(calories),
      proteinG: parseNumberInput(protein),
      carbsG: parseNumberInput(carbs),
      fatG: parseNumberInput(fat),
      note: note.trim() || null,
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    if (parsed.data.logDate > now) return setError('The date can’t be in the future.');
    await saveNutrition(userId, parsed.data);
    setError(null);
    setSaved(true);
  }

  const field = (label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <Field
      label={label}
      value={value}
      onChangeText={(v) => {
        set(v);
        setError(null);
        setSaved(false);
      }}
      keyboardType={label === 'Calories' ? 'number-pad' : 'decimal-pad'}
      mono
      placeholder={placeholder}
      style={{ flex: 1 }}
    />
  );

  return (
    <>
      <View style={{ marginTop: space.l, flexDirection: 'row', gap: space.xl }}>
        <View>
          <Text variant="label" tone="ink2">
            Avg calories
          </Text>
          <Text variant="numL">{avgCalories !== null ? formatNumber(avgCalories, 0) : '—'}</Text>
        </View>
        <View>
          <Text variant="label" tone="ink2">
            Avg protein
          </Text>
          <Text variant="numL">
            {avgProtein !== null ? `${formatNumber(avgProtein, 0)} g` : '—'}
          </Text>
        </View>
      </View>

      <Section title="Trend">
        <Segmented
          options={RANGES}
          value={range}
          onChange={setRange}
          accessibilityLabel="Trend range"
        />
        {caloriePoints.length === 0 && proteinPoints.length === 0 ? (
          <Empty text="Nothing logged in this range." />
        ) : null}
        {caloriePoints.length > 0 ? (
          <LineChart
            series={[{ key: 'kcal', label: 'Calories', points: caloriePoints }]}
            labels={false}
            height={130}
            format={(v) => formatNumber(v, 0)}
            accessibilityLabel={`Calories, average ${formatNumber(avgCalories ?? 0, 0)} a day`}
          />
        ) : null}
        {proteinPoints.length > 0 ? (
          <>
            <Text variant="label" tone="ink2" style={{ marginTop: space.s }}>
              Protein (g)
            </Text>
            <LineChart
              series={[{ key: 'protein', label: 'Protein', points: proteinPoints }]}
              labels={false}
              height={110}
              format={(v) => formatNumber(v, 0)}
              accessibilityLabel={`Protein, average ${formatNumber(avgProtein ?? 0, 0)} grams a day`}
            />
          </>
        ) : null}
      </Section>

      <Section title={existing ? 'Edit day' : 'Log a day'}>
        <Field
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={(v) => {
            setDate(v);
            setError(null);
          }}
          mono
        />
        <View style={{ flexDirection: 'row', gap: space.m }}>
          {field('Calories', calories, setCalories, '2450')}
          {field('Protein (g)', protein, setProtein, '160')}
        </View>
        <View style={{ flexDirection: 'row', gap: space.m }}>
          {field('Carbs (g)', carbs, setCarbs, '250')}
          {field('Fat (g)', fat, setFat, '80')}
        </View>
        <Field
          label="Note"
          value={note}
          onChangeText={(v) => {
            setNote(v);
            setSaved(false);
          }}
          maxLength={500}
          placeholder="Optional"
        />
        {error ? (
          <Text tone="danger" style={{ marginBottom: space.m }}>
            {error}
          </Text>
        ) : null}
        <Button
          label={saved ? 'Saved' : 'Save'}
          onPress={save}
          disabled={!isValidLocalDate(date.trim())}
        />
      </Section>

      <Section title="History">
        {rows.length === 0 ? <Empty text="Nothing logged yet. Every field is optional." /> : null}
        {rows.slice(0, 60).map((r) => (
          <Row
            key={r.id}
            title={formatShortDate(r.log_date)}
            detail={
              [
                r.calories !== null ? `${formatNumber(r.calories, 0)} kcal` : null,
                r.protein_g !== null ? `${formatNumber(r.protein_g, 0)} g protein` : null,
                r.carbs_g !== null ? `${formatNumber(r.carbs_g, 0)} g carbs` : null,
                r.fat_g !== null ? `${formatNumber(r.fat_g, 0)} g fat` : null,
                r.note,
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            onPress={() => setDate(r.log_date)}
            right={
              <Button
                variant="destructive"
                label="Delete"
                accessibilityLabel={`Delete nutrition from ${formatShortDate(r.log_date)}`}
                onPress={() =>
                  Alert.alert('Delete this day’s log?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => deleteNutrition(r.id) },
                  ])
                }
              />
            }
          />
        ))}
      </Section>
    </>
  );
}
