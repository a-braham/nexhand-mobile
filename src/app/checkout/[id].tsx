import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { ErrorView, LoadingView, Notice } from '@/components/common';
import { Countdown, OrderStatusBadge } from '@/components/order-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { ordersApi, recalledCheckout } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { CheckoutFailure, Order } from '@/lib/types';
import { makeStyles } from '@/lib/theme';

/**
 * After checkout: one order per seller, each paid on its own (existing payment screen)
 * before its stock hold ends; lines that failed stay in the cart.
 */
export default function CheckoutScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const [orders, setOrders] = useState<Order[] | null>(() => recalledCheckout(id)?.orders ?? null);
  const [failed] = useState<CheckoutFailure[]>(() => recalledCheckout(id)?.failed ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const known = recalledCheckout(id)?.orders;
      if (known) {
        setOrders(await Promise.all(known.map((o) => ordersApi.get(o.id))));
      } else {
        // Opened later (e.g. after a restart): find this checkout's orders.
        const page = await ordersApi.list({ role: 'buyer', limit: 50 });
        setOrders(page.data.filter((o) => o.checkout_id === id));
      }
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
    if (event.type === 'resync') load();
    else if (event.type === 'order.updated' && orders?.some((o) => o.id === event.order_id)) load();
  });

  if (!orders) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const pay = async (order: Order) => {
    setBusy(order.id);
    setPayError(null);
    try {
      const open = order.payment?.status === 'pending' ? order.payment : await ordersApi.pay(order.id);
      router.push({ pathname: '/payment/[id]', params: { id: open.id } });
    } catch (e) {
      setPayError(errorMessage(t, e));
      load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Label variant="subtitle">
        {orders.length === 1 ? t('checkout.oneOrder') : t('checkout.manyOrders', { count: orders.length })}
      </Label>
      {orders.length > 0 ? <Label variant="muted">{t('checkout.payEach')}</Label> : null}

      {failed.length > 0 ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('checkout.failedTitle')}</Label>
          {failed.map((f) => (
            <Label key={f.item_id}>
              {t(f.reason === 'just_sold' ? 'checkout.justSold' : 'checkout.unavailable', { title: f.title })}
            </Label>
          ))}
          <Label variant="muted">{t('checkout.failedHint')}</Label>
        </Notice>
      ) : null}

      {payError ? <Label variant="error">{payError}</Label> : null}

      {orders.map((order) => (
        <View key={order.id} style={styles.card}>
          <View style={styles.top}>
            <Label style={[styles.bold, styles.fill]} numberOfLines={1}>
              {t('cart.from', { name: order.seller.name || t('chat.someone') })}
            </Label>
            <OrderStatusBadge status={order.status} />
          </View>
          {order.items.map((item) => (
            <Label key={item.item_id} numberOfLines={1}>
              {item.quantity > 1 ? `${item.quantity} × ` : ''}
              {item.title}
            </Label>
          ))}
          <Label variant="muted">
            {t(`fulfillment.${order.fulfillment}`)} · {t('checkout.totalWithFee', {
              total: formatRwf(order.total_rwf),
              fee: formatRwf(order.protection_fee_rwf),
            })}
          </Label>
          {order.status === 'pending_payment' && order.actions.pay ? (
            <>
              <Countdown until={order.expires_at} label={t('order.holdLeft')} expired={t('order.holdOver')} />
              <Button
                title={t('checkout.pay', { amount: formatRwf(order.total_rwf) })}
                onPress={() => pay(order)}
                loading={busy === order.id}
              />
            </>
          ) : null}
          <Button
            variant="secondary"
            title={t('orders.view')}
            onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
          />
        </View>
      ))}

      <Button variant="link" title={t('orders.title')} onPress={() => router.push('/orders')} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
}));
