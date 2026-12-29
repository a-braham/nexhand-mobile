import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';

import { AreaMap } from '@/components/area-map';
import { Badge, EmptyView, ErrorView, IconButton, LoadingView } from '@/components/common';
import { YardSaleBadge } from '@/components/event-bits';
import { CartButton } from '@/components/order-bits';
import { PhotoCarousel } from '@/components/photo-carousel';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { categoryName, useCategories, usePricing } from '@/lib/catalog';
import { conversations } from '@/lib/chat';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useFavorites } from '@/lib/favorites';
import { formatDate, formatRwf } from '@/lib/format';
import { eventPath } from '@/lib/bookings';
import { useI18n } from '@/lib/i18n';
import { cartApi, protectionFee } from '@/lib/orders';
import { useRequireLogin } from '@/lib/require-login';
import { getItemDocument, type ItemDocument } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

/** Public item page, read from Meilisearch (`filter: id = "…"`), API-M1.md "Browsing". */
export default function ItemScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const favorites = useFavorites();
  const categories = useCategories();
  const pricing = usePricing();
  const cart = useCart();
  const [adding, setAdding] = useState(false);
  const [item, setItem] = useState<ItemDocument | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    try {
      setItem(await getItemDocument(id));
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  useEffect(() => {
    let cancelled = false;
    getItemDocument(id).then(
      (next) => {
        if (!cancelled) setItem(next);
      },
      (e: unknown) => {
        if (!cancelled) setError(errorMessage(t, e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  if (error && item === undefined) return <ErrorView message={error} onRetry={load} />;
  if (item === undefined) return <LoadingView />;
  if (item === null) {
    return (
      <EmptyView
        icon="eye-off-outline"
        title={t('item.unavailable')}
        body={t('item.unavailableHint')}
        action={<Button variant="link" title={t('common.back')} onPress={() => router.back()} />}
      />
    );
  }

  const mine = !!user && item.seller.id === user.id;
  const saved = favorites.isSaved(item.id);
  const leaf = item.category[item.category.length - 1];
  const category = categories.data?.find((c) => c.slug === leaf);

  const toggleSave = async () => {
    setSaving(true);
    try {
      await favorites.toggle(item.id);
    } catch (e) {
      notify(t('common.error'), errorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    const url = Linking.createURL(`/item/${item.id}`);
    const message = `${item.title} — ${formatRwf(item.price_rwf)}\n${url}`;
    if (Platform.OS === 'web' && !(globalThis.navigator && 'share' in globalThis.navigator)) {
      await Clipboard.setStringAsync(url);
      notify(t('item.linkCopied'));
      return;
    }
    try {
      await Share.share({ message, url, title: item.title });
    } catch {
      // user cancelled
    }
  };

  const report = () =>
    requireLogin(() =>
      router.push({ pathname: '/report', params: { targetType: 'item', targetId: item.id } })
    );

  const messageSeller = () =>
    requireLogin(async () => {
      setOpening(true);
      try {
        const conversation = await conversations.start(item.id);
        router.push({ pathname: '/chat/[id]', params: { id: conversation.id } });
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setOpening(false);
      }
    });

  const makeOffer = () =>
    requireLogin(() =>
      router.push({
        pathname: '/offer',
        params: { itemId: item.id, price: String(item.price_rwf), title: item.title },
      })
    );

  // Buyer Protection (API-M2.md): only for someone else's item with stock left.
  const canBuy = !mine && item.quantity_available > 0;
  const fee = protectionFee(pricing.data, item.price_rwf);
  const recommended =
    !item.seller.verified || (pricing.data ? item.price_rwf > pricing.data.protection.recommend_over_rwf : false);

  const buy = () =>
    requireLogin(async () => {
      setAdding(true);
      try {
        cart.set(await cartApi.add(item.id));
        router.push('/cart');
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setAdding(false);
      }
    });

  const buyButton = canBuy ? (
    <Button
      key="buy"
      variant={recommended ? 'primary' : 'secondary'}
      title={t('item.buyProtected')}
      onPress={buy}
      loading={adding}
    />
  ) : null;

  return (
    <View style={styles.fill}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={styles.headerActions}>
              <CartButton />
              <IconButton icon="share-outline" label={t('item.share')} onPress={share} />
              {!mine ? (
                <IconButton
                  icon={saved ? 'heart' : 'heart-outline'}
                  color={saved ? colors.danger : colors.ink}
                  label={saved ? t('item.unsave') : t('item.save')}
                  onPress={() => requireLogin(toggleSave)}
                  disabled={saving}
                />
              ) : null}
            </View>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <PhotoCarousel photos={item.photos} />
        <View style={styles.body}>
          <View style={styles.badges}>
            {item.boost_score > 0 ? <Badge label={t('item.boosted')} tone="warning" /> : null}
            <Badge label={t(`condition.${item.condition}`)} />
            {item.negotiable ? <Badge label={t('item.negotiable')} tone="brand" /> : null}
          </View>
          <Label variant="title">{item.title}</Label>
          {item.event ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: eventPath(item.event!.type), params: { id: item.event!.id } })}
              style={({ pressed }) => [styles.event, pressed && styles.pressed]}>
              <YardSaleBadge event={item.event} />
              <Label style={styles.eventTitle} numberOfLines={1}>
                {item.event.title}
              </Label>
              <Ionicons name="chevron-forward" size={16} color={colors.inkMuted} />
            </Pressable>
          ) : null}
          <View style={styles.priceRow}>
            <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
            {item.original_price_rwf ? (
              <Label variant="muted" style={styles.original}>
                {formatRwf(item.original_price_rwf)}
              </Label>
            ) : null}
          </View>
          <Label variant="muted">
            {[
              category ? categoryName(category, locale) : null,
              `${item.sector}, ${item.district}`,
              formatDate(new Date(item.created_at * 1000).toISOString(), locale),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Label>
          {item.quantity_available > 1 ? (
            <Label variant="muted">{t('item.available', { count: item.quantity_available })}</Label>
          ) : null}

          {item.description ? <Label style={styles.description}>{item.description}</Label> : null}

          <Label variant="label">{t('item.seller')}</Label>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/seller/[id]',
                params: { id: item.seller.id, name: item.seller.name },
              })
            }
            style={({ pressed }) => [styles.seller, pressed && styles.pressed]}>
            {item.seller.avatar_url ? (
              <Image source={{ uri: item.seller.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty]}>
                <Ionicons name="person" size={22} color={colors.inkMuted} />
              </View>
            )}
            <View style={styles.sellerText}>
              <View style={styles.sellerName}>
                <Label style={styles.bold}>{item.seller.name}</Label>
                {item.seller.verified ? (
                  <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                ) : null}
              </View>
              <Label variant="muted">
                {item.seller.rating != null
                  ? t('seller.ratingSales', {
                      rating: item.seller.rating.toFixed(1),
                      count: item.seller.completed_sales,
                    })
                  : t('seller.sales', { count: item.seller.completed_sales })}
              </Label>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
          </Pressable>
          {item.seller.storefront_slug ? (
            <Button
              variant="link"
              title={t('storefront.visit')}
              onPress={() => router.push({ pathname: '/s/[slug]', params: { slug: item.seller.storefront_slug! } })}
            />
          ) : null}

          <Label variant="label">{t('item.area')}</Label>
          <AreaMap lat={item._geo.lat} lng={item._geo.lng} />
          <Label variant="muted">{t('item.areaHint', { sector: item.sector })}</Label>

          {!mine ? (
            <Button variant="link" title={t('item.report')} onPress={report} />
          ) : null}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {mine ? (
          <Button title={t('item.manage')} onPress={() => router.push('/listings')} />
        ) : (
          <>
            {recommended ? buyButton : null}
            <Button
              variant={recommended && canBuy ? 'secondary' : 'primary'}
              title={t('item.messageSeller')}
              onPress={messageSeller}
              loading={opening}
            />
            {!recommended ? buyButton : null}
            {item.negotiable ? (
              <Button variant="secondary" title={t('item.makeOffer')} onPress={makeOffer} />
            ) : null}
            {canBuy ? (
              <Pressable accessibilityRole="link" onPress={() => router.push('/protection')} hitSlop={4}>
                <Label variant="muted" style={styles.protection}>
                  <Ionicons name="shield-checkmark" size={13} color={colors.primary} />{' '}
                  {fee != null ? t('item.protectionHint', { fee: formatRwf(fee) }) : t('protection.line1')}
                </Label>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  scroll: { paddingBottom: Spacing.xl },
  body: { padding: Spacing.md, gap: Spacing.sm },
  headerActions: { flexDirection: 'row', gap: Spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  price: { fontSize: 22, fontWeight: '700', color: c.primaryStrong },
  original: { textDecorationLine: 'line-through' },
  description: { marginVertical: Spacing.sm, lineHeight: 22 },
  seller: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
  },
  sellerText: { flex: 1 },
  sellerName: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  bold: { fontWeight: '600' },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarEmpty: { backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: c.warningSoft,
  },
  eventTitle: { flex: 1, fontWeight: '600' },
  protection: { fontSize: 13, textAlign: 'center' },
  footer: {
    padding: Spacing.md,
    gap: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
}));
