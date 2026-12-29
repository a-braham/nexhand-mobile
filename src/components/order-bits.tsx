/** Buyer Protection pieces: cart icon, order status, order rows, countdowns, protection note. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Badge, type BadgeTone } from '@/components/common';
import { SellerRow } from '@/components/reputation';
import { CountBadge } from '@/components/notification-bell';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useNow } from '@/lib/clock';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { formatCountdown, remainingMs } from '@/lib/orders';
import { usePublicUser } from '@/lib/public-users';
import type { Locale, Order, OrderStatus, PayoutStatus } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

type Tone = BadgeTone;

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
  delivered: 'warning',
  completed: 'success',
  cancelled: 'neutral',
  refunded: 'neutral',
  disputed: 'danger',
  resolved: 'neutral',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`orderStatus.${status}`)} tone={ORDER_TONE[status] ?? 'neutral'} />;
}

const PAYOUT_TONE: Record<PayoutStatus, Tone> = { pending: 'warning', sending: 'info', sent: 'success', failed: 'danger' };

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

/** What an order's card says now: the pill, a line of context and the next step (DESIGN-BRIEF §4, Orders · States). */
export type OrderState = { label: string; tone: Tone; line: string; action?: string };

export function orderState(t: T, order: Order, locale: Locale, now: number): OrderState {
  const buyer = order.my_role !== 'seller';
  const other = (buyer ? order.seller : order.buyer).name || t('chat.someone');
  const when = (iso?: string | null) => (iso ? formatDateTime(iso, locale) : '');
  const hoursLeft = (iso?: string | null) =>
    iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 3_600_000)) : 0;
  switch (order.status) {
    case 'pending_payment':
      return {
        label: t('orderStatus.pending_payment'),
        tone: 'warning',
        line: buyer ? t('orderState.payLine') : t('orderState.payLineSeller', { name: other }),
        action: buyer && order.actions.pay ? t('orderState.pay') : undefined,
      };
    case 'funded':
      return {
        label: order.event ? t('orderState.atEvent') : t('orderStatus.funded'),
        tone: order.event ? 'success' : 'info',
        line: order.handover_deadline ? t('orderState.handoverBy', { time: when(order.handover_deadline) }) : '',
        action: buyer
          ? order.pickup_code
            ? t('orderState.showCode')
            : undefined
          : order.actions.handover
            ? t('orderState.enterCode')
            : undefined,
      };
    case 'delivered':
      return {
        label: order.confirm_deadline
          ? t('orderState.deliveredConfirm', { hours: hoursLeft(order.confirm_deadline) })
          : t('orderStatus.delivered'),
        tone: 'warning',
        line: order.delivered_at
          ? buyer
            ? t('orderState.markedDelivered', { name: other, time: when(order.delivered_at) })
            : t('orderState.youMarkedDelivered', { time: when(order.delivered_at) })
          : '',
        action: buyer && order.actions.confirm ? t('orderState.received') : undefined,
      };
    case 'completed':
      return {
        label: t('orderStatus.completed'),
        tone: 'success',
        line: order.completed_at ? t('orderState.receivedOn', { time: when(order.completed_at) }) : '',
        action: order.actions.review ? t('orderState.review') : undefined,
      };
    case 'cancelled':
      return order.cancel_reason === 'payment_timeout'
        ? { label: t('orderState.timedOut'), tone: 'neutral', line: t('orderState.nothingCharged') }
        : { label: t('orderStatus.cancelled'), tone: 'neutral', line: cancelReasonLine(t, order.cancel_reason) };
    case 'refunded':
      return order.cancel_reason === 'handover_deadline'
        ? { label: t('orderState.notHandedOver'), tone: 'neutral', line: t('orderState.refundedFull') }
        : { label: t('orderStatus.refunded'), tone: 'neutral', line: t('orderState.refundedFull') };
    case 'disputed':
      return {
        label: t('orderStatus.disputed'),
        tone: 'danger',
        line: t('orderState.arbiterReviewing'),
        action: order.dispute ? t('order.viewDispute') : undefined,
      };
    case 'resolved':
      return {
        label: t('orderStatus.resolved'),
        tone: 'neutral',
        line: order.dispute?.decision ? decisionText(t, order.dispute.decision, order.dispute.seller_bps) : '',
        action: order.dispute ? t('orderState.readDecision') : undefined,
      };
    default:
      return { label: t(`orderStatus.${order.status}` as MessageKey), tone: 'neutral', line: '' };
  }
}

function cancelReasonLine(t: T, reason: string | null | undefined): string {
  if (!reason) return '';
  if (reason === 'payment_timeout' || reason === 'handover_deadline') return cancelReason(t, reason);
  return reason;
}

