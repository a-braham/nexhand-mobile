import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { ChainEscrow } from '@/components/chain-escrow';
import { OrderReviewSection } from '@/components/review-bits';
import { ErrorView, type IconName, ListRow, LoadingView, Notice } from '@/components/common';
import { ScheduleLines } from '@/components/event-bits';
import { eventPath } from '@/lib/bookings';
import {
  cancelReason,
  CompactSeller,
  decisionText,
  HeaderTitle,
  HeldPill,
  MoneyRow,
  OrderStatusBadge,
} from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { usePricing } from '@/lib/catalog';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/lib/clock';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf, formatTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { mapsUrl } from '@/lib/location';
import { ordersApi } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Order } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * One order, driven by `actions` (what I can do now; API-M2.md): pay, pickup code + QR and
 * location (buyer), enter the code or scan the buyer's QR / mark delivered (seller), confirm, dispute, cancel.
 * The seller row reads `seller.reputation` from the order itself (M6a.1).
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
  const params = useLocalSearchParams<{ sheet?: string }>();
  const pricing = usePricing().data;
  const [sheetOpen, setSheetOpen] = useState(params.sheet === 'actions');
  const [sheetChoice, setSheetChoice] = useState<'delivered' | 'cancel' | null>(params.sheet === 'actions' ? 'cancel' : null);
  const [cancelText, setCancelText] = useState('');
  // Handover's "Cancel order" returns here with `sheet=actions`: open the sheet when that param arrives.
  const [seenSheetParam, setSeenSheetParam] = useState(params.sheet);
  if (params.sheet !== seenSheetParam) {
    setSeenSheetParam(params.sheet);
    if (params.sheet === 'actions') {
      setSheetChoice('cancel');
      setSheetOpen(true);
    }
  }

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

  const confirmReceived = async () => {
    const ok = await confirm(t('order.confirmTitle'), t('order.confirmBody', { name: otherName }), {
      ok: t('order.confirmOk'),
      cancel: t('common.cancel'),
    });
    if (ok) run('confirm', () => ordersApi.confirm(order.id));
  };

  /** Buyer: cancel an unpaid order (confirm dialog). Sellers use the actions sheet (with a reason). */
  const cancelUnpaid = async () => {
    const ok = await confirm(t('order.cancelTitle'), t('order.cancelUnpaidBody'), {
      ok: t('order.cancelOk'),
      cancel: t('common.back'),
      destructive: true,
    });
    if (ok) run('cancel', () => ordersApi.cancel(order.id));
  };

  const confirmSheet = async () => {
    if (sheetChoice === 'delivered') {
      setSheetOpen(false);
      await run('delivered', () => ordersApi.delivered(order.id));
    } else if (sheetChoice === 'cancel') {
      setSheetOpen(false);
      await run('cancel', () => ordersApi.cancel(order.id, cancelText.trim() || undefined));
    }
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

  const first = order.items[0];
  const pricingConfirmHours = pricing?.orders.confirm_hours;
  const showCode = role === 'buyer' && !!order.pickup_code && order.status === 'funded';
  // `pickup_qr` is the buyer's, only while funded (API-M6.md §7.3).
  const pickupQr = role === 'buyer' && order.status === 'funded' ? order.pickup_qr : null;
  const pickupRules = pricing?.pickup_code;
  const canSheet = role === 'seller' && (order.actions.mark_delivered || order.actions.cancel);
  const daysLeft = (iso?: string | null) =>
    iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 86_400_000)) : 0;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <HeaderTitle
              title={first?.title ?? t('order.title')}
              subtitle={
                role === 'seller'
                  ? t('handover.sellingTo', { name: otherName })
                  : t('order.fromNamed', { name: otherName })
              }
            />
          ),
          headerRight: () => <OrderStatusBadge status={order.status} />,
        }}
      />
      {showCode || pickupQr ? <KeepScreenAwake /> : null}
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
        {/* Buyer: pickup code and QR (frame `Order Pickup · Default`), kept on screen (the screen stays awake).
            The QR is black on white in both themes so it scans from a dark screen too. */}
        {(showCode && order.pickup_code) || pickupQr ? (
          <View style={styles.codeCard}>
            <Label style={styles.codeTitle}>{t('order.showTo', { name: otherName })}</Label>
            {showCode && order.pickup_code ? (
              <View style={styles.codeDigits} accessible accessibilityLabel={`${t('order.pickupCode')}: ${order.pickup_code.split('').join(' ')}`}>
                {order.pickup_code.split('').map((digit, i) => (
                  <View key={i} style={styles.codeDigit}>
                    <Label style={styles.codeDigitText}>{digit}</Label>
                  </View>
                ))}
              </View>
            ) : null}
            {pickupQr ? (
              <View style={styles.qrBox} accessible accessibilityRole="image" accessibilityLabel={t('order.qrLabel', { name: otherName })}>
                <QRCode value={pickupQr} size={200} color={colors.qrDark} backgroundColor={colors.qrLight} ecl="M" />
              </View>
            ) : null}
            {pickupRules ? (
              <Label style={styles.codeRule}>
                {t('order.lockRule', {
                  count: pickupRules.max_attempts,
                  lock: t('time.minutes', { count: pickupRules.lock_minutes }),
                })}
              </Label>
            ) : null}
            <Label style={styles.codeHint}>{t('order.codeWarning', { name: otherName })}</Label>
          </View>
        ) : null}

        {/* Buyer: who's selling, with reputation from the order (no `/users/{id}` call) */}
        {role === 'buyer' ? (
          <View style={styles.card}>
            <CompactSeller
              seller={order.seller}
              onPress={() =>
                router.push({ pathname: '/seller/[id]', params: { id: order.seller.id, name: order.seller.name ?? '' } })
              }
            />
          </View>
        ) : null}

        {/* Seller: what they receive */}
        {role === 'seller' && ['pending_payment', 'funded', 'delivered', 'disputed'].includes(order.status) ? (
          <View style={styles.receive}>
            <Ionicons name="wallet-outline" size={24} color={colors.success} />
            <View style={styles.fill}>
              <Label variant="small">{t('handover.youReceive')}</Label>
              <Label style={styles.receiveAmount}>{formatRwf(order.price_rwf)}</Label>
              <Label variant="small">{t('order.fullPriceNote')}</Label>
            </View>
          </View>
        ) : null}

        <Label variant="muted">{t(`orderInfo.${order.status}.${role}`)}</Label>

        {order.status === 'pending_payment' && order.expires_at ? (
          <HeldPill until={order.expires_at} label={t('checkout.held')} expired={t('order.holdOver')} />
        ) : null}

        {/* Event pickup (yard sale address once funded; pop-up/market venue) */}
        {order.event ? (
          <View style={styles.card}>
            <Label variant="label">{pickupLabel(order.event.type)}</Label>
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
              <Pressable accessibilityRole="button" onPress={openEventMaps} style={styles.placeRow}>
                <View style={styles.placeIcon}>
                  <Ionicons name="location-outline" size={22} color={colors.danger} />
                </View>
                <Label style={[styles.bold, styles.fill]}>{order.event.address}</Label>
                <Ionicons name="navigate-outline" size={22} color={colors.primary} />
              </Pressable>
            ) : (
              <Label variant="small">{t('order.yardSaleAddressLater')}</Label>
            )}
          </View>
        ) : null}

        {/* Buyer: pickup place (exact point once paid) */}
        {role === 'buyer' && order.pickup_location && ['funded', 'delivered', 'disputed'].includes(order.status) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('order.pickupPlace')}: ${order.pickup_location.sector}. ${t('order.openMaps')}`}
            onPress={openMaps}
            style={[styles.card, styles.placeRow]}>
            <View style={styles.placeIcon}>
              <Ionicons name="location-outline" size={22} color={colors.danger} />
            </View>
            <View style={styles.fill}>
              <Label style={styles.bold}>{order.pickup_location.sector}</Label>
              <Label variant="small">{t('order.pickupPlaceExact')}</Label>
            </View>
            <Ionicons name="navigate-outline" size={22} color={colors.primary} />
          </Pressable>
        ) : null}

        {/* Where the money is */}
        {order.funded_at && ['funded', 'delivered', 'disputed'].includes(order.status) ? (
          <View style={styles.card}>
            <MoneyStep
              done
              title={role === 'buyer' ? t('order.step.paid') : t('order.step.buyerPaid', { name: otherName })}
              body={`${formatRwf(order.total_rwf)} · ${formatDateTime(order.funded_at, locale)}`}
            />
            <MoneyStep done title={t('order.step.held')} body={t(role === 'buyer' ? 'order.step.heldBuyer' : 'order.step.heldSeller')} />
            {order.status === 'funded' && order.handover_deadline ? (
              <MoneyStep
                title={t(role === 'buyer' ? 'order.step.autoRefund' : 'order.step.handOver')}
                body={t('order.step.byDeadline', {
                  time: formatDateTime(order.handover_deadline, locale),
                  count: daysLeft(order.handover_deadline),
                })}
              />
            ) : null}
            {order.status === 'delivered' && order.confirm_deadline ? (
              <MoneyStep
                title={t(role === 'buyer' ? 'order.step.confirmBy' : 'order.step.autoRelease')}
                body={t('order.step.byDeadline', {
                  time: formatDateTime(order.confirm_deadline, locale),
                  count: daysLeft(order.confirm_deadline),
                })}
              />
            ) : null}
          </View>
        ) : null}

        {role === 'seller' && lockedUntil ? (
          <View style={styles.locked}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.warning} />
            <Label style={styles.lockedText}>{t('handover.lockedShort', { time: formatTime(lockedUntil), name: otherName })}</Label>
          </View>
        ) : null}

        {order.dispute?.status === 'resolved' && order.dispute.decision ? (
          <Notice tone="info">
            <Label style={styles.bold}>{t('dispute.decided')}</Label>
            <Label>{decisionText(t, order.dispute.decision, order.dispute.seller_bps)}</Label>
          </Notice>
        ) : null}

        {actionError ? (
          <Notice tone="danger">
            <Label variant="error">{actionError}</Label>
          </Notice>
        ) : null}

        {/* Items and money */}
        <View style={styles.card}>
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
                <Label numberOfLines={2} style={styles.bold}>
                  {item.title}
                </Label>
                <Label variant="small">
                  {t('cart.qty', { count: item.quantity })} · {formatRwf(item.unit_price_rwf)}
                  {item.offer_id ? ` · ${t('cart.agreedPrice')}` : ''}
                </Label>
              </View>
            </Pressable>
          ))}
          <View style={styles.divider} />
          <MoneyRow label={t('cart.price')} value={order.price_rwf} plain />
          <MoneyRow label={t('cart.protectionFee')} value={order.protection_fee_rwf} prefix="+" plain />
          <MoneyRow label={t('cart.orderTotal')} value={order.total_rwf} strong />
          <Label variant="small">
            {t(`fulfillment.${order.fulfillment}`)}
            {role === 'seller' ? ` · ${t('order.sellerGets', { amount: formatRwf(order.price_rwf) })}` : ''}
          </Label>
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

        <View style={styles.card}>
          <Label variant="label">{t('order.timeline')}</Label>
          {timeline.map((entry, index) => (
            <View key={`${entry.at}-${index}`} style={styles.timelineRow}>
              <View style={styles.dot} />
              <View style={styles.fill}>
                <Label>{entry.label}</Label>
                <Label variant="small">{formatDateTime(entry.at, locale)}</Label>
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

      {/* Actions, driven by `order.actions` */}
      {order.actions.pay ||
      order.actions.handover ||
      order.actions.confirm ||
      order.actions.dispute ||
      order.dispute ||
      canSheet ||
      (role === 'buyer' && order.actions.cancel) ? (
        <View style={styles.footer}>
          {order.actions.pay ? (
            <Button title={t('checkout.pay', { amount: formatRwf(order.total_rwf) })} onPress={pay} loading={busy === 'pay'} />
          ) : null}
          {order.actions.handover ? (
            <View style={styles.row}>
              <Button
                icon="qr-code-outline"
                title={t('order.scanNamedQr', { name: otherName })}
                disabled={!!lockedUntil}
                onPress={() => router.push({ pathname: '/handover', params: { orderId: order.id, mode: 'scan' } })}
                style={styles.fill}
              />
              <Button
                variant="outline"
                title={t('order.enterNamedCode', { name: otherName })}
                disabled={!!lockedUntil}
                onPress={() => router.push({ pathname: '/handover', params: { orderId: order.id } })}
                style={styles.fill}
              />
            </View>
          ) : null}
          {order.actions.confirm ? (
            <Button
              title={t('order.receivedRelease')}
              variant={order.actions.handover ? 'outline' : 'primary'}
              onPress={confirmReceived}
              loading={busy === 'confirm'}
            />
          ) : null}
          {order.dispute ? (
            <Button
              variant="outline"
              title={t(order.dispute.status === 'open' ? 'order.viewDispute' : 'order.viewDecision')}
              onPress={() => router.push({ pathname: '/dispute/[id]', params: { id: order.dispute!.id } })}
            />
          ) : order.actions.dispute ? (
            <Button
              variant="danger"
              title={t('order.somethingWrong')}
              onPress={() => router.push({ pathname: '/dispute/new', params: { orderId: order.id } })}
            />
          ) : null}
          {canSheet ? (
            <Button
              variant="outline"
              title={t('order.otherActions')}
              onPress={() => {
                setSheetChoice(order.actions.mark_delivered ? 'delivered' : 'cancel');
                setSheetOpen(true);
              }}
              loading={busy === 'delivered' || busy === 'cancel'}
            />
          ) : null}
          {role === 'buyer' && order.actions.cancel ? (
            <Button variant="danger" title={t('order.cancel')} onPress={cancelUnpaid} loading={busy === 'cancel'} />
          ) : null}
        </View>
      ) : null}

      {/* Seller: mark delivered / cancel and refund (frame `Order · Mark delivered + cancel`) */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSheetOpen(false)} accessibilityLabel={t('common.close')} />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <Label variant="subtitle" style={styles.sheetTitle}>
            {t('order.sheetTitle', { item: first?.title ?? '', name: otherName })}
          </Label>
          {order.actions.mark_delivered ? (
            <SheetOption
              icon="car-outline"
              title={t('order.markDelivered')}
              body={
                pricingConfirmHours
                  ? t('order.markDeliveredBody', { name: otherName, hours: pricingConfirmHours })
                  : t('order.deliveredConfirmBody')
              }
              selected={sheetChoice === 'delivered'}
              onPress={() => setSheetChoice('delivered')}
            />
          ) : null}
          {order.actions.cancel ? (
            <SheetOption
              danger
              icon="arrow-undo-outline"
              title={paid ? t('order.cancelRefund', { name: otherName }) : t('order.cancel')}
              body={
                paid
                  ? t('order.cancelRefundBody', {
                      name: otherName,
                      amount: formatRwf(order.price_rwf),
                      fee: formatRwf(order.protection_fee_rwf),
                    })
                  : t('order.cancelUnpaidBody')
              }
              selected={sheetChoice === 'cancel'}
              onPress={() => setSheetChoice('cancel')}
            />
          ) : null}
          {sheetChoice === 'cancel' ? (
            <Input
              value={cancelText}
              onChangeText={setCancelText}
              placeholder={t('order.reasonShownTo', { name: otherName })}
              accessibilityLabel={t('order.reasonShownTo', { name: otherName })}
              multiline
              maxLength={500}
              style={styles.reason}
            />
          ) : null}
          <Button title={t('order.confirmOk')} onPress={confirmSheet} disabled={!sheetChoice} />
        </View>
      </Modal>
    </View>
  );
}

/** Keeps the screen on while it's mounted (the pickup code is being shown). */
function KeepScreenAwake() {
  useKeepAwake();
  return null;
}

function MoneyStep({ title, body, done = false }: { title: string; body: string; done?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.step}>
      <View style={[styles.stepDot, done ? styles.stepDone : styles.stepPending]}>
        <Ionicons name={done ? 'checkmark' : 'time-outline'} size={14} color={done ? colors.onPrimary : colors.onAccent} />
      </View>
      <View style={styles.fill}>
        <Label style={styles.bold}>{title}</Label>
        <Label variant="small">{body}</Label>
      </View>
    </View>
  );
}

function SheetOption({
  icon,
  title,
  body,
  selected,
  danger = false,
  onPress,
}: {
  icon: IconName;
  title: string;
  body: string;
  selected: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.option, selected && (danger ? styles.optionDanger : styles.optionSelected)]}>
      <View style={[styles.optionIcon, { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft }]}>
        <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.primary} />
      </View>
      <View style={styles.fill}>
        <Label style={[styles.optionTitle, danger && styles.dangerText]}>{title}</Label>
        <Label variant="small">{body}</Label>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  card: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: Spacing.md,
    gap: Spacing.sm + 2,
  },
  codeCard: { backgroundColor: c.brand, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.md, alignItems: 'center' },
  codeTitle: { color: c.accent, fontSize: 13, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', textAlign: 'center' },
  codeDigits: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'center', alignSelf: 'stretch' },
  codeDigit: {
    flex: 1,
    maxWidth: 52,
    minHeight: 60,
    borderRadius: Radius.md,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeDigitText: { color: c.onPrimary, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  codeHint: { color: c.onPrimary, opacity: 0.85, fontSize: 14, textAlign: 'center' },
  codeRule: { color: c.onPrimary, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  qrBox: { backgroundColor: c.qrLight, borderRadius: Radius.lg, padding: Spacing.md },
  row: { flexDirection: 'row', gap: Spacing.sm },
  receive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: c.successSoft,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  receiveAmount: { fontSize: 22, fontWeight: '800' },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  placeIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventTitle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  step: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  stepDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  stepDone: { backgroundColor: c.primary },
  stepPending: { backgroundColor: c.accent },
  locked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: c.warningSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  lockedText: { flex: 1, color: c.warning, fontWeight: '700' },
  bold: { fontWeight: '700' },
  fill: { flex: 1 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  photo: { width: 56, height: 56, borderRadius: Radius.md, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginVertical: Spacing.xs },
  timelineRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary, marginTop: 6 },
  dotDanger: { backgroundColor: c.danger },
  footer: {
    padding: Spacing.md,
    gap: Spacing.sm,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  backdrop: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.sm + 4,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.border },
  sheetTitle: { fontSize: 22, fontWeight: '800' },
  option: {
    flexDirection: 'row',
    gap: Spacing.md,
    alignItems: 'flex-start',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  optionSelected: { borderColor: c.primary },
  optionDanger: { borderColor: c.danger },
  optionIcon: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { fontSize: 17, fontWeight: '700' },
  dangerText: { color: c.danger },
  reason: { minHeight: 80, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
