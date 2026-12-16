/** Shared states and small building blocks used across M1 screens. */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, Centered, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import type { ItemStatus, PaymentStatus } from '@/lib/types';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function LoadingView() {
  return (
    <Centered>
      <ActivityIndicator color={Colors.brand} />
    </Centered>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <Centered>
      <Ionicons name="cloud-offline-outline" size={40} color={Colors.textSecondary} />
      <Label variant="error" style={styles.center}>
        {message}
      </Label>
      {onRetry ? <Button title={t('common.retry')} onPress={onRetry} /> : null}
    </Centered>
  );
}

export function EmptyView({
  icon = 'file-tray-outline',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={Colors.textSecondary} />
      <Label variant="subtitle" style={styles.center}>
        {title}
      </Label>
      {body ? (
        <Label variant="muted" style={styles.center}>
          {body}
        </Label>
      ) : null}
      {action}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={14} color={selected ? Colors.white : Colors.text} /> : null}
      <Label style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Label>
    </Pressable>
  );
}

export function ChipRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.chipRow, style]}>{children}</View>;
}

/** Small coloured pill. */
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'brand' | 'warning' | 'danger' | 'info';
}) {
  return (
    <View style={[styles.badge, badgeTones[tone]]}>
      <Label style={[styles.badgeText, badgeTextTones[tone]]}>{label}</Label>
    </View>
  );
}

const ITEM_STATUS_TONE: Record<ItemStatus, 'neutral' | 'brand' | 'warning' | 'danger' | 'info'> = {
  draft: 'neutral',
  in_review: 'info',
  pending_payment: 'warning',
  active: 'brand',
  expired: 'warning',
  sold: 'neutral',
  archived: 'neutral',
  removed: 'danger',
};

export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`status.${status}`)} tone={ITEM_STATUS_TONE[status]} />;
}

const PAYMENT_STATUS_TONE: Record<PaymentStatus, 'neutral' | 'brand' | 'warning' | 'danger' | 'info'> = {
  pending: 'warning',
  confirmed: 'brand',
  failed: 'danger',
  expired: 'neutral',
  rejected: 'danger',
  cancelled: 'neutral',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`paymentStatus.${status}`)} tone={PAYMENT_STATUS_TONE[status]} />;
}

/** Tappable row for menus (Profile → My listings, …). */
export function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={22} color={Colors.brand} /> : null}
      <View style={styles.rowText}>
        <Label>{title}</Label>
        {subtitle ? <Label variant="muted">{subtitle}</Label> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} /> : null)}
    </Pressable>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  children: ReactNode;
}) {
  return <View style={[styles.notice, noticeTones[tone]]}>{children}</View>;
}

export function IconButton({
  icon,
  label,
  onPress,
  color = Colors.text,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, (pressed || disabled) && styles.pressed]}>
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.xl },
  pressed: { opacity: 0.6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  chipSelected: { backgroundColor: Colors.brand, borderColor: Colors.brand },
  chipText: { fontSize: 14 },
  chipTextSelected: { color: Colors.white, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  badge: { borderRadius: Radius.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowText: { flex: 1, gap: 2 },
  notice: { borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs },
  iconButton: { padding: Spacing.xs },
});

const badgeTones = StyleSheet.create({
  neutral: { backgroundColor: Colors.surface },
  brand: { backgroundColor: Colors.brandSoft },
  warning: { backgroundColor: Colors.warningSoft },
  danger: { backgroundColor: Colors.dangerSoft },
  info: { backgroundColor: Colors.infoSoft },
});

const badgeTextTones = StyleSheet.create({
  neutral: { color: Colors.textSecondary },
  brand: { color: Colors.brandDark },
  warning: { color: Colors.warning },
  danger: { color: Colors.danger },
  info: { color: Colors.info },
});

const noticeTones = StyleSheet.create({
  info: { backgroundColor: Colors.infoSoft },
  warning: { backgroundColor: Colors.warningSoft },
  danger: { backgroundColor: Colors.dangerSoft },
  success: { backgroundColor: Colors.brandSoft },
});
