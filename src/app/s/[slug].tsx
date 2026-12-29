import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';

import { Badge, EmptyView, ErrorView, IconButton, LoadingView } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { notify } from '@/lib/dialog';
import { formatSession } from '@/lib/events';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, storefrontsApi } from '@/lib/markets';
import { useRequireLogin } from '@/lib/require-login';
import { EMPTY_FILTERS, quote } from '@/lib/search';
import type { Storefront } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * A seller's storefront (API-M5.md §2, `GET /v1/storefronts/{slug}`, login optional; deep link
 * `nexhand://s/<slug>`): banner, avatar, Verified badge, bio, sector, followers, Follow / Unfollow,
 * the markets they're at with the next day, and their live items (Meilisearch `seller.id = "…"`).
 */
export default function StorefrontScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [store, setStore] = useState<Storefront | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const userId = user?.id;

  const load = useCallback(async () => {
    try {
      setStore(await storefrontsApi.get(slug));
      setError(null);
    } catch (e) {
      if (isApiError(e) && e.status === 404) setStore(null);
      else setError(marketErrorMessage(t, e));
    }
    // Reload when the signed-in member changes (`following` depends on the viewer).
  }, [slug, t, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus also follows closing the login modal.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const extraFilter = useMemo(() => (store ? [`seller.id = ${quote(store.user_id)}`] : []), [store]);

  if (error && store === undefined) return <ErrorView message={error} onRetry={load} />;
  if (store === undefined) return <LoadingView />;
  if (store === null) {
    return (
      <EmptyView
        icon="eye-off-outline"
        title={t('storefront.unavailable')}
        body={t('storefront.unavailableHint')}
        action={<Button variant="link" title={t('common.back')} onPress={() => router.back()} />}
      />
    );
  }

  const mine = userId === store.user_id;

  const toggleFollow = () =>
    requireLogin(async () => {
      setBusy(true);
      try {
        // Re-read after a login: `following` may already be true.
        const fresh = await storefrontsApi.get(store.slug).catch(() => store);
        if (fresh.user_id === userId) {
          setStore(fresh);
          return;
        }
        const state = fresh.following
          ? await storefrontsApi.unfollow(store.user_id)
          : await storefrontsApi.follow(store.user_id);
        setStore({ ...fresh, following: state.following, followers: state.followers });
      } catch (e) {
        notify(t('common.error'), marketErrorMessage(t, e));
      } finally {
        setBusy(false);
      }
    });

  const share = async () => {
    const url = Linking.createURL(`/s/${store.slug}`);
    if (Platform.OS === 'web' && !(globalThis.navigator && 'share' in globalThis.navigator)) {
      await Clipboard.setStringAsync(url);
      notify(t('item.linkCopied'));
      return;
    }
    try {
      await Share.share({ message: `${store.name}\n${url}`, url, title: store.name });
    } catch {
      // cancelled
    }
  };

  const header = (
    <View style={styles.header}>
      {store.banner_url ? (
        <Image source={{ uri: store.banner_url }} style={styles.banner} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.banner, styles.bannerEmpty]} />
      )}
      <View style={styles.identity}>
        {store.avatar_url ? (
          <Image source={{ uri: store.avatar_url }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarEmpty]}>
            <Ionicons name="person" size={30} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <View style={styles.nameRow}>
            <Label variant="subtitle" style={styles.shrink}>
              {store.name}
            </Label>
            {store.verified ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
          </View>
          {store.verified ? <Badge label={t('verification.badge')} tone="brand" /> : null}
          {store.sector ? (
            <Label variant="muted">
              {store.sector.name}, {store.sector.district}
            </Label>
          ) : null}
        </View>
      </View>

      <Label variant="muted">
        {t('storefront.followers', { count: store.followers })} · {t('seller.activeListings', { count: store.item_count })} ·{' '}
        {t('seller.sales', { count: store.completed_sales })}
      </Label>
      <Label variant="muted" style={styles.small}>
        {t('seller.memberSince', { date: formatDate(store.member_since, locale) })}
      </Label>

      {mine ? (
        <Button variant="secondary" title={t('storefront.edit')} onPress={() => router.push('/my-storefront')} />
      ) : (
        <Button
          variant={store.following ? 'secondary' : 'primary'}
          title={store.following ? t('storefront.unfollow') : t('storefront.follow')}
          onPress={toggleFollow}
          loading={busy}
        />
      )}
      {!mine && !store.following ? (
        <Label variant="muted" style={styles.small}>
          {t('storefront.followHint')}
        </Label>
      ) : null}

      {store.bio ? <Label style={styles.bio}>{store.bio}</Label> : null}

      {store.markets.length ? (
        <>
          <Label variant="label">{t('storefront.markets')}</Label>
          {store.markets.map((m) => (
            <Pressable
              key={m.event_id}
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/market/[id]', params: { id: m.event_id } })}
              style={({ pressed }) => [styles.market, pressed && styles.pressed]}>
              <Ionicons name="storefront-outline" size={20} color={colors.primary} />
              <View style={styles.fill}>
                <Label style={styles.bold} numberOfLines={1}>
                  {m.title}
                </Label>
                <Label variant="muted" style={styles.small} numberOfLines={1}>
                  {[m.venue_name, m.stall_type].filter(Boolean).join(' · ')}
                </Label>
                {m.next_day ? (
                  <Label style={styles.small} numberOfLines={1}>
                    {t('market.nextDay', { day: formatSession(t, m.next_day) })}
                  </Label>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
            </Pressable>
          ))}
        </>
      ) : null}

      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/seller/[id]', params: { id: store.user_id, name: store.name } })}>
        <Label style={styles.link}>{t('storefront.profile')}</Label>
      </Pressable>

      <Label variant="label">{t('seller.items')}</Label>
    </View>
  );

  return (
    <View style={styles.fill}>
      <Stack.Screen
        options={{
          title: store.name,
          headerRight: () => <IconButton icon="share-outline" label={t('item.share')} onPress={share} />,
        }}
      />
      <ItemFeed filters={EMPTY_FILTERS} extraFilter={extraFilter} header={header} emptyTitle={t('seller.empty')} emptyBody="" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  shrink: { flexShrink: 1 },
  header: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  banner: { width: '100%', aspectRatio: 3, borderRadius: Radius.md, backgroundColor: c.muted },
  bannerEmpty: { backgroundColor: c.primarySoft },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: c.surface },
  avatarEmpty: { backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  bio: { lineHeight: 22 },
  link: { color: c.primary, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  market: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
  },
}));
