/** Shared building blocks: screen container, text, button, input. All colours come from the theme. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Radius, Spacing } from '@/constants/theme';
import { makeStyles, useColors } from '@/lib/theme';

export function Screen({ children, scroll = false }: { children: ReactNode; scroll?: boolean }) {
  const styles = useStyles();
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

type TextVariant = 'title' | 'subtitle' | 'body' | 'muted' | 'error' | 'label' | 'price' | 'small';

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
  const textStyles = useTextStyles();
  return (
    <Text style={[textStyles[variant], style]} numberOfLines={numberOfLines} accessibilityLabel={accessibilityLabel}>
      {children}
    </Text>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'accent' | 'outline' | 'link' | 'danger';

export function Button({
  title,
  onPress,
  disabled,
  loading,
  variant = 'primary',
  icon,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  icon?: ComponentProps<typeof Ionicons>['name'];
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const styles = useStyles();
  const buttonStyles = useButtonStyles();
  const buttonTextStyles = useButtonTextStyles();
  const colors = useColors();
  const inactive = disabled || loading;
  const fg =
    variant === 'primary'
      ? colors.onPrimary
      : variant === 'accent'
        ? colors.onAccent
        : variant === 'danger'
          ? colors.danger
          : variant === 'soft' || variant === 'link'
            ? colors.primaryStrong
            : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        buttonStyles[variant],
        inactive && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={buttonTextStyles[variant]} numberOfLines={2}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps) {
  const styles = useStyles();
  const colors = useColors();
  return <TextInput placeholderTextColor={colors.inkMuted} {...props} style={[styles.input, props.style]} />;
}

export function Centered({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.centered}>{children}</View>;
}

/** White (dark: raised) rounded card with a hairline border. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md },
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  button: {
    minHeight: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexShrink: 1 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 17,
    color: c.ink,
    backgroundColor: c.surface,
  },
  card: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
}));

const useButtonStyles = makeStyles((c) => ({
  primary: { backgroundColor: c.primary },
  secondary: { backgroundColor: c.muted },
  soft: { backgroundColor: c.primarySoft },
  accent: { backgroundColor: c.accent },
  outline: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  link: { backgroundColor: 'transparent', minHeight: 44 },
  danger: { backgroundColor: c.dangerSoft },
}));

const useButtonTextStyles = makeStyles((c) => ({
  primary: { color: c.onPrimary, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondary: { color: c.ink, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  soft: { color: c.primaryStrong, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  accent: { color: c.onAccent, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  outline: { color: c.ink, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  link: { color: c.primary, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  danger: { color: c.danger, fontSize: 16, fontWeight: '700', textAlign: 'center' },
}));

const useTextStyles = makeStyles((c) => ({
  title: { fontSize: 28, fontWeight: '800', color: c.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 18, fontWeight: '700', color: c.ink, letterSpacing: -0.2 },
  body: { fontSize: 16, color: c.ink },
  muted: { fontSize: 15, color: c.inkMuted },
  small: { fontSize: 13, color: c.inkMuted },
  error: { fontSize: 15, color: c.danger },
  label: { fontSize: 13, fontWeight: '700', color: c.inkMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  price: { fontSize: 18, fontWeight: '800', color: c.ink },
}));
