import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';
import { gutter, radius, space } from '@/theme/tokens';
import { Button, Text } from './ui';

/** Bottom sheet (design.md 5.8): title left, Done/Cancel right, grab bar. */
export function Sheet({
  visible,
  title,
  onClose,
  closeLabel = 'Done',
  children,
  scroll = true,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
  scroll?: boolean;
}) {
  const { colors, dark } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <Pressable style={{ flex: 1 }} accessibilityLabel="Close" onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: insets.bottom + space.l,
              shadowOpacity: dark ? 0.4 : 0.12,
            },
          ]}
        >
          <View
            style={[styles.grab, { backgroundColor: colors.ruleStrong }]}
            accessibilityLabel="Sheet handle"
          />
          <View style={styles.header}>
            <Text variant="h2" style={{ flex: 1 }} accessibilityRole="header">
              {title}
            </Text>
            <Button variant="text" label={closeLabel} onPress={onClose} />
          </View>
          {scroll ? (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 560 }}>
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: gutter,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowRadius: 12,
    elevation: 12,
  },
  grab: { width: 32, height: 4, borderRadius: radius.sm, alignSelf: 'center', marginTop: space.s },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: space.s, marginBottom: space.s },
});
