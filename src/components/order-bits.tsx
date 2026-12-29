/** Buyer Protection pieces: cart icon, order status, order rows, countdowns, protection note. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/common';
import { CountBadge } from '@/components/notification-bell';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useNow } from '@/lib/clock';
import { formatRwf, formatStamp } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { formatCountdown, remainingMs } from '@/lib/orders';
import type { Order, OrderStatus, PayoutStatus } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

type Tone = 'neutral' | 'brand' | 'warning' | 'danger' | 'info';

/** Cart icon with the number of lines; logged-in only. */
export function CartButton({ boxed = false }: { boxed?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const { user } = useAuth();
  const { count } = useCart();
  const { t } = useI18n();
  if (!user) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? t('cart.iconCount', { count }) : t('cart.title')}
      onPress={() => router.push('/cart')}
      hitSlop={6}
      style={({ pressed }) => [boxed ? styles.boxed : styles.plain, pressed && styles.pressed]}>
      <Ionicons name="bag-handle-outline" size={22} color={colors.ink} />
      {count > 0 ? <CountBadge count={count} /> : null}
    </Pressable>
  );
}

const ORDER_TONE: Record<OrderStatus, Tone> = {
  pending_payment: 'warning',
  funded: 'info',
  delivered: 'info',
  completed: 'brand',
  cancelled: 'neutral',
  refunded: 'neutral',
  disputed: 'danger',
  resolved: 'neutral',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`orderStatus.${status}`)} tone={ORDER_TONE[status] ?? 'neutral'} />;
}

const PAYOUT_TONE: Record<PayoutStatus, Tone> = { pending: 'warning', sending: 'info', sent: 'brand', failed: 'danger' };

export function PayoutStatusBadge({ status }: { status: PayoutStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`payoutStatus.${status}`)} tone={PAYOUT_TONE[status] ?? 'neutral'} />;
}

/** "12:34" left until `until`, live; `onExpired` text once past. */
export function Countdown({ until, label, expired }: { until: string | null | undefined; label: string; expired: string }) {
  const styles = useStyles();
  const now = useNow(!!until);
  const ms = remainingMs(until, now);
  return (
    <Label style={[styles.countdown, ms === 0 && styles.countdownOver]}>
      {ms > 0 ? `${label} ${formatCountdown(ms)}` : expired}
    </Label>
  );
}

/** One line in the orders list. */
export function OrderRow({ order, onPress }: { order: Order; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const first = order.items[0];
  const more = order.items.length - 1;
  const other = order.my_role === 'seller' ? order.buyer : order.seller;
  const otherName = other.name || t('chat.someone');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {first?.photo_url ? (
        <Image source={{ uri: first.photo_url }} style={styles.photo} contentFit="cover" />
      ) : (
        <View style={[styles.photo, styles.photoEmpty]}>
          <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
        </View>
      )}
      <View style={styles.text}>
        <Label numberOfLines={1} style={styles.title}>
          {first?.title ?? ''}
          {more > 0 ? ` ${t('orders.more', { count: more })}` : ''}
        </Label>
        <Label variant="muted" numberOfLines={1} style={styles.small}>
          {t(order.my_role === 'seller' ? 'orders.boughtBy' : 'orders.soldBy', { name: otherName })} ·{' '}
          {formatStamp(order.created_at, locale)}
        </Label>
        <View style={styles.bottom}>
          <Label style={styles.total}>{formatRwf(order.total_rwf)}</Label>
          <OrderStatusBadge status={order.status} />
        </View>
      </View>
    </Pressable>
  );
}

/** What Buyer Protection is, in three short lines. */
export function ProtectionNote({ fee }: { fee?: number | null }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.note}>
      <View style={styles.noteTitle}>
        <Ionicons name="shield-checkmark" size={18} color={colors.primary} />
        <Label style={styles.bold}>{t('protection.title')}</Label>
      </View>
      <Label style={styles.small}>{t('protection.line1')}</Label>
      <Label style={styles.small}>{t('protection.line2')}</Label>
      <Label style={styles.small}>
        {fee != null ? t('protection.line3fee', { fee: formatRwf(fee) }) : t('protection.line3')}
      </Label>
      <Pressable accessibilityRole="link" onPress={() => router.push('/protection')} hitSlop={6}>
        <Label style={styles.more}>{t('protection.howItWorks')}</Label>
      </Pressable>
    </View>
  );
}

export function cancelReason(t: T, reason: string | null | undefined): string {
  if (!reason) return '';
  if (reason === 'payment_timeout') return t('cancelReason.payment_timeout');
  if (reason === 'handover_deadline') return t('cancelReason.handover_deadline');
  return reason;
}

export function decisionText(t: T, decision: string, sellerBps?: number | null): string {
  if (decision === 'release') return t('decision.release');
  if (decision === 'refund') return t('decision.refund');
  if (decision === 'split') {
    const seller = (sellerBps ?? 0) / 100;
    return t('decision.split', { seller: `${seller}%`, buyer: `${100 - seller}%` });
  }
  return decision;
}

const useStyles = makeStyles((c) => ({
  plain: { padding: 4 },
  boxed: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  countdown: { fontWeight: '700', color: c.warning, fontVariant: ['tabular-nums'] },
  countdownOver: { color: c.danger },
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  photo: { width: 56, height: 56, borderRadius: Radius.sm, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  small: { fontSize: 13 },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  total: { fontWeight: '600' },
  note: { backgroundColor: c.primarySoft, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs },
  noteTitle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  bold: { fontWeight: '700', color: c.primaryStrong },
  more: { fontSize: 14, fontWeight: '600', color: c.primary },
}));
