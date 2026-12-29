import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, EmptyView, ErrorView, LoadingView, Notice, Segmented } from '@/components/common';
import { CompactSeller, HeaderTitle, MoneyRow, ProtectionNote } from '@/components/order-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { errorMessage } from '@/lib/errors';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { cartApi, checkout, newIdempotencyKey, rememberCheckout } from '@/lib/orders';
import type { Cart, CartGroup, CartLine, Fulfillment } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * Cart (API-M2.md): one group per seller = one future order, each with its protection fee.
 * Checkout sends one `Idempotency-Key` per attempt; a retry after a network error reuses it.
 */
export default function CartScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const { cart, refresh, set } = useCart();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const [lineError, setLineError] = useState<string | null>(null);
  const [fulfillment, setFulfillment] = useState<Record<string, Fulfillment>>({});
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** Key of the attempt in progress / to retry; cleared once the API has answered. */
  const attemptKey = useRef<string | null>(null);
  /** The last attempt hit a network error and will be retried with the same key. */
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    const next = await refresh();
    setLoaded(true);
    setError(next ? null : t('common.error'));
  }, [refresh, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  /** The cart changed: a pending retry would no longer match it. */
  const changed = (next: Cart) => {
    attemptKey.current = null;
    setRetrying(false);
    set(next);
  };

  const updateLine = async (line: CartLine, task: () => Promise<Cart>) => {
    setBusyLine(line.id);
    setLineError(null);
    try {
      changed(await task());
    } catch (e) {
      setLineError(errorMessage(t, e));
      load();
    } finally {
      setBusyLine(null);
    }
  };

  const choose = (sellerId: string, value: Fulfillment) => {
    attemptKey.current = null;
    setRetrying(false);
    setFulfillment((f) => ({ ...f, [sellerId]: value }));
  };

  if (!cart) {
    if (!loaded) return <LoadingView />;
    return <ErrorView message={error ?? t('common.error')} onRetry={load} />;
  }

  const available = cart.groups.flatMap((g) => g.lines.filter((l) => l.available));

  const doCheckout = async () => {
    if (checkingOut || available.length === 0) return;
    setCheckingOut(true);
    setCheckoutError(null);
    const key = attemptKey.current ?? newIdempotencyKey();
    attemptKey.current = key;
    const sellers = cart.groups.filter((g) => g.lines.some((l) => l.available)).map((g) => g.seller.id);
    try {
      const result = await checkout(key, {
        line_ids: available.map((l) => l.id),
        fulfillment: Object.fromEntries(sellers.map((id) => [id, fulfillment[id] ?? 'pickup'])),
      });
      attemptKey.current = null;
      setRetrying(false);
      rememberCheckout(result);
      refresh();
      router.push({ pathname: '/checkout/[id]', params: { id: result.checkout_id } });
    } catch (e) {
      // Network error: keep the key so "Try again" can't buy twice. Any API answer: next tap is a new attempt.
      const network = isApiError(e, 'network_error');
      if (!network) attemptKey.current = null;
      setRetrying(network);
      setCheckoutError(
        network ? `${errorMessage(t, e)} ${t('cart.retrySafe')}` : errorMessage(t, e)
      );
      if (isApiError(e, 'cart_empty') || isApiError(e, 'nothing_available')) refresh();
    } finally {
      setCheckingOut(false);
    }
  };

  const itemCount = cart.groups.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.quantity, 0), 0);
  const header = (
    <Stack.Screen
      options={{
        headerTitle: () => (
          <HeaderTitle
            title={t('cart.title')}
            subtitle={
              cart.groups.length > 0
                ? `${t('cart.itemsCount', { count: itemCount })} · ${t('cart.sellersCount', { count: cart.groups.length })}`
                : undefined
            }
          />
        ),
      }}
    />
  );

  if (cart.groups.length === 0) {
    return (
      <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
        {header}
        <EmptyView
          icon="bag-handle-outline"
          title={t('cart.empty')}
          body={t('cart.emptyHint')}
          action={<Button variant="soft" title={t('cart.browse')} onPress={() => router.navigate('/')} />}
        />
        <ProtectionNote />
      </ScrollView>
    );
  }

  const orderGroups = cart.groups.filter((g) => g.lines.some((l) => l.available));

  return (
    <View style={styles.fill}>
      {header}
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
        {lineError ? (
          <Notice tone="danger">
            <Label variant="error">{lineError}</Label>
          </Notice>
        ) : null}
        {cart.groups.map((group) => {
          const n = orderGroups.indexOf(group);
          return (
            <SellerGroup
              key={group.seller.id}
              group={group}
              position={n >= 0 ? { n: n + 1, total: orderGroups.length } : null}
              fulfillment={fulfillment[group.seller.id] ?? 'pickup'}
              onFulfillment={(value) => choose(group.seller.id, value)}
              busyLine={busyLine}
              onQuantity={(line, quantity) => updateLine(line, () => cartApi.setQuantity(line.id, quantity))}
              onRemove={(line) => updateLine(line, () => cartApi.remove(line.id))}
            />
          );
        })}
        <ProtectionNote />
      </ScrollView>
      <View style={styles.footer}>
        {checkoutError ? <Label variant="error">{checkoutError}</Label> : null}
        <View style={styles.totalRow}>
          <Label variant="muted" style={styles.totalLabel}>
            {t('cart.total')}
          </Label>
          <Label style={styles.total}>{formatRwf(cart.total_rwf)}</Label>
        </View>
        <Button
          title={retrying ? t('common.retry') : t('cart.checkout')}
          onPress={doCheckout}
          loading={checkingOut}
          disabled={available.length === 0}
        />
        {available.length === 0 ? (
          <Label variant="muted" style={styles.center}>
            {t('cart.nothingAvailable')}
          </Label>
        ) : null}
      </View>
    </View>
  );
}

