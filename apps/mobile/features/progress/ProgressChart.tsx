// Progression chart for an exercise or one variation (US7, FR-060–063,
// design.md 8.8): range and metric controls, one line per variation and unit
// group (kg/lb and stack levels never merge), PR tags, change since the start.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@powersync/react-native';
import {
  changeSince,
  formatChange,
  formatNumber,
  formatShortDate,
  progressRangeStart,
  progressSeries,
  type MassUnit,
  type ProgressMetric,
  type ProgressRange,
  type WeightUnit,
} from '@lymbr/shared';
import { LineChart, type ChartSeries } from '@/components/LineChart';
import { Empty, Segmented, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

export interface ProgressRow {
  variation_id: string;
  variation_name: string;
  session_id: string;
  local_date: string;
  set_type: string;
  weight_value: number | null;
  weight_unit: WeightUnit | null;
  weight_kg: number | null;
  reps: number | null;
}

interface PrMark {
  variation_id: string;
  session_id: string;
  record_type: string;
  unit_group: string;
}

/** Sets of one exercise (every variation) or of one variation. */
export function useProgressRows(by: 'exercise' | 'variation', id: string) {
  const where = by === 'exercise' ? 'v.exercise_id = ?' : 'v.id = ?';
  const { data: rows } = useQuery<ProgressRow>(
    `SELECT t.variation_id, v.name AS variation_name, t.session_id, ss.local_date, t.set_type,
       t.weight_value, t.weight_unit, t.weight_kg, t.reps
     FROM sets t JOIN sessions ss ON ss.id = t.session_id JOIN variations v ON v.id = t.variation_id
     WHERE t.deleted_at IS NULL AND ss.deleted_at IS NULL AND ${where}
     ORDER BY ss.local_date, t.completed_at`,
    [id],
  );
  const { data: prs } = useQuery<PrMark>(
    `SELECT r.variation_id, r.session_id, r.record_type, r.unit_group FROM personal_records r
     JOIN variations v ON v.id = r.variation_id
     WHERE r.improved = 1 AND r.deleted_at IS NULL AND ${where}`,
    [id],
  );
  return { rows, prs };
}

const RANGES: { value: ProgressRange; label: string }[] = [
  { value: 'week', label: 'W' },
  { value: 'month', label: 'M' },
  { value: '3m', label: '3M' },
  { value: 'year', label: 'Y' },
  { value: 'all', label: 'All' },
];

export function ProgressChart({
  rows,
  prs,
  unit,
  today,
  single = false,
}: {
  rows: ProgressRow[];
  prs: PrMark[];
  unit: MassUnit;
  today: string;
  /** One variation: lines are named by unit only. */
  single?: boolean;
}) {
  const { colors } = useTheme();
  const [range, setRange] = useState<ProgressRange>('3m');
  const [metric, setMetric] = useState<ProgressMetric>('top');
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const from = progressRangeStart(range, today);
  const names = new Map(rows.map((r) => [r.variation_id, r.variation_name]));
  const series = progressSeries(
    rows.map((r) => ({
      variationId: r.variation_id,
      sessionId: r.session_id,
      localDate: r.local_date,
      setType: r.set_type,
      weightValue: r.weight_value,
      weightUnit: r.weight_unit,
      weightKg: r.weight_kg,
      reps: r.reps,
    })),
    metric,
    unit,
    from,
    today,
  );
  const prType = metric === 'top' ? 'heaviest' : 'session_volume';
  const prKeys = new Set(
    prs
      .filter((p) => p.record_type === prType)
      .map((p) => `${p.variation_id}|${p.unit_group}|${p.session_id}`),
  );
  const keyOf = (s: { variationId: string; unitGroup: string }) =>
    `${s.variationId}|${s.unitGroup}`;
  const unitLabel = (group: 'mass' | 'stack') => (group === 'stack' ? 'Stack' : unit);
  const labelOf = (s: { variationId: string; unitGroup: 'mass' | 'stack' }) =>
    single
      ? unitLabel(s.unitGroup)
      : `${names.get(s.variationId) ?? 'Variation'} (${unitLabel(s.unitGroup)})`;
  const valueText = (v: number, group: 'mass' | 'stack') =>
    group === 'stack'
      ? `Stack ${formatNumber(v, 1)}`
      : `${formatNumber(v, metric === 'top' ? 1 : 0)} ${unit}`;

  const chart: ChartSeries[] = series
    .filter((s) => !hidden.has(keyOf(s)))
    .map((s) => ({
      key: keyOf(s),
      label: labelOf(s),
      points: s.points.map((p) => ({
        date: p.date,
        value: p.value,
        pr: prKeys.has(`${keyOf(s)}|${p.sessionId}`),
        detail: `${metric === 'top' ? 'Top' : 'Volume'} ${valueText(p.value, s.unitGroup)}`,
      })),
    }));
  const changes = series
    .filter((s) => !hidden.has(keyOf(s)))
    .map((s) => {
      const c = changeSince(s);
      return c ? `${labelOf(s)} ${formatChange(c, metric, s.unitGroup, unit)}` : null;
    })
    .filter(Boolean);
  const start = from ?? series.flatMap((s) => s.points.map((p) => p.date)).sort()[0];

  function toggle(key: string) {
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(key)) next.delete(key);
      else if (series.length - next.size > 1) next.add(key);
      return next;
    });
  }

  return (
    <View style={{ marginTop: space.l }}>
      <Segmented options={RANGES} value={range} onChange={setRange} accessibilityLabel="Range" />
      <View style={{ marginTop: space.s }}>
        <Segmented
          options={[
            { value: 'top', label: 'Top weight' },
            { value: 'volume', label: 'Volume' },
          ]}
          value={metric}
          onChange={setMetric}
          accessibilityLabel="Measure"
        />
      </View>
      {chart.length === 0 ? (
        <Empty text="No weighted sets in this range." />
      ) : (
        <LineChart
          series={chart}
          labels={chart.length > 1 || !single}
          format={(v) => formatNumber(v, metric === 'top' ? 1 : 0)}
          accessibilityLabel={`${metric === 'top' ? 'Top weight' : 'Volume'} chart. ${changes.join('. ')}`}
        />
      )}
      {changes.length > 0 && start ? (
        <Text variant="small" tone="ink2">
          Since {formatShortDate(start)}: {changes.join(' · ')}
        </Text>
      ) : null}
      {series.length > 1 ? (
        <View style={styles.toggles}>
          {series.map((s) => {
            const on = !hidden.has(keyOf(s));
            return (
              <Pressable
                key={keyOf(s)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`Show ${labelOf(s)}`}
                onPress={() => toggle(keyOf(s))}
                style={[
                  styles.toggle,
                  { borderColor: on ? colors.ink : colors.rule },
                  on ? null : { opacity: 0.6 },
                ]}
              >
                <Text variant="small" tone={on ? 'ink' : 'ink3'}>
                  {labelOf(s)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.m },
  toggle: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space.s,
    paddingVertical: space.xs,
  },
});
