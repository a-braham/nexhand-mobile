import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { Chip, EmptyView, ErrorView, ItemStatusBadge } from '@/components/common';
import { Button, type ButtonVariant, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { listings } from '@/lib/listings';
import type { Item, ItemStatus } from '@/lib/types';
import type { MessageKey } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

const FILTERS: (ItemStatus | null)[] = [
  null,
  'active',
  'draft',
  'pending_payment',
  'in_review',
  'expired',
  'sold',
  'removed',
  'archived',
];

/** The next step for a listing, as a button (`Mobile · My Listings`). Fees are quoted on the listing screen. */
const NEXT_ACTION: Partial<Record<ItemStatus, { label: MessageKey; variant: ButtonVariant }>> = {
  active: { label: 'listing.boost', variant: 'soft' },
  draft: { label: 'listings.continue', variant: 'soft' },
  pending_payment: { label: 'listings.payAction', variant: 'primary' },
  in_review: { label: 'listings.view', variant: 'soft' },
  expired: { label: 'listing.renew', variant: 'accent' },
};

/** Profile → My listings, by status (`GET /v1/me/items`, cursor pagination). */
export default function MyListingsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [status, setStatus] = useState<ItemStatus | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await listings.mine({ status, limit: 20 });
      if (gen !== generation.current) return;
      setItems(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(errorMessage(t, e));
    }
  }, [status, t]);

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
      const page = await listings.mine({ status, cursor, limit: 20 });
      if (gen !== generation.current) return;
      setItems((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <View style={styles.fill}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {FILTERS.map((s) => (
          <Chip
            key={s ?? 'all'}
            label={s ? t(`status.${s}`) : t('listings.all')}
            selected={status === s}
            onPress={() => {
              setStatus(s);
              setItems(null);
            }}
          />
        ))}
      </ScrollView>
      {error && !items ? (
        <ErrorView message={error} onRetry={loadFirst} />
      ) : (
        <FlatList
          data={items ?? []}
          keyExtractor={(item) => item.id}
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
          ListEmptyComponent={
            items ? (
              <EmptyView
                icon="pricetags-outline"
                title={t('listings.empty')}
                action={<Button title={t('listings.post')} onPress={() => router.push('/post')} />}
              />
            ) : (
              <ActivityIndicator color={colors.primary} style={styles.loading} />
            )
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
          renderItem={({ item }) => {
            const next = NEXT_ACTION[item.status];
            const open = () => router.push({ pathname: '/listings/[id]', params: { id: item.id } });
            return (
              <View style={styles.card}>
                <Pressable
                  accessibilityRole="button"
                  onPress={open}
                  style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
                  {item.photos[0] ? (
                    <Image source={{ uri: item.photos[0].url }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.thumb, styles.noThumb]} />
                  )}
                  <View style={styles.rowText}>
                    <Label numberOfLines={2} style={styles.bold}>
                      {item.title}
                    </Label>
                    <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
                    <ItemStatusBadge status={item.status} />
                  </View>
                </Pressable>
                {next ? <Button variant={next.variant} title={t(next.label)} onPress={open} style={styles.action} /> : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.sm + 2, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm + 2,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  main: { flex: 1, minWidth: 200, flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  pressed: { opacity: 0.7 },
  thumb: { width: 72, height: 72, borderRadius: Radius.md, backgroundColor: c.muted },
  noThumb: { borderWidth: 1, borderColor: c.border },
  rowText: { flex: 1, gap: 4 },
  bold: { fontWeight: '700', fontSize: 16 },
  price: { fontWeight: '800', color: c.primary },
  action: { minWidth: 96 },
}));
