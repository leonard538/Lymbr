// Body metrics (US4, FR-110): log weight and height on any date, see the
// trend by week, month, year or all time. Always private.
import { useState } from 'react';
import { Alert, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { useQuery } from '@powersync/react-native';
import {
  bodyMetricInputSchema,
  bodyWeightSeries,
  firstError,
  formatNumber,
  formatShortDate,
  fromKg,
  parseNumberInput,
  seriesChange,
  type BodyRange,
  type BodyWeightPoint,
} from '@lymbr/shared';
import { Button, Empty, Field, Row, Screen, Section, Segmented, Text } from '@/components/ui';
import { addBodyMetric, deleteBodyMetric, today } from '@/db/actions';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { useTheme } from '@/theme/theme';
import { gutter, space } from '@/theme/tokens';

interface MetricRow {
  id: string;
  measured_on: string;
  weight_value: number | null;
  weight_unit: 'kg' | 'lb' | null;
  weight_kg: number | null;
  height_cm: number | null;
  created_at: string;
}

const RANGES: { value: BodyRange; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All' },
];

export default function Body() {
  const userId = useUserId();
  const { profile } = useProfile();
  const tz = profile?.timezone ?? 'UTC';
  const unit = profile?.display_unit ?? 'kg';
  const now = today(tz);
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
    <Screen
      title="Body"
      subtitle={
        <Text variant="small" tone="ink2">
          Only you can see this.
        </Text>
      }
    >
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
            <Chart points={series} />
            <Text variant="small" tone="ink2">
              {series.length} {series.length === 1 ? 'entry' : 'entries'}
              {change !== null
                ? ` · ${change > 0 ? '+' : change < 0 ? '−' : ''}${formatNumber(Math.abs(change), 1)} ${unit}`
                : ''}
            </Text>
          </>
        )}
      </Section>

      <Section title="Log">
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
    </Screen>
  );
}

/** A plain line chart: thin ink line, accent dot on the latest point. */
function Chart({ points }: { points: BodyWeightPoint[] }) {
  const { colors } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const width = windowWidth - gutter * 2;
  const height = 160;
  const pad = 8;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || 1;
  const x = (i: number) =>
    points.length === 1 ? width / 2 : pad + (i * (width - pad * 2)) / (points.length - 1);
  const y = (v: number) => pad + (1 - (v - min) / spread) * (height - pad * 2);
  const last = points[points.length - 1]!;
  return (
    <View
      accessible
      accessibilityLabel={`Body weight from ${formatNumber(points[0]!.value, 1)} to ${formatNumber(last.value, 1)}`}
      style={{ marginVertical: space.m }}
    >
      <Svg width={width} height={height}>
        <Line
          x1={0}
          y1={height - 1}
          x2={width}
          y2={height - 1}
          stroke={colors.rule}
          strokeWidth={1}
        />
        {points.length > 1 ? (
          <Polyline
            points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
            fill="none"
            stroke={colors.ink}
            strokeWidth={1.5}
          />
        ) : null}
        <Circle cx={x(points.length - 1)} cy={y(last.value)} r={4} fill={colors.accent} />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="numS" tone="ink3">
          {formatNumber(min, 1)}–{formatNumber(max, 1)}
        </Text>
        <Text variant="numS" tone="ink3">
          {formatShortDate(points[0]!.date)} → {formatShortDate(last.date)}
        </Text>
      </View>
    </View>
  );
}
