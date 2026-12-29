/**
 * Infinite, pull-to-refresh grid of items from Meilisearch. Used by Discover,
 * category pages, seller pages and the web fallback of the Map tab.
 */
import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView } from '@/components/common';
import { ItemCard } from '@/components/item-card';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { type ItemDocument, type ItemFilters, searchItems } from '@/lib/search';
import { useColors } from '@/lib/theme';

const PAGE = 20;

export function ItemFeed({
  q = '',
  filters,
  extraFilter,
  header,
  emptyTitle,
  emptyBody,
  onClearFilters,
}: {
  q?: string;
  filters: ItemFilters;
  extraFilter?: string[];
  header?: ReactElement;
  emptyTitle?: string;
  emptyBody?: string;
  onClearFilters?: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  const [items, setItems] = useState<ItemDocument[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Ignore responses from superseded queries (typing fast, changing filters).
  const generation = useRef(0);
  const key = JSON.stringify([q, filters, extraFilter ?? []]);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await searchItems({ q, filters, extraFilter, offset: 0, limit: PAGE });
      if (gen !== generation.current) return;
      setItems(page.hits);
      setTotal(page.total);
      setError(null);
    } catch (e) {
      if (gen !== generation.current) return;
      setError(errorMessage(t, e));
    }
    // `key` captures q/filters/extraFilter by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, t]);

  useEffect(() => {
    const timer = setTimeout(loadFirst, q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadFirst, q]);

  const loadMore = async () => {
    if (!items || loadingMore || items.length >= total) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await searchItems({ q, filters, extraFilter, offset: items.length, limit: PAGE });
      if (gen !== generation.current) return;
      setItems((current) => {
        const seen = new Set((current ?? []).map((i) => i.id));
        return [...(current ?? []), ...page.hits.filter((i) => !seen.has(i.id))];
      });
      setTotal(page.total);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  if (error && !items) {
    return (
      <View style={styles.fill}>
        {header}
        <ErrorView message={error} onRetry={loadFirst} />
      </View>
    );
  }

  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.column}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <View style={styles.cell}>
          <ItemCard item={item} />
        </View>
      )}
      onEndReachedThreshold={0.5}
      onEndReached={loadMore}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.primary}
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
            icon="search-outline"
            title={emptyTitle ?? t('feed.empty')}
            body={emptyBody ?? t('feed.emptyHint')}
            action={
              onClearFilters ? (
                <Button variant="link" title={t('filters.clear')} onPress={onClearFilters} />
              ) : undefined
            }
          />
        ) : (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : items && items.length > 0 && items.length >= total ? (
          <Label variant="muted" style={styles.end}>
            {t('feed.end')}
          </Label>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { padding: Spacing.md, gap: Spacing.md, flexGrow: 1 },
  column: { gap: Spacing.md },
  cell: { flex: 1, maxWidth: '50%' },
  loading: { marginVertical: Spacing.lg },
  end: { textAlign: 'center', marginVertical: Spacing.md },
});
