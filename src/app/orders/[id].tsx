import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { ChainEscrow } from '@/components/chain-escrow';
import { OrderReviewSection } from '@/components/review-bits';
import { ErrorView, ListRow, LoadingView, Notice } from '@/components/common';
import { ScheduleLines } from '@/components/event-bits';
import { eventPath } from '@/lib/bookings';
import { cancelReason, Countdown, decisionText, OrderStatusBadge } from '@/components/order-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/lib/clock';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { mapsUrl } from '@/lib/location';
import { ordersApi } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Order } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * One order, driven by `actions` (what I can do now; API-M2.md): pay, pickup code and
 * location (buyer), enter the code / mark delivered (seller), confirm, dispute, cancel.
 * Refreshes on `order.updated` over realtime.
 */
export default function OrderScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const now = useNow(true, 15_000);

  const load = useCallback(async () => {
    try {
      setOrder(await ordersApi.get(id));
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if ((event.type === 'order.updated' && event.order_id === id) || event.type === 'resync') load();
    else if (
      event.type === 'notification.new' &&
      event.notification.payload.order_id === id &&
      event.notification.kind.startsWith('dispute.')
    ) {
      load();
    }
  });

  if (!order) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const role = order.my_role === 'seller' ? 'seller' : 'buyer';
  const other = role === 'seller' ? order.buyer : order.seller;
  const otherName = other.name || t('chat.someone');
  const paid = !['pending_payment', 'cancelled'].includes(order.status);
  const lockedUntil =
    order.handover_locked_until && new Date(order.handover_locked_until).getTime() > now
      ? order.handover_locked_until
      : null;

  const run = async (name: string, task: () => Promise<Order | void>) => {
    setBusy(name);
    setActionError(null);
    try {
      const next = await task();
      if (next) setOrder(next);
    } catch (e) {
      setActionError(errorMessage(t, e));
      load();
    } finally {
      setBusy(null);
    }
  };

  const pay = () =>
    run('pay', async () => {
      const open = order.payment?.status === 'pending' ? order.payment : await ordersApi.pay(order.id);
      router.push({ pathname: '/payment/[id]', params: { id: open.id } });
    });

  const markDelivered = async () => {
    const ok = await confirm(t('order.deliveredConfirmTitle'), t('order.deliveredConfirmBody'), {
      ok: t('order.markDelivered'),
      cancel: t('common.cancel'),
    });
    if (ok) run('delivered', () => ordersApi.delivered(order.id));
  };

  const confirmReceived = async () => {
    const ok = await confirm(t('order.confirmTitle'), t('order.confirmBody', { name: otherName }), {
      ok: t('order.confirmOk'),
      cancel: t('common.cancel'),
    });
    if (ok) run('confirm', () => ordersApi.confirm(order.id));
  };

  const cancel = async () => {
    const body: MessageKey = !paid
      ? 'order.cancelUnpaidBody'
      : role === 'seller'
        ? 'order.cancelPaidSellerBody'
        : 'order.cancelUnpaidBody';
    const ok = await confirm(t('order.cancelTitle'), t(body, { amount: formatRwf(order.total_rwf) }), {
      ok: t('order.cancelOk'),
      cancel: t('common.back'),
      destructive: true,
    });
    if (ok) run('cancel', () => ordersApi.cancel(order.id));
  };

  const openMaps = async () => {
    const loc = order.pickup_location;
    if (!loc) return;
    try {
      await Linking.openURL(mapsUrl(loc));
    } catch {
      notify(t('order.pickupPlace'), `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`);
    }
  };

  /** Where a pre-order at an event is picked up, by the event's type. */
  const pickupLabel = (type: string) =>
    type === 'market' ? t('order.marketPickup') : type === 'pop_up' ? t('order.popUpPickup') : t('order.yardSalePickup');

  const openEventMaps = async () => {
    const ev = order.event;
    if (!ev?.address) return;
    try {
      await Linking.openURL(mapsUrl(ev.location, ev.address));
    } catch {
      notify(pickupLabel(ev.type), ev.address);
    }
  };

  const timeline: { at: string; label: string }[] = [
    { at: order.created_at, label: t('timeline.created') },
    order.funded_at ? { at: order.funded_at, label: t('timeline.funded') } : null,
    order.delivered_at ? { at: order.delivered_at, label: t('timeline.delivered') } : null,
    order.completed_at ? { at: order.completed_at, label: t('timeline.completed') } : null,
    order.cancelled_at
      ? {
          at: order.cancelled_at,
          label: t(order.status === 'refunded' ? 'timeline.refunded' : 'timeline.cancelled', {
            reason: cancelReason(t, order.cancel_reason),
          }),
        }
      : null,
  ].filter((x): x is { at: string; label: string } => !!x);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      <View style={styles.header}>
        <OrderStatusBadge status={order.status} />
        <Label variant="muted">
          {t(`fulfillment.${order.fulfillment}`)} · {t(role === 'buyer' ? 'orders.soldBy' : 'orders.boughtBy', { name: otherName })}
        </Label>
      </View>
      <Label>{t(`orderInfo.${order.status}.${role}`)}</Label>

      {/* Deadlines */}
      {order.status === 'pending_payment' && order.expires_at ? (
        <Countdown until={order.expires_at} label={t('order.holdLeft')} expired={t('order.holdOver')} />
      ) : null}
      {order.status === 'funded' && order.handover_deadline ? (
        <Notice tone="info">
          <Label>
            {t(role === 'seller' ? 'order.handoverBySeller' : 'order.handoverByBuyer', {
              time: formatDateTime(order.handover_deadline, locale),
            })}
          </Label>
        </Notice>
      ) : null}
      {order.status === 'delivered' && order.confirm_deadline ? (
        <Notice tone="info">
          <Label>
            {t(role === 'buyer' ? 'order.confirmByBuyer' : 'order.confirmBySeller', {
              time: formatDateTime(order.confirm_deadline, locale),
            })}
          </Label>
        </Notice>
      ) : null}

      {/* Yard sale order (M3): picked up at the sale; the address once funded.
          Pop-up pre-order (M4): picked up at the seller's table; the venue address is always there. */}
      {order.event ? (
        <View style={styles.eventBox}>
          <Label variant="label">
            {pickupLabel(order.event.type)}
          </Label>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: eventPath(order.event!.type), params: { id: order.event!.id } })}
            style={styles.eventTitle}>
            <Ionicons name={order.event.type === 'yard_sale' ? 'storefront-outline' : 'grid-outline'} size={18} color={colors.primary} />
            <Label style={[styles.bold, styles.fill]}>{order.event.title}</Label>
            <Ionicons name="chevron-forward" size={16} color={colors.inkMuted} />
          </Pressable>
          <ScheduleLines schedule={order.event.schedule} muted />
          {order.event.address ? (
            <>
              <Label style={styles.bold}>{order.event.address}</Label>
              <Button variant="secondary" title={t('order.openMaps')} onPress={openEventMaps} />
            </>
          ) : (
            <Label variant="muted">{t('order.yardSaleAddressLater')}</Label>
          )}
        </View>
      ) : null}

      {/* Buyer: pickup code and place */}
      {role === 'buyer' && order.pickup_code && order.status === 'funded' ? (
        <View style={styles.codeBox}>
          <Label variant="label">{t('order.pickupCode')}</Label>
          <Label style={styles.code} accessibilityLabel={order.pickup_code.split('').join(' ')}>
            {order.pickup_code.slice(0, 3)} {order.pickup_code.slice(3)}
          </Label>
          <View style={styles.warning}>
            <Ionicons name="warning" size={18} color={colors.warning} />
            <Label style={styles.warningText}>{t('order.codeWarning')}</Label>
          </View>
        </View>
      ) : null}
      {role === 'buyer' && order.pickup_location && ['funded', 'delivered', 'disputed'].includes(order.status) ? (
        <ListRow
          icon="location-outline"
          title={t('order.pickupPlace')}
          subtitle={t('order.pickupPlaceHint', { sector: order.pickup_location.sector })}
          onPress={openMaps}
          right={<Label style={styles.link}>{t('order.openMaps')}</Label>}
        />
      ) : null}

      {/* Seller: locked handover */}
      {role === 'seller' && lockedUntil ? (
        <Notice tone="danger">
          <Label>{t('order.locked', { time: formatDateTime(lockedUntil, locale) })}</Label>
        </Notice>
      ) : null}

      {/* Actions */}
      {actionError ? <Label variant="error">{actionError}</Label> : null}
      <View style={styles.actions}>
        {order.actions.pay ? (
          <Button title={t('checkout.pay', { amount: formatRwf(order.total_rwf) })} onPress={pay} loading={busy === 'pay'} />
        ) : null}
        {order.actions.handover ? (
          <Button
            title={t('order.enterCode')}
            disabled={!!lockedUntil}
            onPress={() => router.push({ pathname: '/handover', params: { orderId: order.id } })}
          />
        ) : null}
        {order.actions.mark_delivered ? (
          <Button title={t('order.markDelivered')} onPress={markDelivered} loading={busy === 'delivered'} />
        ) : null}
        {order.actions.confirm ? (
          <Button
            title={t('order.confirmReceived')}
            variant={order.actions.handover ? 'secondary' : 'primary'}
            onPress={confirmReceived}
            loading={busy === 'confirm'}
          />
        ) : null}
        {order.dispute ? (
          <Button
            variant="secondary"
            title={t(order.dispute.status === 'open' ? 'order.viewDispute' : 'order.viewDecision')}
            onPress={() => router.push({ pathname: '/dispute/[id]', params: { id: order.dispute!.id } })}
          />
        ) : order.actions.dispute ? (
          <Button
            variant="secondary"
            title={t('order.openDispute')}
            onPress={() => router.push({ pathname: '/dispute/new', params: { orderId: order.id } })}
          />
        ) : null}
        {order.actions.cancel ? (
          <Button variant="danger" title={t('order.cancel')} onPress={cancel} loading={busy === 'cancel'} />
        ) : null}
      </View>

      {order.dispute?.status === 'resolved' && order.dispute.decision ? (
        <Notice tone="info">
          <Label style={styles.bold}>{t('dispute.decided')}</Label>
          <Label>{decisionText(t, order.dispute.decision, order.dispute.seller_bps)}</Label>
        </Notice>
      ) : null}

      {/* Items and money */}
      <Label variant="label">{t('order.items')}</Label>
      {order.items.map((item) => (
        <Pressable
          key={item.item_id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.item_id } })}
          style={styles.itemRow}>
          {item.photo_url ? (
            <Image source={{ uri: item.photo_url }} style={styles.photo} contentFit="cover" />
          ) : (
            <View style={[styles.photo, styles.photoEmpty]}>
              <Ionicons name="image-outline" size={18} color={colors.inkMuted} />
            </View>
          )}
          <View style={styles.fill}>
            <Label numberOfLines={2}>{item.title}</Label>
            <Label variant="muted" style={styles.small}>
              {item.quantity} × {formatRwf(item.unit_price_rwf)}
              {item.offer_id ? ` · ${t('cart.agreedPrice')}` : ''}
            </Label>
          </View>
        </Pressable>
      ))}
      <View style={styles.sums}>
        <Sum label={t('cart.price')} value={order.price_rwf} />
        <Sum label={t('cart.protectionFee')} value={order.protection_fee_rwf} />
        <Sum label={t('cart.orderTotal')} value={order.total_rwf} strong />
        {role === 'seller' ? (
          <Label variant="muted" style={styles.small}>
            {t('order.sellerGets', { amount: formatRwf(order.price_rwf) })}
          </Label>
        ) : null}
      </View>

      {order.settlement_backend === 'solana' && order.chain ? <ChainEscrow chain={order.chain} escrowState={order.escrow_state} /> : null}

      <OrderReviewSection order={order} onChanged={load} />

      {order.conversation_id ? (
        <ListRow
          icon="chatbubbles-outline"
          title={t('order.chat', { name: otherName })}
          onPress={() => router.push({ pathname: '/chat/[id]', params: { id: order.conversation_id! } })}
        />
      ) : null}

      <Label variant="label">{t('order.timeline')}</Label>
      <View style={styles.timeline}>
        {timeline.map((entry, index) => (
          <View key={`${entry.at}-${index}`} style={styles.timelineRow}>
            <View style={styles.dot} />
            <View style={styles.fill}>
              <Label>{entry.label}</Label>
              <Label variant="muted" style={styles.small}>
                {formatDateTime(entry.at, locale)}
              </Label>
            </View>
          </View>
        ))}
        {order.dispute ? (
          <View style={styles.timelineRow}>
            <View style={[styles.dot, styles.dotDanger]} />
            <Label style={styles.fill}>
              {t(order.dispute.status === 'open' ? 'timeline.disputeOpen' : 'timeline.disputeResolved', {
                reason: t(`disputeReason.${order.dispute.reason}`),
              })}
            </Label>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Sum({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.sumRow}>
      <Label variant={strong ? 'body' : 'muted'} style={strong ? styles.bold : undefined}>
        {label}
      </Label>
      <Label style={strong ? styles.bold : undefined}>{formatRwf(value)}</Label>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  codeBox: {
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
  },
  code: { fontSize: 44, fontWeight: '800', letterSpacing: 6, color: c.ink, fontVariant: ['tabular-nums'] },
  warning: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  warningText: { flex: 1, fontSize: 14, color: c.warning },
  link: { color: c.primary, fontWeight: '600' },
  actions: { gap: Spacing.sm },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  fill: { flex: 1 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  photo: { width: 48, height: 48, borderRadius: Radius.sm, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  sums: { gap: 2 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeline: { gap: Spacing.sm },
  eventBox: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: c.muted },
  eventTitle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  timelineRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary, marginTop: 6 },
  dotDanger: { backgroundColor: c.danger },
}));
