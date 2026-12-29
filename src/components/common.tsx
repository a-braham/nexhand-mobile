/** Shared states and small building blocks used across M1 screens. */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, Centered, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import type { ItemStatus, PaymentStatus } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function LoadingView() {
  const colors = useColors();
  return (
    <Centered>
      <ActivityIndicator color={colors.primary} />
    </Centered>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <Centered>
      <Ionicons name="cloud-offline-outline" size={40} color={colors.inkMuted} />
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
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={colors.inkMuted} />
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
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={14} color={selected ? colors.canvas : colors.ink} /> : null}
      <Label style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Label>
    </Pressable>
  );
}

export function ChipRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.chipRow, style]}>{children}</View>;
}

export type BadgeTone = 'neutral' | 'brand' | 'warning' | 'danger' | 'info' | 'success' | 'accent';

/** Small coloured pill (status always has text, never colour alone). */
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: BadgeTone;
}) {
  const styles = useStyles();
  const badgeTones = useBadgeTones();
  const badgeTextTones = useBadgeTextTones();
  return (
    <View style={[styles.badge, badgeTones[tone]]}>
      <Label style={[styles.badgeText, badgeTextTones[tone]]}>{label}</Label>
    </View>
  );
}

const ITEM_STATUS_TONE: Record<ItemStatus, BadgeTone> = {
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

const PAYMENT_STATUS_TONE: Record<PaymentStatus, BadgeTone> = {
  pending: 'warning',
  confirmed: 'success',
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
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={22} color={colors.primary} /> : null}
      <View style={styles.rowText}>
        <Label>{title}</Label>
        {subtitle ? <Label variant="muted">{subtitle}</Label> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} /> : null)}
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
  const styles = useStyles();
  const noticeTones = useNoticeTones();
  return <View style={[styles.notice, noticeTones[tone]]}>{children}</View>;
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, (pressed || disabled) && styles.pressed]}>
      <Ionicons name={icon} size={22} color={color ?? colors.ink} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  center: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.xl },
  pressed: { opacity: 0.6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    paddingHorizontal: Spacing.md,
    minHeight: 40,
  },
  chipSelected: { backgroundColor: c.ink, borderColor: c.ink },
  chipText: { fontSize: 15, fontWeight: '600' },
  chipTextSelected: { color: c.canvas, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  badge: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowText: { flex: 1, gap: 2 },
  notice: { borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
}));

const useBadgeTones = makeStyles((c) => ({
  neutral: { backgroundColor: c.muted },
  brand: { backgroundColor: c.primarySoft },
  warning: { backgroundColor: c.warningSoft },
  danger: { backgroundColor: c.dangerSoft },
  info: { backgroundColor: c.infoSoft },
  success: { backgroundColor: c.successSoft },
  accent: { backgroundColor: c.accent },
}));

const useBadgeTextTones = makeStyles((c) => ({
  neutral: { color: c.inkMuted },
  brand: { color: c.primaryStrong },
  warning: { color: c.warning },
  danger: { color: c.danger },
  info: { color: c.info },
  success: { color: c.success },
  accent: { color: c.onAccent },
}));

const useNoticeTones = makeStyles((c) => ({
  info: { backgroundColor: c.infoSoft },
  warning: { backgroundColor: c.warningSoft },
  danger: { backgroundColor: c.dangerSoft },
  success: { backgroundColor: c.primarySoft },
}));


/** Grey block that stands in for content while it loads. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const extra = useExtraStyles();
  return <View style={[extra.skeleton, style]} accessibilityElementsHidden importantForAccessibility="no" />;
}

/** Segmented control ("Items | Happening", "Chats | Buying | Selling"). Labels wrap rather than clip. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; badge?: number }[];
  onChange: (value: T) => void;
}) {
  const extra = useExtraStyles();
  return (
    <View style={extra.segment} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[extra.segmentItem, selected && extra.segmentItemSelected]}>
            <Label style={[extra.segmentText, selected && extra.segmentTextSelected]} numberOfLines={2}>
              {option.label}
            </Label>
            {option.badge ? (
              <View style={extra.segmentBadge}>
                <Label style={extra.segmentBadgeText}>{option.badge > 99 ? '99+' : option.badge}</Label>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Round avatar: the photo, or initials on the soft yellow disc from the designs. */
export function Avatar({ uri, name, size = 48 }: { uri?: string | null; name?: string | null; size?: number }) {
  const extra = useExtraStyles();
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[extra.avatar, box]} contentFit="cover" />;
  return (
    <View style={[extra.avatar, box]}>
      <Label style={[extra.avatarText, { fontSize: Math.round(size * 0.36) }]}>{initials(name)}</Label>
    </View>
  );
}

export function initials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')).toUpperCase();
}

/** Small yellow count badge on header icons (cart, bell). */
export function CountBadge({ count }: { count: number }) {
  const extra = useExtraStyles();
  if (count <= 0) return null;
  return (
    <View style={extra.countBadge} pointerEvents="none">
      <Label style={extra.countText}>{count > 99 ? '99+' : count}</Label>
    </View>
  );
}

/** Round surface button used in headers (cart, bell, settings). */
export function RoundButton({
  icon,
  label,
  onPress,
  count = 0,
  tone = 'surface',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  count?: number;
  tone?: 'surface' | 'scrim';
}) {
  const extra = useExtraStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [extra.round, tone === 'scrim' && extra.roundScrim, pressed && extra.pressed]}>
      <Ionicons name={icon} size={22} color={colors.ink} />
      <CountBadge count={count} />
    </Pressable>
  );
}

const useExtraStyles = makeStyles((c) => ({
  pressed: { opacity: 0.6 },
  skeleton: { backgroundColor: c.skeleton, borderRadius: Radius.md },
  segment: {
    flexDirection: 'row',
    backgroundColor: c.muted,
    borderRadius: Radius.lg,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  segmentItemSelected: {
    backgroundColor: c.surface,
    shadowColor: c.ink,
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: { fontSize: 15, fontWeight: '600', color: c.inkMuted, textAlign: 'center' },
  segmentTextSelected: { color: c.primaryStrong, fontWeight: '700' },
  segmentBadge: { backgroundColor: c.accent, borderRadius: Radius.pill, paddingHorizontal: 6, minWidth: 20 },
  segmentBadgeText: { color: c.onAccent, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  avatar: { backgroundColor: c.avatarBg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarText: { color: c.avatarInk, fontWeight: '800' },
  countBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: c.canvas,
  },
  countText: { color: c.onAccent, fontSize: 11, fontWeight: '800' },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundScrim: { backgroundColor: c.scrim, borderWidth: 0 },
}));
