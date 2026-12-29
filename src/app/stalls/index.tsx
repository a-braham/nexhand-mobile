import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';

import { Chip, EmptyView, ErrorView } from '@/components/common';
import { StallRow } from '@/components/market-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatDay, marketErrorMessage, stallsApi } from '@/lib/markets';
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

  // The stall whose next month is due soonest: a banner on top (`Mobile · My Stalls`).
  const due =
    status === 'current'
      ? (stalls ?? [])
          .filter((s) => s.renewal && !s.cancel_at_period_end)
          .sort((a, b) => (a.renewal!.due_on < b.renewal!.due_on ? -1 : 1))[0]
      : undefined;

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
          ListHeaderComponent={
            due?.renewal ? (
              <View style={styles.banner}>
                <View style={styles.bannerHead}>
                  <Ionicons name="alarm-outline" size={22} color={colors.warning} />
                  <View style={styles.fillText}>
                    <Label style={styles.bannerTitle}>
                      {t('stalls.dueTitle', { market: due.market.title, date: formatDay(t, due.renewal.due_on) })}
                    </Label>
                    <Label variant="small">{t('stalls.dueBody', { label: due.label })}</Label>
                  </View>
                </View>
                <Button
                  title={t('stalls.payNext', { amount: formatRwf(due.renewal.amount_rwf) })}
                  onPress={() => router.push({ pathname: '/stalls/[id]', params: { id: due.id } })}
                />
              </View>
            ) : undefined
          }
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
  fill: { flex: 1, backgroundColor: c.canvas },
  fillText: { flex: 1, gap: 2 },
  banner: {
    backgroundColor: c.warningSoft,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  bannerHead: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  bannerTitle: { fontWeight: '800', color: c.ink },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
}));