function SellerGroup({
  group,
  position,
  fulfillment,
  onFulfillment,
  busyLine,
  onQuantity,
  onRemove,
}: {
  group: CartGroup;
  /** "Order 1 of 2"; null when nothing in the group can be bought. */
  position: { n: number; total: number } | null;
  fulfillment: Fulfillment;
  onFulfillment: (value: Fulfillment) => void;
  busyLine: string | null;
  onQuantity: (line: CartLine, quantity: number) => void;
  onRemove: (line: CartLine) => void;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  const name = group.seller.name || t('chat.someone');
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Label style={styles.groupTitle}>
          {position ? t('cart.orderOf', { n: position.n, total: position.total, name }) : name}
        </Label>
        <CompactSeller
          seller={group.seller}
          onPress={() =>
            router.push({ pathname: '/seller/[id]', params: { id: group.seller.id, name: group.seller.name ?? '' } })
          }
        />
      </View>

      {group.lines.map((line) => (
        <LineRow
          key={line.id}
          line={line}
          busy={busyLine === line.id}
          onQuantity={(q) => onQuantity(line, q)}
          onRemove={() => onRemove(line)}
        />
      ))}

      {position ? (
        <View style={styles.groupFoot}>
          <Label variant="label">{t('cart.fulfillment')}</Label>
          <Segmented
            value={fulfillment}
            onChange={onFulfillment}
            options={[
              { value: 'pickup', label: t('fulfillment.pickup') },
              { value: 'delivery', label: t('fulfillment.delivery') },
            ]}
          />
          <Label variant="small">{t(fulfillment === 'pickup' ? 'cart.pickupHint' : 'cart.deliveryHint')}</Label>
          <View style={styles.sums}>
            <MoneyRow label={t('cart.price')} value={group.price_rwf} plain />
            <MoneyRow label={t('cart.protectionFee')} value={group.protection_fee_rwf} prefix="+" plain />
            <MoneyRow label={t('cart.orderTotal')} value={group.total_rwf} strong />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function LineRow({
  line,
  busy,
  onQuantity,
  onRemove,
}: {
  line: CartLine;
  busy: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const agreed = line.offer_id != null && line.unit_price_rwf !== line.listing_price_rwf;
  // Offer prices are for one unit.
  const canMore = line.available && !line.offer_id && line.quantity < line.quantity_available;
  const gone = !line.available && !(line.quantity_available > 0 && line.item_status === 'active');
  return (
    <View style={[styles.line, !line.available && styles.lineOff]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={line.title}
        onPress={() => router.push({ pathname: '/item/[id]', params: { id: line.item_id } })}>
        {line.photo_url ? (
          <Image
            source={{ uri: line.photo_url }}
            style={[styles.photo, !line.available && styles.photoOff]}
            contentFit="cover"
          />
        ) : (
          <View style={[styles.photo, styles.photoEmpty]}>
            <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
          </View>
        )}
      </Pressable>
      <View style={styles.lineText}>
        <View style={styles.lineTop}>
          <Label numberOfLines={2} style={[styles.lineTitle, !line.available && styles.lineTitleOff]}>
            {line.title}
          </Label>
          <View style={styles.linePrice}>
            <Label style={[styles.price, !line.available && styles.lineTitleOff]}>
              {formatRwf(line.unit_price_rwf * line.quantity).replace(/ RWF$/, '')}
            </Label>
            {agreed ? (
              <Label variant="small" style={styles.strike}>
                {formatRwf(line.listing_price_rwf * line.quantity).replace(/ RWF$/, '')}
              </Label>
            ) : null}
          </View>
        </View>
        {agreed ? <Badge label={t('cart.agreedPrice')} tone="brand" /> : null}
        {gone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('cart.unavailable', { status: t(`cart.itemStatus.${statusKey(line.item_status)}`) })}. ${t('cart.remove')}`}
            onPress={onRemove}
            disabled={busy}
            style={styles.gonePill}>
            <Ionicons name="ban-outline" size={14} color={colors.onPrimary} />
            <Label style={styles.gonePillText}>
              {t(line.item_status === 'sold' || line.item_status === 'reserved' ? 'cart.justSoldRemove' : 'cart.goneRemove')}
            </Label>
          </Pressable>
        ) : null}
        {!line.available && !gone ? (
          <Label variant="error" style={styles.small}>
            {t('cart.onlyLeft', { count: line.quantity_available })}
          </Label>
        ) : null}
        {!gone ? (
          <View style={styles.qtyRow}>
            <View style={styles.stepper}>
              <QtyButton
                icon="remove"
                label={t('cart.less')}
                disabled={busy || line.quantity <= 1}
                onPress={() => onQuantity(line.quantity - 1)}
              />
              <Label style={styles.qty} accessibilityLabel={t('cart.quantity', { count: line.quantity })}>
                {t('cart.qty', { count: line.quantity })}
              </Label>
              <QtyButton icon="add" label={t('cart.more')} disabled={busy || !canMore} onPress={() => onQuantity(line.quantity + 1)} />
            </View>
            <Pressable accessibilityRole="button" onPress={onRemove} disabled={busy} hitSlop={8} style={styles.removeLink}>
              <Label style={styles.removeText}>{t('cart.remove')}</Label>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const KNOWN_ITEM_STATUSES = ['reserved', 'sold', 'archived', 'removed', 'expired'] as const;
function statusKey(status: string): (typeof KNOWN_ITEM_STATUSES)[number] | 'other' {
  return (KNOWN_ITEM_STATUSES as readonly string[]).includes(status)
    ? (status as (typeof KNOWN_ITEM_STATUSES)[number])
    : 'other';
}

function QtyButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: 'add' | 'remove';
  label: string;
  onPress: () => void;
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
      hitSlop={6}
      style={({ pressed }) => [styles.qtyButton, (pressed || disabled) && styles.dim]}>
      <Ionicons name={icon} size={18} color={colors.ink} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  group: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  groupHead: {
    padding: Spacing.md,
    gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  groupTitle: { fontSize: 16, fontWeight: '800' },
  groupFoot: { backgroundColor: c.canvas, padding: Spacing.md, gap: Spacing.sm },
  small: { fontSize: 13 },
  line: {
    flexDirection: 'row',
    gap: Spacing.md,
    padding: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  lineOff: { backgroundColor: c.dangerSoft },
  photo: { width: 64, height: 64, borderRadius: Radius.md, backgroundColor: c.muted },
  photoOff: { opacity: 0.6 },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  lineText: { flex: 1, gap: 6 },
  lineTop: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  lineTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  lineTitleOff: { color: c.inkMuted },
  linePrice: { alignItems: 'flex-end' },
  price: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  strike: { textDecorationLine: 'line-through' },
  gonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: c.danger,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    minHeight: 28,
  },
  gonePillText: { color: c.onPrimary, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  qtyButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.4 },
  qty: { minWidth: 44, textAlign: 'center', fontSize: 14, color: c.inkMuted },
  removeLink: { minHeight: 36, justifyContent: 'center' },
  removeText: { color: c.danger, fontWeight: '600', fontSize: 14 },
  sums: { gap: 4, marginTop: Spacing.xs },
  footer: {
    padding: Spacing.md,
    gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: Spacing.sm },
  totalLabel: { flexShrink: 1 },
  total: { fontSize: 24, fontWeight: '800', color: c.primary, fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
}));
