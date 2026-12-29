import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AreaMap } from '@/components/area-map';
import { Badge, EmptyView, ErrorView, RoundButton, Skeleton } from '@/components/common';
import { YardSaleBadge } from '@/components/event-bits';
import { useGuestGate } from '@/components/guest-sheet';
import { PhotoCarousel } from '@/components/photo-carousel';
import { SellerRow } from '@/components/reputation';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { categoryName, useCategories, usePricing } from '@/lib/catalog';
import { conversations, users } from '@/lib/chat';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useFavorites } from '@/lib/favorites';
import { formatDate, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { storefrontsApi } from '@/lib/markets';
import { cartApi, protectionFee } from '@/lib/orders';
import { getItemDocument, type ItemDocument } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';
import type { PublicUser } from '@/lib/types';

/** "68,250" (the amount on the Add to cart button, where "RWF" would crowd it). */
function digits(amount: number): string {
  return Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Public item page (`Mobile · Item · Default`), read from Meilisearch (`filter: id = "…"`), API-M1.md
 * "Browsing". Photo with floating buttons; badges, title, price; Buyer Protection; the seller row with
 * reputation (`GET /v1/users/{id}`); approximate area; sticky Chat · Offer · Add to cart. Guests get the
 * "Log in to continue" sheet for actions.
 */
export default function ItemScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const [item, setItem] = useState<ItemDocument | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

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

  const header = <Stack.Screen options={{ headerShown: false }} />;

  if (error && item === undefined) {
    return (
      <View style={styles.fill}>
        {header}
        <FloatingBar />
        <ErrorView message={error} onRetry={load} />
      </View>
    );
  }
  if (item === undefined) {
    return (
      <View style={styles.fill}>
        {header}
        <ItemSkeleton />
      </View>
    );
  }
  if (item === null) {
    return (
      <View style={styles.fill}>
        {header}
        <FloatingBar />
        <EmptyView
          icon="eye-off-outline"
          title={t('item.unavailable')}
          body={t('item.unavailableHint')}
          action={<Button variant="link" title={t('common.back')} onPress={() => router.back()} />}
        />
      </View>
    );
  }
  return (
    <>
      {header}
      <ItemBody item={item} />
    </>
  );
}

/** Back (and, with an item, cart · share · heart) floating over the photo. */
function FloatingBar({ children }: { children?: React.ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  return (
    <View style={[styles.floating, { top: insets.top + Spacing.sm }]} pointerEvents="box-none">
      <RoundButton
        icon="chevron-back"
        label={t('common.back')}
        tone="scrim"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <View style={styles.floatingRight}>{children}</View>
    </View>
  );
}

function ItemSkeleton() {
  const styles = useStyles();
  return (
    <View>
      <Skeleton style={styles.skeletonPhoto} />
      <View style={styles.body}>
        <Skeleton style={styles.skeletonBadge} />
        <Skeleton style={styles.skeletonTitle} />
        <Skeleton style={styles.skeletonPrice} />
        <Skeleton style={styles.skeletonText} />
        <Skeleton style={styles.skeletonText} />
      </View>
    </View>
  );
}

function ItemBody({ item }: { item: ItemDocument }) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [gate, guestSheet] = useGuestGate();
  const favorites = useFavorites();
  const categories = useCategories();
  const pricing = usePricing();
  const cart = useCart();
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [seller, setSeller] = useState<PublicUser | null>(null);
  const [following, setFollowing] = useState<boolean | null>(null);
  const [followBusy, setFollowBusy] = useState(false);

  const sellerId = item.seller.id;
  const slug = item.seller.storefront_slug;
  const userId = user?.id;
  useEffect(() => {
    let cancelled = false;
    users.get(sellerId).then(
      (next) => {
        if (!cancelled) setSeller(next);
      },
      () => undefined
    );
    // Follow is only for sellers with a public storefront (404 otherwise); signed in, it says if I follow.
    if (slug && userId) {
      storefrontsApi.get(slug).then(
        (store) => {
          if (!cancelled) setFollowing(!!store.following);
        },
        () => undefined
      );
    }
    return () => {
      cancelled = true;
    };
  }, [sellerId, slug, userId]);

  const mine = !!user && item.seller.id === user.id;
  const saved = favorites.isSaved(item.id);
  const leaf = item.category[item.category.length - 1];
  const category = categories.data?.find((c) => c.slug === leaf);
  const outOfStock = item.quantity_available <= 0;
  const canBuy = !mine && !outOfStock;
  const fee = protectionFee(pricing.data, item.price_rwf);

  const toggleSave = () =>
    gate(async () => {
      setSaving(true);
      try {
        await favorites.toggle(item.id);
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setSaving(false);
      }
    });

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
    gate(() => router.push({ pathname: '/report', params: { targetType: 'item', targetId: item.id } }));

  const messageSeller = () =>
    gate(async () => {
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
    gate(() =>
      router.push({ pathname: '/offer', params: { itemId: item.id, price: String(item.price_rwf), title: item.title } })
    );

  const buy = () =>
    gate(async () => {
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

  const toggleFollow = () =>
    gate(async () => {
      setFollowBusy(true);
      try {
        const state = following
          ? await storefrontsApi.unfollow(item.seller.id)
          : await storefrontsApi.follow(item.seller.id);
        setFollowing(state.following);
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setFollowBusy(false);
      }
    });

  const facts = [
    item.negotiable ? t('item.negotiable') : null,
    t(`condition.${item.condition}`),
  ].filter(Boolean);
  const meta = [
    category ? categoryName(category, locale) : null,
    formatDate(new Date(item.created_at * 1000).toISOString(), locale),
  ].filter(Boolean);
  const exactHint =
    item.event?.type === 'yard_sale' ? t('item.areaAfterRsvp', { sector: item.sector }) : t('item.areaAfterPay', { sector: item.sector });

  return (
    <View style={styles.fill}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View>
          <PhotoCarousel photos={item.photos} />
        </View>
        <View style={styles.body}>
          <View style={styles.badges}>
            {item.event ? (
              <YardSaleBadge event={item.event} withTime pressable />
            ) : null}
            {item.boost_score > 0 ? <Badge label={t('item.boosted')} tone="accent" /> : null}
            {outOfStock ? <Badge label={t('item.outOfStock')} tone="neutral" /> : null}
          </View>
          <Label variant="title" style={styles.title}>
            {item.title}
          </Label>
          <View style={styles.priceRow}>
            <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
            {item.original_price_rwf ? (
              <Label variant="muted" style={styles.original}>
                {formatRwf(item.original_price_rwf)}
              </Label>
            ) : null}
            <Label variant="muted" style={styles.facts}>
              {facts.join(' · ')}
            </Label>
          </View>
          {item.quantity_available > 1 ? (
            <Label variant="muted">{t('item.available', { count: item.quantity_available })}</Label>
          ) : null}
          {item.description ? <Label style={styles.description}>{item.description}</Label> : null}
          {meta.length ? <Label variant="small">{meta.join(' · ')}</Label> : null}

          {canBuy ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={t('item.protectionHow')}
              onPress={() => router.push('/protection')}
              style={({ pressed }) => [styles.protection, pressed && styles.pressed]}>
              <Ionicons name="shield-checkmark-outline" size={22} color={colors.primaryStrong} />
              <View style={styles.protectionText}>
                <Label style={styles.protectionTitle}>
                  {fee != null ? t('item.protectionBox', { fee: formatRwf(fee) }) : t('protection.line1')}
                </Label>
                <Label style={styles.protectionLink}>{t('item.protectionHow')}</Label>
              </View>
            </Pressable>
          ) : null}

          <SellerRow
            seller={{
              id: item.seller.id,
              name: seller?.name ?? item.seller.name,
              avatar_url: seller?.avatar_url ?? item.seller.avatar_url,
              verified: seller?.verified ?? item.seller.verified,
              member_since: seller?.member_since,
              reputation: seller?.reputation,
            }}
            showFollowers={false}
            onPress={() =>
              router.push({ pathname: '/seller/[id]', params: { id: item.seller.id, name: item.seller.name } })
            }
            right={
              slug && !mine ? (
                <Button
                  variant="soft"
                  title={following ? t('item.following') : t('item.follow')}
                  onPress={toggleFollow}
                  loading={followBusy}
                  style={styles.follow}
                />
              ) : null
            }
          />
          {slug ? (
            <Button
              variant="link"
              title={t('storefront.visit')}
              onPress={() => router.push({ pathname: '/s/[slug]', params: { slug } })}
              style={styles.linkLeft}
            />
          ) : null}

          <View style={styles.areaLine}>
            <Ionicons name="location-outline" size={18} color={colors.inkMuted} />
            <Label variant="muted" style={styles.flex}>
              {exactHint}
            </Label>
          </View>
          <AreaMap lat={item._geo.lat} lng={item._geo.lng} />

          {!mine ? (
            <Button variant="link" icon="flag-outline" title={t('item.report')} onPress={report} style={styles.linkLeft} />
          ) : null}
        </View>
      </ScrollView>

      <FloatingBar>
        {user ? (
          <RoundButton
            icon="bag-handle-outline"
            label={cart.count > 0 ? t('cart.iconCount', { count: cart.count }) : t('cart.title')}
            count={cart.count}
            tone="scrim"
            onPress={() => router.push('/cart')}
          />
        ) : null}
        <RoundButton icon="share-social-outline" label={t('item.share')} tone="scrim" onPress={share} />
        {!mine ? (
          <RoundButton
            icon={saved ? 'heart' : 'heart-outline'}
            label={saved ? t('item.unsave') : t('item.save')}
            tone="scrim"
            onPress={saving ? () => undefined : toggleSave}
          />
        ) : null}
      </FloatingBar>

      <View style={[styles.footer, { paddingBottom: Spacing.md + insets.bottom }]}>
        {mine ? (
          <Button title={t('item.manage')} onPress={() => router.push('/listings')} style={styles.flex} />
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('item.messageSeller')}
              accessibilityState={{ busy: opening }}
              onPress={messageSeller}
              disabled={opening}
              style={({ pressed }) => [styles.chat, pressed && styles.pressed]}>
              <Ionicons name="chatbubble-outline" size={22} color={colors.ink} />
            </Pressable>
            {item.negotiable && canBuy ? (
              <Button variant="outline" title={t('item.offer')} onPress={makeOffer} style={styles.offer} />
            ) : null}
            {canBuy ? (
              <Button
                title={t('item.addToCart', { amount: digits(item.price_rwf + (fee ?? 0)) })}
                accessibilityLabel={t('item.addToCartLabel', {
                  amount: formatRwf(item.price_rwf + (fee ?? 0)),
                })}
                onPress={buy}
                loading={adding}
                style={styles.buy}
              />
            ) : (
              <Button
                variant="secondary"
                title={t('item.messageSeller')}
                onPress={messageSeller}
                loading={opening}
                style={styles.buy}
              />
            )}
          </>
        )}
      </View>
      {guestSheet}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  flex: { flex: 1 },
  scroll: { paddingBottom: Spacing.xl },
  body: { padding: Spacing.md, gap: Spacing.sm + 4 },
  floating: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  floatingRight: { flexDirection: 'row', gap: Spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs },
  title: { fontSize: 26 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: Spacing.sm, rowGap: 2 },
  price: { fontSize: 28, fontWeight: '800', color: c.primary },
  original: { textDecorationLine: 'line-through' },
  facts: { flexShrink: 1 },
  description: { lineHeight: 23, color: c.inkMuted },
  protection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: c.primarySoft,
  },
  protectionText: { flex: 1, gap: 2 },
  protectionTitle: { color: c.primaryStrong, fontWeight: '700', fontSize: 15 },
  protectionLink: { color: c.primaryStrong, fontSize: 13, textDecorationLine: 'underline' },
  follow: { minHeight: 44, paddingHorizontal: Spacing.lg },
  linkLeft: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  areaLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  pressed: { opacity: 0.7 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  chat: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offer: { minHeight: 52, paddingHorizontal: Spacing.lg },
  buy: { flexGrow: 1, flexBasis: 170, minHeight: 52 },
  skeletonPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 0 },
  skeletonBadge: { height: 24, width: 160, borderRadius: Radius.pill },
  skeletonTitle: { height: 28, width: '80%' },
  skeletonPrice: { height: 28, width: '45%' },
  skeletonText: { height: 14, width: '95%' },
}));
