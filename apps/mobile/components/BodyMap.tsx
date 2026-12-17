// Body map (design.md 5.14): flat front and back figures, each muscle region
// filled from the heatmap ramp. Regions are simple shapes on purpose: clear,
// not anatomical. Tapping a region selects its muscle.
import { View } from 'react-native';
import Svg, { Ellipse, G, Path } from 'react-native-svg';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { heat, space } from '@/theme/tokens';

type Shape =
  { kind: 'path'; d: string } | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number };

const mirror = (d: string) =>
  d.replace(
    /(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g,
    (_, x: string, y: string) => `${100 - Number(x)} ${y}`,
  );
const pair = (d: string): Shape[] => [
  { kind: 'path', d },
  { kind: 'path', d: mirror(d) },
];
const ellipses = (cx: number, cy: number, rx: number, ry: number): Shape[] => [
  { kind: 'ellipse', cx, cy, rx, ry },
  { kind: 'ellipse', cx: 100 - cx, cy, rx, ry },
];

/** Muscle regions by slug (muscle_groups.slug), per view. */
const FRONT: Record<string, Shape[]> = {
  front_delts: ellipses(32, 40, 6, 6.5),
  side_delts: ellipses(25.5, 44, 3.5, 7),
  chest: pair('M38 34 L49 34 L49 52 L41 52 Q36 49 38 34 Z'),
  biceps: ellipses(26, 62, 4.5, 10),
  forearms: pair('M20 74 L29 74 L27 100 L20 100 Z'),
  abs: [{ kind: 'path', d: 'M44 55 L56 55 L56 90 Q50 94 44 90 Z' }],
  obliques: pair('M37 56 L43 56 L43 89 L38 86 Z'),
  quads: pair('M35 102 L46 106 L46 150 L38 150 Q33 126 35 102 Z'),
  adductors: pair('M47 104 L50 104 L50 136 L47 128 Z'),
};

const BACK: Record<string, Shape[]> = {
  traps: [{ kind: 'path', d: 'M42 26 L58 26 L66 36 L50 46 L34 36 Z' }],
  rear_delts: ellipses(32, 40, 6, 6.5),
  side_delts: ellipses(25.5, 44, 3.5, 7),
  upper_back: [{ kind: 'path', d: 'M41 42 L59 42 L57 56 L43 56 Z' }],
  lats: pair('M34 46 L41 52 L44 76 L37 72 Z'),
  triceps: ellipses(26, 62, 4.5, 10),
  forearms: pair('M20 74 L29 74 L27 100 L20 100 Z'),
  lower_back: [{ kind: 'path', d: 'M44 77 L56 77 L56 93 L44 93 Z' }],
  glutes: ellipses(43, 104, 7.5, 9),
  hamstrings: pair('M35 115 L48 115 L47 150 L38 150 Z'),
  calves: ellipses(40.5, 166, 5, 12),
};

/** Non-muscle outline parts, drawn in the background colour. */
const OUTLINE: Shape[] = [
  { kind: 'ellipse', cx: 50, cy: 14, rx: 8.5, ry: 10.5 },
  { kind: 'path', d: 'M45 24 L55 24 L55 30 L45 30 Z' },
  { kind: 'path', d: 'M36 30 L64 30 L66 96 L34 96 Z' },
  ...pair('M18 100 L28 100 L28 110 L18 110 Z'),
  ...pair('M34 96 L50 98 L49 152 L37 152 Z'),
  ...pair('M37 152 L47 152 L46 192 L39 192 Z'),
  ...pair('M37 192 L47 192 L48 198 L35 198 Z'),
];

export const BODY_MAP_SLUGS = [...new Set([...Object.keys(FRONT), ...Object.keys(BACK)])];

function ShapeView({
  shape,
  fill,
  stroke,
  strokeWidth,
  onPress,
}: {
  shape: Shape;
  fill: string;
  stroke: string;
  strokeWidth: number;
  onPress?: () => void;
}) {
  return shape.kind === 'path' ? (
    <Path d={shape.d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} onPress={onPress} />
  ) : (
    <Ellipse
      cx={shape.cx}
      cy={shape.cy}
      rx={shape.rx}
      ry={shape.ry}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      onPress={onPress}
    />
  );
}

function Figure({
  regions,
  steps,
  selected,
  onSelect,
  width,
}: {
  regions: Record<string, Shape[]>;
  steps: Record<string, number>;
  selected: string | null;
  onSelect?: (slug: string) => void;
  width: number;
}) {
  const { colors, dark } = useTheme();
  const ramp = dark ? heat.dark : heat.light;
  return (
    <Svg width={width} height={width * 2.05} viewBox="0 0 100 205">
      <G>
        {OUTLINE.map((s, i) => (
          <ShapeView
            key={i}
            shape={s}
            fill={colors.surface}
            stroke={colors.ruleStrong}
            strokeWidth={0.6}
          />
        ))}
      </G>
      {Object.entries(regions).map(([slug, shapes]) => (
        <G key={slug}>
          {shapes.map((s, i) => (
            <ShapeView
              key={i}
              shape={s}
              fill={ramp[Math.max(0, Math.min(4, steps[slug] ?? 0))]!}
              stroke={slug === selected ? colors.ink : colors.ruleStrong}
              strokeWidth={slug === selected ? 1.6 : 0.6}
              onPress={onSelect ? () => onSelect(slug) : undefined}
            />
          ))}
        </G>
      ))}
    </Svg>
  );
}

/**
 * Front and back side by side. `steps` maps muscle slug → heat step (0–4);
 * for a session map pass 3 for primary and 1 for secondary muscles.
 */
export function BodyMap({
  steps,
  selected = null,
  onSelect,
  width = 150,
  accessibilityLabel,
}: {
  steps: Record<string, number>;
  selected?: string | null;
  onSelect?: (slug: string) => void;
  width?: number;
  accessibilityLabel: string;
}) {
  return (
    <View
      accessible={!onSelect}
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        gap: space.l,
        marginVertical: space.m,
      }}
    >
      <View style={{ alignItems: 'center' }}>
        <Figure
          regions={FRONT}
          steps={steps}
          selected={selected}
          onSelect={onSelect}
          width={width}
        />
        <Text variant="label" tone="ink3">
          Front
        </Text>
      </View>
      <View style={{ alignItems: 'center' }}>
        <Figure
          regions={BACK}
          steps={steps}
          selected={selected}
          onSelect={onSelect}
          width={width}
        />
        <Text variant="label" tone="ink3">
          Back
        </Text>
      </View>
    </View>
  );
}

/** Ramp legend: `Not trained ■ Under 5 ■ Under 10 ■ 10–20 ■ Over 20`. */
export function HeatLegend({ min, max }: { min: number; max: number }) {
  const { dark } = useTheme();
  const ramp = dark ? heat.dark : heat.light;
  const labels = [
    'Not trained',
    `Under ${Math.ceil(min / 2)}`,
    `Under ${min}`,
    `${min}–${max}`,
    `Over ${max}`,
  ];
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, justifyContent: 'center' }}
    >
      {labels.map((label, i) => (
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <View style={{ width: 10, height: 10, backgroundColor: ramp[i] }} />
          <Text variant="small" tone="ink2">
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: 24 | 32 | 48 }) {
  const { colors } = useTheme();
  const initials = name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderRadius: 4,
        backgroundColor: colors.rule,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant="label">{initials || '?'}</Text>
    </View>
  );
}
