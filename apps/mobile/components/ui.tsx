// Core text-first components (design.md section 5). No icons: the only
// glyphs are the back chevron, the set check and the sheet grab bar.
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';
import { gutter, radius, space, type as typeTokens, type TypeToken } from '@/theme/tokens';

type Tone = 'ink' | 'ink2' | 'ink3' | 'accent' | 'warn' | 'danger' | 'accentInk';

export function Text({
  variant = 'body',
  tone = 'ink',
  style,
  ...rest
}: TextProps & { variant?: TypeToken; tone?: Tone }) {
  const { colors } = useTheme();
  return (
    <RNText {...rest} style={[typeTokens[variant] as TextStyle, { color: colors[tone] }, style]} />
  );
}

export function Screen({
  title,
  subtitle,
  back = true,
  right,
  children,
  scroll = true,
  footer,
}: {
  title?: string;
  subtitle?: ReactNode;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const header = (
    <View style={{ paddingTop: insets.top + space.s, paddingHorizontal: gutter }}>
      <View style={styles.headerRow}>
        {back && router.canGoBack() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={12}
            onPress={() => router.back()}
            style={styles.back}
          >
            <Text variant="h1">‹</Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          {title ? (
            <Text variant="h1" accessibilityRole="header" numberOfLines={2}>
              {title}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
      {subtitle ? <View style={{ marginTop: space.xs }}>{subtitle}</View> : null}
      <View style={[styles.heavyRule, { backgroundColor: colors.ink }]} />
    </View>
  );
  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: gutter,
        paddingBottom: insets.bottom + space.xxxl,
      }}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={{ flex: 1, paddingHorizontal: gutter }}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {body}
      {footer ? (
        <View style={{ paddingHorizontal: gutter, paddingBottom: insets.bottom + space.m }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'text' | 'destructive';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  if (variant === 'text' || variant === 'destructive') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!inactive }}
        disabled={inactive}
        onPress={onPress}
        hitSlop={8}
        style={[styles.textButton, style]}
      >
        {({ pressed }) => (
          <Text
            variant="bodyStrong"
            tone={inactive ? 'ink3' : variant === 'destructive' ? 'danger' : 'ink'}
            style={pressed ? { textDecorationLine: 'underline' } : undefined}
          >
            {loading ? 'Saving…' : label}
          </Text>
        )}
      </Pressable>
    );
  }
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: inactive ? colors.rule : colors.ink, opacity: pressed ? 0.92 : 1 }
          : {
              borderWidth: 1,
              borderColor: inactive ? colors.rule : colors.ink,
              backgroundColor: pressed ? colors.accentWash : 'transparent',
            },
        style,
      ]}
    >
      <RNText
        style={[
          typeTokens.bodyStrong,
          {
            color: primary
              ? inactive
                ? colors.ink3
                : colors.bg
              : inactive
                ? colors.ink3
                : colors.ink,
          },
        ]}
      >
        {loading ? 'Saving…' : label}
      </RNText>
    </Pressable>
  );
}

export function Field({
  label,
  error,
  helper,
  style,
  mono,
  ...input
}: TextInputProps & { label?: string; error?: string | null; helper?: string; mono?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[{ marginBottom: space.l }, style as StyleProp<ViewStyle>]}>
      {label ? (
        <Text variant="label" tone="ink2" style={{ marginBottom: space.xs }}>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={colors.ink3}
        accessibilityLabel={label}
        {...input}
        style={[
          mono ? typeTokens.numM : typeTokens.body,
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.rule,
            color: colors.ink,
          },
          input.multiline ? { minHeight: 96, textAlignVertical: 'top', paddingTop: space.m } : null,
        ]}
      />
      {error ? (
        <Text variant="small" tone="danger" style={{ marginTop: space.xs }}>
          {error}
        </Text>
      ) : helper ? (
        <Text variant="small" tone="ink3" style={{ marginTop: space.xs }}>
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[styles.segmented, { borderColor: colors.rule }]}
    >
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[
              styles.segment,
              i > 0
                ? { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.rule }
                : null,
              selected ? { backgroundColor: colors.ink } : null,
            ]}
          >
            <RNText style={[typeTokens.bodyStrong, { color: selected ? colors.bg : colors.ink2 }]}>
              {o.label}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <Text variant="label" tone="ink2" accessibilityRole="header">
        {title}
      </Text>
      {action}
    </View>
  );
}