/** One order card in the lists (Orders · States): photo, title, status pill, context and the next step. */
export function OrderRow({ order, onPress }: { order: Order; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const now = useNow(order.status === 'delivered', 60_000);
  const first = order.items[0];
  const more = order.items.length - 1;
  const other = order.my_role === 'seller' ? order.buyer : order.seller;
  const otherName = other.name || t('chat.someone');
  const state = orderState(t, order, locale, now);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${first?.title ?? ''}, ${state.label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {first?.photo_url ? (
        <Image source={{ uri: first.photo_url }} style={styles.photo} contentFit="cover" />
      ) : (
        <View style={[styles.photo, styles.photoEmpty]}>
          <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
        </View>
      )}
      <View style={styles.text}>
        <Label numberOfLines={2} style={styles.title}>
          {first?.title ?? ''}
          {more > 0 ? ` ${t('orders.more', { count: more })}` : ''}
        </Label>
        <Badge label={state.label} tone={state.tone} />
        <Label variant="small" numberOfLines={3}>
          {state.line ||
            `${t(order.my_role === 'seller' ? 'orders.to' : 'orders.from', { name: otherName })} · ${formatRwf(order.total_rwf)}`}
        </Label>
      </View>
      {state.action ? (
        <View style={styles.rowAction}>
          <Label style={styles.rowActionText} numberOfLines={2}>
            {state.action}
          </Label>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Two-line stack header title: "Cart" over "3 items · 2 sellers". */
export function HeaderTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.headerTitle} accessibilityRole="header">
      <Label style={styles.headerTitleText} numberOfLines={1}>
        {title}
      </Label>
      {subtitle ? (
        <Label variant="small" numberOfLines={1}>
          {subtitle}
        </Label>
      ) : null}
    </View>
  );
}

/** Yellow pill with a live countdown ("Held 11:42"); turns red when the time is up. */
export function HeldPill({ until, label, expired }: { until: string | null | undefined; label: string; expired: string }) {
  const styles = useStyles();
  const colors = useColors();
  const now = useNow(!!until);
  const ms = remainingMs(until, now);
  return (
    <View style={[styles.held, ms === 0 && styles.heldOver]}>
      <Ionicons name="stopwatch-outline" size={16} color={ms === 0 ? colors.danger : colors.warning} />
      <Label style={[styles.heldText, ms === 0 && styles.heldTextOver]}>
        {ms > 0 ? `${label} ${formatCountdown(ms)}` : expired}
      </Label>
    </View>
  );
}

/**
 * Seller of a cart group / checkout order with compact reputation (DESIGN-BRIEF §2.2). The cart and order
 * only carry name and avatar, so reputation comes from `GET /v1/users/{id}` (cached).
 */
export function CompactSeller({
  seller,
  onPress,
}: {
  seller: { id: string; name?: string | null; avatar_url?: string | null };
  onPress?: () => void;
}) {
  const profile = usePublicUser(seller.id);
  return (
    <SellerRow
      compact
      onPress={onPress}
      seller={{
        id: seller.id,
        name: profile?.name ?? seller.name,
        avatar_url: profile?.avatar_url ?? seller.avatar_url,
        verified: profile?.verified,
        reputation: profile?.reputation ?? null,
      }}
    />
  );
}

/** "Label ........ value" money row; `strong` for totals, `muted` for secondary lines. */
export function MoneyRow({
  label,
  value,
  strong,
  prefix = '',
  plain = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
  prefix?: string;
  /** Digits only ("3,250"), without " RWF". */
  plain?: boolean;
}) {
  const styles = useStyles();
  const text = formatRwf(value);
  return (
    <View style={styles.moneyRow}>
      <Label variant={strong ? 'body' : 'muted'} style={[styles.moneyLabel, strong && styles.moneyStrong]}>
        {label}
      </Label>
      <Label style={[styles.moneyValue, strong && styles.moneyStrong]}>
        {prefix}
        {plain ? text.replace(/ RWF$/, '') : text}
      </Label>
    </View>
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm + 4,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  photo: { width: 64, height: 64, borderRadius: Radius.md, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '800' },
  small: { fontSize: 13 },
  rowAction: {
    backgroundColor: c.primarySoft,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 120,
  },
  rowActionText: { color: c.primaryStrong, fontWeight: '700', fontSize: 14, textAlign: 'center' },
  note: { backgroundColor: c.primarySoft, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs },
  noteTitle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  bold: { fontWeight: '700', color: c.primaryStrong },
  more: { fontSize: 14, fontWeight: '600', color: c.primary },
  headerTitle: { gap: 0, maxWidth: 260 },
  headerTitleText: { fontSize: 20, fontWeight: '800', color: c.ink, letterSpacing: -0.3 },
  held: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: c.warningSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  heldOver: { backgroundColor: c.dangerSoft },
  heldText: { fontWeight: '700', fontSize: 14, color: c.warning, fontVariant: ['tabular-nums'] },
  heldTextOver: { color: c.danger },
  moneyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.sm, flexWrap: 'wrap' },
  moneyLabel: { flexShrink: 1, fontSize: 15 },
  moneyValue: { fontSize: 15, fontWeight: '600', color: c.ink, textAlign: 'right', fontVariant: ['tabular-nums'] },
  moneyStrong: { fontWeight: '800', color: c.ink },
}));
