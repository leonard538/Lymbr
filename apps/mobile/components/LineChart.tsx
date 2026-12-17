// Line chart (design.md 5.13): straight segments, 4 × 4 square points, hairline
// gridlines, each series in its own dash style and labelled at its end, PR
// tags above record points. Tapping a point reports it below the chart.
import { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { formatNumber, formatShortDate } from '@lymbr/shared';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { fonts, gutter, space } from '@/theme/tokens';

export interface ChartPoint {
  date: string;
  value: number;
  pr?: boolean;
  /** Shown in the row under the chart when tapped. */
  detail?: string;
}

export interface ChartSeries {
  key: string;
  label: string;
  points: ChartPoint[];
}

const DASHES = [undefined, '6 4', '1.5 3'];
const LABEL_WIDTH = 92;

export function LineChart({
  series,
  height = 180,
  format = (v) => formatNumber(v, 1),
  labels = true,
  accessibilityLabel,
}: {
  series: ChartSeries[];
  height?: number;
  format?: (v: number) => string;
  /** Direct labels at line ends; off for a single unnamed series. */
  labels?: boolean;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [picked, setPicked] = useState<{ series: string; point: ChartPoint } | null>(null);
  const width = windowWidth - gutter * 2;
  const plotRight = width - (labels ? LABEL_WIDTH : 8);
  const top = 18;
  const bottom = height - 8;
  const left = 4;

  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return null;
  const dates = [...new Set(all.map((p) => p.date))].sort();
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const span = t(last) - t(first) || 1;
  const values = all.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const x = (d: string) =>
    dates.length === 1
      ? (left + plotRight) / 2
      : left + ((t(d) - t(first)) / span) * (plotRight - left);
  const y = (v: number) => top + (1 - (v - min) / (max - min)) * (bottom - top);
  const grid = [0, 0.5, 1].map((f) => top + f * (bottom - top));

  return (
    <View style={{ marginVertical: space.m }}>
      <View accessible accessibilityLabel={accessibilityLabel}>
        <Svg width={width} height={height}>
          {grid.map((gy) => (
            <Line
              key={gy}
              x1={0}
              y1={gy}
              x2={plotRight}
              y2={gy}
              stroke={colors.rule}
              strokeWidth={0.5}
            />
          ))}
          {series.map((s, si) => {
            const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
            const end = pts[pts.length - 1];
            return (
              <G key={s.key}>
                {pts.length > 1 ? (
                  <Polyline
                    points={pts.map((p) => `${x(p.date)},${y(p.value)}`).join(' ')}
                    fill="none"
                    stroke={colors.ink}
                    strokeWidth={1.5}
                    strokeDasharray={DASHES[si % DASHES.length]}
                  />
                ) : null}
                {pts.map((p) => (
                  <Rect
                    key={`${p.date}-${p.value}`}
                    x={x(p.date) - 2}
                    y={y(p.value) - 2}
                    width={4}
                    height={4}
                    fill={p.pr ? colors.accent : colors.ink}
                  />
                ))}
                {pts
                  .filter((p) => p.pr)
                  .map((p) => (
                    <SvgText
                      key={`pr-${p.date}`}
                      x={x(p.date)}
                      y={y(p.value) - 6}
                      fontSize={9}
                      fontFamily={fonts.semibold}
                      fill={colors.accent}
                      textAnchor="middle"
                    >
                      PR
                    </SvgText>
                  ))}
                {labels && end ? (
                  <SvgText
                    x={plotRight + 6}
                    y={y(end.value) + 4}
                    fontSize={11}
                    fontFamily={fonts.regular}
                    fill={colors.ink2}
                  >
                    {s.label.length > 14 ? `${s.label.slice(0, 13)}…` : s.label}
                  </SvgText>
                ) : null}
              </G>
            );
          })}
        </Svg>
        {/* Invisible tap targets over each point. */}
        {series.flatMap((s) =>
          s.points.map((p) => (
            <Pressable
              key={`${s.key}-${p.date}-${p.value}`}
              accessibilityRole="button"
              accessibilityLabel={`${s.label}, ${formatShortDate(p.date)}, ${format(p.value)}`}
              onPress={() => setPicked({ series: s.label, point: p })}
              hitSlop={6}
              style={{
                position: 'absolute',
                left: x(p.date) - 10,
                top: y(p.value) - 10,
                width: 20,
                height: 20,
              }}
            />
          )),
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: plotRight }}>
        <Text variant="numS" tone="ink3">
          {formatShortDate(first)}
        </Text>
        <Text variant="numS" tone="ink3">
          {format(min)}–{format(max)}
        </Text>
        <Text variant="numS" tone="ink3">
          {formatShortDate(last)}
        </Text>
      </View>
      {picked ? (
        <Text variant="small" tone="ink2" style={{ marginTop: space.s }}>
          {formatShortDate(picked.point.date)} · {series.length > 1 ? `${picked.series} · ` : ''}
          {picked.point.detail ?? format(picked.point.value)}
        </Text>
      ) : null}
    </View>
  );
}
