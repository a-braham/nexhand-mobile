import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';

import { Chip, EmptyView, ErrorView } from '@/components/common';
import { StallRow } from '@/components/market-bits';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, stallsApi } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Stall } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Filter = 'current' | 'past';

/** Profile → My stalls (`GET /v1/me/stalls?status=current|past`, cursor): current = paying, waiting, active, grace. */
export default function MyStallsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [status, setStatus] = useState<Filter>('current');
  const [stalls, setStalls] = useState<Stall[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await stallsApi.mine({ status, limit: 20 });
      if (gen !== generation.current) return;
      setStalls(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(marketErrorMessage(t, e));
    }
  }, [status, t]);

  useFocusEffect(
    useCallback(() => {
      loadFirst();
    }, [loadFirst])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'stall.updated' || e.type === 'resync') loadFirst();
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await stallsApi.mine({ status, cursor, limit: 20 });
      if (gen !== generation.current) return;
      setStalls((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <View style={styles.fill}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {(['current', 'past'] as Filter[]).map((s) => (
          <Chip
            key={s}
            label={s === 'current' ? t('myYardSales.current') : t('myYardSales.past')}
            selected={status === s}
            onPress={() => {
              if (s === status) return;
              setStatus(s);
              setStalls(null);
            }}
          />
        ))}
      </ScrollView>
      {error && !stalls ? (
        <ErrorView message={error} onRetry={loadFirst} />
      ) : (
        <FlatList
          data={stalls ?? []}
          keyExtractor={(b) => b.id}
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
            stalls ? (
              <EmptyView
                icon="storefront-outline"
                title={status === 'current' ? t('stalls.empty') : t('myYardSales.emptyPast')}
                body={status === 'current' ? t('stalls.emptyHint') : undefined}
                action={
                  status === 'current' ? (
                    <Button
                      variant="link"
                      title={t('markets.title')}
                      onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'market' } })}
                    />
                  ) : undefined
                }
              />
            ) : (
              <ActivityIndicator color={colors.primary} style={styles.loading} />
            )
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
          renderItem={({ item }) => (
            <StallRow
              stall={item}
              side="vendor"
              onPress={() => router.push({ pathname: '/stalls/[id]', params: { id: item.id } })}
            />
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
}));
