import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Badge, ErrorView, LoadingView, Notice } from '@/components/common';
import { CompactSeller, HeaderTitle, HeldPill, MoneyRow, OrderStatusBadge } from '@/components/order-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { ordersApi, recalledCheckout } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { CheckoutFailure, Order } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * After checkout: one order per seller, each paid on its own (existing payment screen)
 * before its stock hold ends; lines that failed stay in the cart.
 */
export default function CheckoutScreen() {
  const styles = useStyles();
  const colors = useColors();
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

  const payable = orders.filter((o) => o.status === 'pending_payment');
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <HeaderTitle
              title={t('checkout.title')}
              subtitle={orders.length > 1 ? t('checkout.manyOrders', { count: orders.length }) : undefined}
            />
          ),
        }}
      />
      {orders.length === 1 && payable.length === 1 ? <Label variant="subtitle">{t('checkout.oneOrder')}</Label> : null}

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

      {payError ? (
        <Notice tone="danger">
          <Label variant="error">{payError}</Label>
        </Notice>
      ) : null}

      {orders.map((order, index) => {
        const first = order.items[0];
        const more = order.items.length - 1;
        const name = order.seller.name || t('chat.someone');
        return (
          <View key={order.id} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
              style={styles.top}>
              {first?.photo_url ? (
                <Image source={{ uri: first.photo_url }} style={styles.photo} contentFit="cover" />
              ) : (
                <View style={[styles.photo, styles.photoEmpty]}>
                  <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
                </View>
              )}
              <View style={styles.fill}>
                <Label variant="small" numberOfLines={2}>
                  {orders.length > 1 ? t('cart.orderOf', { n: index + 1, total: orders.length, name }) : t('cart.from', { name })}
                </Label>
                <Label style={styles.title} numberOfLines={2}>
                  {first?.title ?? ''}
                  {more > 0 ? ` ${t('orders.more', { count: more })}` : ''}
                </Label>
              </View>
            </Pressable>
            <CompactSeller
              seller={order.seller}
              onPress={() =>
                router.push({ pathname: '/seller/[id]', params: { id: order.seller.id, name: order.seller.name ?? '' } })
              }
            />
            <View style={styles.pills}>
              {order.status === 'pending_payment' ? (
                <HeldPill until={order.expires_at} label={t('checkout.held')} expired={t('order.holdOver')} />
              ) : (
                <OrderStatusBadge status={order.status} />
              )}
              <Badge
                label={t(`fulfillment.${order.fulfillment}`)}
                tone="neutral"
              />
            </View>
            <View style={styles.sums}>
              <MoneyRow label={t('cart.price')} value={order.total_rwf - order.protection_fee_rwf} plain />
              <MoneyRow label={t('cart.protectionFee')} value={order.protection_fee_rwf} prefix="+" plain />
            </View>
            {order.status === 'pending_payment' && order.actions.pay ? (
              <Button
                title={t('checkout.pay', { amount: formatRwf(order.total_rwf) })}
                onPress={() => pay(order)}
                loading={busy === order.id}
              />
            ) : (
              <Button
                variant="outline"
                title={t('orders.view')}
                onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
              />
            )}
          </View>
        );
      })}

      {payable.length > 0 ? (
        <Label variant="small" style={styles.center}>
          {payable.length > 1 ? t('checkout.onePromptEach') : t('checkout.payEach')}
        </Label>
      ) : null}
      <Button variant="link" title={t('orders.title')} onPress={() => router.push('/orders')} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  card: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm + 4,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  photo: { width: 56, height: 56, borderRadius: Radius.md, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center' },
  sums: { gap: 4 },
  bold: { fontWeight: '600' },
  center: { textAlign: 'center' },
}));
