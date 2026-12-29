import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, storefrontsApi } from '@/lib/markets';
import type { StorefrontCard } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Profile → Following (`GET /v1/me/following`, newest first, cursor): storefronts I follow. */
export default function FollowingScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const [cards, setCards] = useState<StorefrontCard[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await storefrontsApi.following({ limit: 30 });
      if (gen !== generation.current) return;
      setCards(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(marketErrorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      loadFirst();
    }, [loadFirst])
  );

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await storefrontsApi.following({ cursor, limit: 30 });
      if (gen !== generation.current) return;
      setCards((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  if (error && !cards) return <ErrorView message={error} onRetry={loadFirst} />;

  return (
    <FlatList
      style={styles.fill}
      data={cards ?? []}
      keyExtractor={(c) => c.user.id}
      contentContainerStyle={styles.list}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await loadFirst();
            setRefreshing(false);
          }}
        />
      }
      ListHeaderComponent={
        cards?.length ? (
          <Label variant="muted" style={styles.hint}>
            {t('following.hint')}
          </Label>
        ) : undefined
      }
      ListEmptyComponent={
        cards ? (
          <EmptyView
            icon="heart-outline"
            title={t('following.empty')}
            body={t('following.emptyHint')}
            action={
              <Button
                variant="link"
                title={t('markets.title')}
                onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'market' } })}
              />
            }
          />
        ) : (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/s/[slug]', params: { slug: item.slug } })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          {item.banner_url || item.user.avatar_url ? (
            <Image source={{ uri: item.user.avatar_url ?? item.banner_url ?? undefined }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.empty]}>
              <Ionicons name="storefront-outline" size={22} color={colors.inkMuted} />
            </View>
          )}
          <View style={styles.fill}>
            <View style={styles.nameRow}>
              <Label style={styles.bold} numberOfLines={1}>
                {item.name}
              </Label>
              {item.user.verified ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} /> : null}
            </View>
            <Label variant="muted" style={styles.small} numberOfLines={1}>
              {t('seller.activeListings', { count: item.item_count })} ·{' '}
              {t('following.since', { date: formatDate(item.followed_at, locale) })}
            </Label>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
        </Pressable>
      )}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  list: { padding: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  hint: { marginBottom: Spacing.sm },
  loading: { marginVertical: Spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  avatar: { width: 52, height: 52, borderRadius: Radius.md },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.muted },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  bold: { fontWeight: '600', flexShrink: 1 },
  small: { fontSize: 13 },
  pressed: { opacity: 0.7 },
}));
