import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, View } from 'react-native';

import { Avatar, EmptyView, ErrorView, IconButton, LoadingView } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { ReputationLine, useMonthYear, VerifiedBadge } from '@/components/reputation';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { notify } from '@/lib/dialog';
import { formatSession } from '@/lib/events';
import { users } from '@/lib/chat';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, storefrontsApi } from '@/lib/markets';
import { useRequireLogin } from '@/lib/require-login';
import { EMPTY_FILTERS, quote } from '@/lib/search';
import type { PublicUser, Storefront } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Tab = 'items' | 'markets' | 'about';

/**
 * A seller's storefront (API-M5.md §2, `GET /v1/storefronts/{slug}`, login optional; deep link
 * `nexhand://s/<slug>`): banner, avatar, Verified badge, bio, sector, followers, Follow / Unfollow,
 * the markets they're at with the next day, and their live items (Meilisearch `seller.id = "…"`).
 * Round 2 (`Mobile · Storefront · Default / Markets`): reputation from `GET /v1/users/{id}`, tabs Items · Markets ·
 * About, the next market day as a banner, and stall labels ("sign · number · type", D11).
 */
export default function StorefrontScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [store, setStore] = useState<Storefront | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('items');
  const [owner, setOwner] = useState<PublicUser | null>(null);
  const monthYear = useMonthYear();
  const userId = user?.id;

  const load = useCallback(async () => {
    try {
      const next = await storefrontsApi.get(slug);
      setStore(next);
      setError(null);
      // Reputation (sales, disputes lost, reviews) lives on the owner's public profile.
      users.get(next.user_id).then(setOwner, () => undefined);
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

  const nextMarket = store.markets.find((m) => m.next_day);
  const tabs: { value: Tab; label: string }[] = [
    { value: 'items', label: t('storefront.tab.items', { count: store.item_count }) },
    ...(store.markets.length
      ? [{ value: 'markets' as Tab, label: t('storefront.tab.markets', { count: store.markets.length }) }]
      : []),
    { value: 'about', label: t('storefront.tab.about') },
  ];

  const top = (
    <View style={styles.header}>
      {store.banner_url ? (
        <Image source={{ uri: store.banner_url }} style={styles.banner} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.banner, styles.bannerEmpty]} />
      )}
      <View style={styles.identity}>
        <View style={styles.avatarRing}>
          <Avatar uri={store.avatar_url} name={store.name} size={88} />
        </View>
        <View style={styles.action}>
          {mine ? (
            <Button variant="soft" title={t('storefront.edit')} onPress={() => router.push('/my-storefront')} />
          ) : store.public ? (
            <Button
              variant={store.following ? 'soft' : 'primary'}
              title={store.following ? t('storefront.unfollow') : t('storefront.follow')}
              onPress={toggleFollow}
              loading={busy}
            />
          ) : null}
        </View>
      </View>
      <View style={styles.nameRow}>
        <Label variant="title" style={styles.shrink}>
          {store.name}
        </Label>
        {store.verified ? <VerifiedBadge /> : null}
      </View>
      {owner?.reputation ? (
        <ReputationLine reputation={owner.reputation} memberSince={store.member_since} />
      ) : (
        <Label variant="small">
          {t('reputation.followers', { count: store.followers })} · {t('reputation.sales', { count: store.completed_sales })}
        </Label>
      )}
      {store.bio ? <Label style={styles.bio}>{store.bio}</Label> : null}
      {!mine && store.public && !store.following ? <Label variant="small">{t('storefront.followHint')}</Label> : null}

      {nextMarket?.next_day ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/market/[id]', params: { id: nextMarket.event_id } })}
          style={({ pressed }) => [styles.nextMarket, pressed && styles.pressed]}>
          <Ionicons name="basket-outline" size={24} color={colors.accent} />
          <View style={styles.fill}>
            <Label style={styles.nextTitle}>
              {t('storefront.nextAt', { day: formatSession(t, nextMarket.next_day), market: nextMarket.title })}
            </Label>
            <Label style={styles.nextSub}>{[nextMarket.venue_name, nextMarket.stall_label].filter(Boolean).join(' · ')}</Label>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.onPrimary} />
        </Pressable>
      ) : null}

      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((option) => {
          const selected = option.value === tab;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setTab(option.value)}
              style={[styles.tab, selected && styles.tabSelected]}>
              <Label style={[styles.tabText, selected && styles.tabTextSelected]}>{option.label}</Label>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const markets = (
    <View style={styles.section}>
      {store.markets.map((m) => (
        <Pressable
          key={m.event_id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/market/[id]', params: { id: m.event_id } })}
          style={({ pressed }) => [styles.marketCard, pressed && styles.pressed]}>
          <View style={styles.marketIcon}>
            <Ionicons name="storefront-outline" size={22} color={colors.primaryStrong} />
          </View>
          <View style={styles.fill}>
            <Label style={styles.marketTitle}>{m.title}</Label>
            {m.venue_name ? <Label variant="small">{m.venue_name}</Label> : null}
            <Label style={styles.marketLabel}>
              {[m.stall_label, m.next_day ? t('market.nextDay', { day: formatSession(t, m.next_day) }) : null]
                .filter(Boolean)
                .join(' · ')}
            </Label>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
        </Pressable>
      ))}
    </View>
  );

  const about = (
    <View style={styles.section}>
      {store.sector ? (
        <View style={styles.aboutRow}>
          <Ionicons name="location-outline" size={18} color={colors.inkMuted} />
          <Label>
            {store.sector.name}, {store.sector.district}
          </Label>
        </View>
      ) : null}
      <View style={styles.aboutRow}>
        <Ionicons name="calendar-outline" size={18} color={colors.inkMuted} />
        <Label>{t('reputation.memberSince', { date: monthYear(store.member_since) })}</Label>
      </View>
      {store.verified ? (
        <View style={styles.aboutRow}>
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.primary} />
          <Label>{t('reputation.verifiedSeller')}</Label>
        </View>
      ) : null}
      <Button
        variant="outline"
        title={t('storefront.profile')}
        onPress={() => router.push({ pathname: '/seller/[id]', params: { id: store.user_id, name: store.name } })}
      />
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
      {tab === 'items' ? (
        <ItemFeed filters={EMPTY_FILTERS} extraFilter={extraFilter} header={top} emptyTitle={t('seller.empty')} emptyBody="" />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {top}
          {tab === 'markets' ? markets : about}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl },
  section: { gap: Spacing.sm + 4, paddingTop: Spacing.sm },
  avatarRing: { marginTop: -48, borderRadius: 48, borderWidth: 4, borderColor: c.canvas },
  action: { flexShrink: 1, minWidth: 120, alignItems: 'flex-end' },
  nextMarket: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: c.brand,
  },
  nextTitle: { color: c.onPrimary, fontWeight: '800' },
  nextSub: { color: c.onPrimary, fontSize: 13, opacity: 0.85 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, marginTop: Spacing.sm },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabSelected: { borderBottomColor: c.primary },
  tabText: { fontSize: 16, color: c.inkMuted, fontWeight: '600' },
  tabTextSelected: { color: c.primaryStrong, fontWeight: '800' },
  marketCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  marketIcon: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marketTitle: { fontSize: 17, fontWeight: '800' },
  marketLabel: { fontSize: 14, fontWeight: '700', color: c.primaryStrong },
  aboutRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  shrink: { flexShrink: 1 },
  header: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  banner: { marginHorizontal: -Spacing.md, marginTop: -Spacing.md, aspectRatio: 2.2, backgroundColor: c.muted },
  bannerEmpty: { backgroundColor: c.primarySoft },
  identity: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  bio: { lineHeight: 22 },
  pressed: { opacity: 0.7 },
}));
