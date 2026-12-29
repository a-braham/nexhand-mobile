import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Chip, ChipRow, EmptyView, ErrorView, LoadingView, Notice } from '@/components/common';
import { ProtectionNote } from '@/components/order-bits';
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

  if (cart.groups.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <EmptyView
          icon="bag-handle-outline"
          title={t('cart.empty')}
          body={t('cart.emptyHint')}
          action={<Button variant="link" title={t('cart.browse')} onPress={() => router.navigate('/')} />}
        />
        <ProtectionNote />
      </ScrollView>
    );
  }

  return (
    <View style={styles.fill}>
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
        <ProtectionNote />
        {lineError ? <Label variant="error">{lineError}</Label> : null}
        {cart.groups.map((group) => (
          <SellerGroup
            key={group.seller.id}
            group={group}
            fulfillment={fulfillment[group.seller.id] ?? 'pickup'}
            onFulfillment={(value) => choose(group.seller.id, value)}
            busyLine={busyLine}
            onQuantity={(line, quantity) => updateLine(line, () => cartApi.setQuantity(line.id, quantity))}
            onRemove={(line) => updateLine(line, () => cartApi.remove(line.id))}
          />
        ))}
      </ScrollView>
      <View style={styles.footer}>
        {checkoutError ? <Label variant="error">{checkoutError}</Label> : null}
        <View style={styles.totalRow}>
          <Label variant="muted">{t('cart.total')}</Label>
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
  fulfillment,
  onFulfillment,
  busyLine,
  onQuantity,
  onRemove,
}: {
  group: CartGroup;
  fulfillment: Fulfillment;
  onFulfillment: (value: Fulfillment) => void;
  busyLine: string | null;
  onQuantity: (line: CartLine, quantity: number) => void;
  onRemove: (line: CartLine) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const anyAvailable = group.lines.some((l) => l.available);
  return (
    <View style={styles.group}>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({ pathname: '/seller/[id]', params: { id: group.seller.id, name: group.seller.name ?? '' } })
        }
        style={styles.sellerRow}>
        {group.seller.avatar_url ? (
          <Image source={{ uri: group.seller.avatar_url }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarEmpty]}>
            <Ionicons name="person" size={14} color={colors.inkMuted} />
          </View>
        )}
        <Label style={styles.bold}>{t('cart.from', { name: group.seller.name || t('chat.someone') })}</Label>
      </Pressable>

      {group.lines.map((line) => (
        <LineRow
          key={line.id}
          line={line}
          busy={busyLine === line.id}
          onQuantity={(q) => onQuantity(line, q)}
          onRemove={() => onRemove(line)}
        />
      ))}

      {anyAvailable ? (
        <>
          <Label variant="label">{t('cart.fulfillment')}</Label>
          <ChipRow>
            <Chip
              label={t('fulfillment.pickup')}
              icon="walk-outline"
              selected={fulfillment === 'pickup'}
              onPress={() => onFulfillment('pickup')}
            />
            <Chip
              label={t('fulfillment.delivery')}
              icon="bicycle-outline"
              selected={fulfillment === 'delivery'}
              onPress={() => onFulfillment('delivery')}
            />
          </ChipRow>
          <Label variant="muted" style={styles.small}>
            {t(fulfillment === 'pickup' ? 'cart.pickupHint' : 'cart.deliveryHint')}
          </Label>
          <View style={styles.sums}>
            <Sum label={t('cart.price')} value={group.price_rwf} />
            <Sum label={t('cart.protectionFee')} value={group.protection_fee_rwf} />
            <Sum label={t('cart.orderTotal')} value={group.total_rwf} strong />
          </View>
        </>
      ) : null}
    </View>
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
  return (
    <View style={[styles.line, !line.available && styles.lineOff]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={line.title}
        onPress={() => router.push({ pathname: '/item/[id]', params: { id: line.item_id } })}>
        {line.photo_url ? (
          <Image source={{ uri: line.photo_url }} style={styles.photo} contentFit="cover" />
        ) : (
          <View style={[styles.photo, styles.avatarEmpty]}>
            <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
          </View>
        )}
      </Pressable>
      <View style={styles.lineText}>
        <Label numberOfLines={2} style={styles.bold}>
          {line.title}
        </Label>
        <View style={styles.priceRow}>
          <Label>{formatRwf(line.unit_price_rwf)}</Label>
          {agreed ? (
            <Label variant="muted" style={styles.strike}>
              {formatRwf(line.listing_price_rwf)}
            </Label>
          ) : null}
        </View>
        {agreed ? <Badge label={t('cart.agreedPrice')} tone="brand" /> : null}
        {!line.available ? (
          <Notice tone="danger">
            <Label style={styles.small}>
              {line.quantity_available > 0 && line.item_status === 'active'
                ? t('cart.onlyLeft', { count: line.quantity_available })
                : t('cart.unavailable', { status: t(`cart.itemStatus.${statusKey(line.item_status)}`) })}
            </Label>
          </Notice>
        ) : null}
        <View style={styles.qtyRow}>
          {line.available || line.quantity_available > 0 ? (
            <View style={styles.stepper}>
              <QtyButton
                icon="remove"
                label={t('cart.less')}
                disabled={busy || line.quantity <= 1}
                onPress={() => onQuantity(line.quantity - 1)}
              />
              <Label style={styles.qty} accessibilityLabel={t('cart.quantity', { count: line.quantity })}>
                {line.quantity}
              </Label>
              <QtyButton icon="add" label={t('cart.more')} disabled={busy || !canMore} onPress={() => onQuantity(line.quantity + 1)} />
            </View>
          ) : (
            <View />
          )}
          <Button variant="link" title={t('cart.remove')} onPress={onRemove} disabled={busy} />
        </View>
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
  fill: { flex: 1, backgroundColor: c.surface },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  group: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  avatarEmpty: { backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  line: { flexDirection: 'row', gap: Spacing.md, paddingVertical: Spacing.sm },
  lineOff: { opacity: 0.85 },
  photo: { width: 64, height: 64, borderRadius: Radius.sm, backgroundColor: c.muted },
  lineText: { flex: 1, gap: Spacing.xs },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  strike: { textDecorationLine: 'line-through', fontSize: 13 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  qtyButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.4 },
  qty: { minWidth: 24, textAlign: 'center', fontWeight: '600' },
  sums: { gap: 2, marginTop: Spacing.xs },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  footer: {
    padding: Spacing.md,
    gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  total: { fontSize: 20, fontWeight: '700' },
  center: { textAlign: 'center' },
}));