export function Row({
  title,
  detail,
  right,
  onPress,
  selected,
  accessibilityLabel,
  titleStyle,
}: {
  title: ReactNode;
  detail?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
  titleStyle?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  const content = (pressed: boolean) => (
    <View
      style={[
        styles.row,
        { borderBottomColor: colors.rule },
        pressed || selected ? { backgroundColor: colors.accentWash } : null,
        selected
          ? { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: space.s }
          : null,
      ]}
    >
      <View style={{ flex: 1, paddingRight: space.m }}>
        {typeof title === 'string' ? (
          <Text variant="body" style={titleStyle}>
            {title}
          </Text>
        ) : (
          title
        )}
        {typeof detail === 'string' ? (
          <Text variant="small" tone="ink2">
            {detail}
          </Text>
        ) : (
          detail
        )}
      </View>
      {typeof right === 'string' ? (
        <Text variant="small" tone="ink2">
          {right}
        </Text>
      ) : (
        right
      )}
    </View>
  );
  if (!onPress) return content(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
    >
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

export function Tag({
  label,
  kind = 'plain',
}: {
  label: string;
  kind?: 'plain' | 'accent' | 'warn' | 'muted';
}) {
  const { colors } = useTheme();
  const color =
    kind === 'accent'
      ? colors.accentInk
      : kind === 'warn'
        ? colors.warn
        : kind === 'muted'
          ? colors.ink3
          : colors.ink2;
  return (
    <View
      style={[
        styles.tag,
        {
          borderColor:
            kind === 'accent' ? colors.accent : kind === 'warn' ? colors.warn : colors.ruleStrong,
          backgroundColor: kind === 'accent' ? colors.accent : 'transparent',
        },
      ]}
    >
      <RNText style={[typeTokens.label as TextStyle, { color }]}>{label}</RNText>
    </View>
  );
}

export function Hairline({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.rule }, style]} />
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ marginTop: space.xxl }}>
      <SectionHeader title={title} action={action} />
      {children}
    </View>
  );
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: space.l }}>
      <Text tone="ink2">{text}</Text>
      {action ? (
        <View style={{ marginTop: space.s, alignItems: 'flex-start' }}>{action}</View>
      ) : null}
    </View>
  );
}

export function Loading() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.bg,
      }}
    >
      <ActivityIndicator color={colors.ink3} />
    </View>
  );
}

export function DayToggles({
  days,
  selected,
  onToggle,
  labels,
}: {
  days: number[];
  selected: number[];
  onToggle: (day: number) => void;
  labels: (day: number) => string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.s }}>
      {days.map((d) => {
        const on = selected.includes(d);
        return (
          <Pressable
            key={d}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={labels(d)}
            onPress={() => onToggle(d)}
            style={[
              styles.day,
              {
                borderColor: on ? colors.ink : colors.rule,
                backgroundColor: on ? colors.ink : 'transparent',
              },
            ]}
          >
            <RNText style={[typeTokens.bodyStrong, { color: on ? colors.bg : colors.ink2 }]}>
              {labels(d).charAt(0)}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 },
  back: { width: 28, justifyContent: 'center' },
  heavyRule: { height: 2, marginTop: space.m },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.l,
  },
  textButton: { minHeight: 44, justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.m },
  segmented: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: space.m,
    minHeight: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tag: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  day: {
    width: 40,
    height: 40,
    borderWidth: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
