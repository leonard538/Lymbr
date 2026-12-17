// The Lymbr keypad (design.md 5.9): a number pad for logging between sets.
// Fields follow the variation's tracking type. `Next` moves to the next
// field, and from the last field saves and starts the next set.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatNumber, weightStep, type WeightUnit } from '@lymbr/shared';
import { Segmented, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { gutter, radius, space, type as typeTokens } from '@/theme/tokens';

export type KeypadField = 'weight' | 'reps' | 'duration' | 'distance';

export interface KeypadValues {
  weight: string;
  unit: WeightUnit;
  reps: string;
  duration: string;
  distance: string;
}

const LABELS: Record<KeypadField, string> = {
  weight: 'Weight',
  reps: 'Reps',
  duration: 'Time',
  distance: 'Metres',
};

export function Keypad({
  visible,
  fields,
  active,
  values,
  onActive,
  onChange,
  onNext,
  onDone,
  error,
  title,
}: {
  visible: boolean;
  fields: KeypadField[];
  active: KeypadField;
  values: KeypadValues;
  onActive: (f: KeypadField) => void;
  onChange: (v: KeypadValues) => void;
  onNext: () => void;
  onDone: () => void;
  error: string | null;
  title: string;
}) {
  const { colors, dark } = useTheme();
  const insets = useSafeAreaInsets();
  // A pre-filled field is replaced by the first key press, so repeating
  // last set's weight with new reps takes two taps.
  const [fresh, setFresh] = useState(true);
  const [shown, setShown] = useState({ active, visible });
  if (shown.active !== active || shown.visible !== visible) {
    setShown({ active, visible });
    setFresh(true);
  }
  const text = fresh ? '' : values[active];
  const set = (next: string) => {
    setFresh(false);
    onChange({ ...values, [active]: next });
  };

  function press(key: string) {
    if (key === 'del') return set(fresh ? '' : text.slice(0, -1));
    if (key === '.') {
      const sep = active === 'duration' ? ':' : '.';
      if (active === 'reps' || text.includes(sep)) return;
      return set((text || '0') + sep);
    }
    if (text.length >= 8) return;
    set(text === '0' ? key : text + key);
  }

  function step(direction: 1 | -1) {
    const current = Number(values.weight.replace(',', '.')) || 0;
    const next = Math.max(0, current + direction * weightStep(values.unit));
    onChange({ ...values, weight: formatNumber(next) });
  }

  const display = (f: KeypadField) => {
    const v = values[f];
    if (f === 'weight') {
      if (values.unit === 'stack') return v ? `Stack ${v}` : 'Stack –';
      return `${v || '–'} ${values.unit}`;
    }
    return v || '–';
  };

  const keys = [
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    active === 'duration' ? ':' : '.',
    '0',
    'del',
  ];
  const last = fields[fields.length - 1] === active;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDone}>
      <Pressable style={{ flex: 1 }} onPress={onDone} accessibilityLabel="Close keypad" />
      <View
        style={[
          styles.panel,
          {
            backgroundColor: colors.surface,
            paddingBottom: insets.bottom + space.s,
            shadowOpacity: dark ? 0.4 : 0.12,
          },
        ]}
      >
        <Text variant="label" tone="ink3" style={{ marginBottom: space.s }}>
          {title}
        </Text>
        <View style={{ flexDirection: 'row', gap: space.l }}>
          {fields.map((f) => (
            <Pressable
              key={f}
              onPress={() => onActive(f)}
              accessibilityRole="button"
              accessibilityState={{ selected: f === active }}
              accessibilityLabel={`${LABELS[f]} ${values[f] || 'empty'}`}
              style={[
                styles.field,
                { borderBottomColor: f === active ? colors.accent : colors.rule },
              ]}
            >
              <Text variant="label" tone="ink2">
                {LABELS[f]}
              </Text>
              <Text variant="numL">{display(f)}</Text>
            </Pressable>
          ))}
        </View>
        {error ? (
          <Text variant="small" tone="danger" style={{ marginTop: space.xs }}>
            {error}
          </Text>
        ) : null}
        {fields.includes('weight') ? (
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, marginTop: space.m }}
          >
            <View style={{ flex: 1 }}>
              <Segmented<WeightUnit>
                options={[
                  { value: 'kg', label: 'kg' },
                  { value: 'lb', label: 'lb' },
                  { value: 'stack', label: 'Stack' },
                ]}
                value={values.unit}
                onChange={(unit) => onChange({ ...values, unit })}
                accessibilityLabel="Unit"
              />
            </View>
            <KeyButton
              label={`−${formatNumber(weightStep(values.unit))}`}
              onPress={() => step(-1)}
              small
              accessibilityLabel="Decrease weight"
            />
            <KeyButton
              label={`+${formatNumber(weightStep(values.unit))}`}
              onPress={() => step(1)}
              small
              accessibilityLabel="Increase weight"
            />
          </View>
        ) : null}
        <View style={[styles.grid, { borderColor: colors.rule, marginTop: space.m }]}>
          {keys.map((k) => (
            <KeyButton
              key={k}
              label={k === 'del' ? 'Delete' : k}
              onPress={() => press(k === ':' ? '.' : k)}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.s }}>
          <Pressable accessibilityRole="button" onPress={onNext} style={styles.action}>
            <Text variant="bodyStrong">{last ? 'Save, next set' : 'Next'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onDone}
            style={[styles.action, { alignItems: 'flex-end' }]}
          >
            <Text variant="bodyStrong">Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function KeyButton({
  label,
  onPress,
  small,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  small?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        small ? styles.smallKey : styles.key,
        { borderColor: colors.rule, backgroundColor: pressed ? colors.accentWash : 'transparent' },
      ]}
    >
      <Text style={label.length > 2 ? typeTokens.bodyStrong : typeTokens.numL}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: gutter,
    paddingTop: space.m,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowRadius: 12,
    elevation: 12,
  },
  field: { flex: 1, borderBottomWidth: 2, paddingBottom: space.xs },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  key: {
    width: '33.333%',
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  smallKey: {
    minWidth: 56,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
  },
  action: { minHeight: 48, justifyContent: 'center', flex: 1 },
});
