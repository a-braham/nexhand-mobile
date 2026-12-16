/** Shared building blocks: screen container, text, button, input. */
import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Radius, Spacing } from '@/constants/theme';

export function Screen({ children, scroll = false }: { children: ReactNode; scroll?: boolean }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

type TextVariant = 'title' | 'subtitle' | 'body' | 'muted' | 'error' | 'label';

export function Label({
  children,
  variant = 'body',
  style,
  numberOfLines,
  accessibilityLabel,
}: {
  children: ReactNode;
  variant?: TextVariant;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  accessibilityLabel?: string;
}) {
  return (
    <Text style={[textStyles[variant], style]} numberOfLines={numberOfLines} accessibilityLabel={accessibilityLabel}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  disabled,
  loading,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'link' | 'danger';
}) {
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        buttonStyles[variant],
        inactive && styles.disabled,
        pressed && styles.pressed,
      ]}>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? Colors.white : Colors.brand} />
      ) : (
        <Text style={buttonTextStyles[variant]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps) {
  return (
    <TextInput placeholderTextColor={Colors.textSecondary} {...props} style={[styles.input, props.style]} />
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, gap: Spacing.md },
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  button: {
    minHeight: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 17,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
});

const buttonStyles = StyleSheet.create({
  primary: { backgroundColor: Colors.brand },
  secondary: { backgroundColor: Colors.surface },
  link: { backgroundColor: 'transparent', minHeight: 36 },
  danger: { backgroundColor: Colors.dangerSoft },
});

const buttonTextStyles = StyleSheet.create({
  primary: { color: Colors.white, fontSize: 16, fontWeight: '600' },
  secondary: { color: Colors.text, fontSize: 16, fontWeight: '600' },
  link: { color: Colors.brand, fontSize: 15, fontWeight: '500' },
  danger: { color: Colors.danger, fontSize: 16, fontWeight: '600' },
});

const textStyles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '700', color: Colors.text },
  subtitle: { fontSize: 18, fontWeight: '600', color: Colors.text },
  body: { fontSize: 16, color: Colors.text },
  muted: { fontSize: 15, color: Colors.textSecondary },
  error: { fontSize: 15, color: Colors.danger },
  label: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary, textTransform: 'uppercase' },
});
