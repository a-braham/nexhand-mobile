import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, EmptyView, ErrorView } from '@/components/common';
import { EventRow, YardSaleSuggestionCard } from '@/components/event-bits';
import { Button } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { EventListFilter, SaleEvent } from '@/lib/types';

/** Current = draft, in review, awaiting payment, published; past = ended, cancelled, removed. */
const FILTERS: EventListFilter[] = ['current', 'past'];

/** Profile → My yard sales (`GET /v1/me/events?status=`, newest first, cursor). */
export default function MyYardSalesScreen() {
  const { t } = useI18n();
  const [status, setStatus] = useState<EventListFilter>('current');
  const [events, setEvents] = useState<SaleEvent[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await eventsApi.mine({ status, limit: 20 });
      if (gen !== generation.current) return;
      // Pop-ups are listed under Organizer (they share `GET /v1/me/events`).
      setEvents(page.data.filter((e) => e.type !== 'pop_up'));
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(eventErrorMessage(t, e));
    }
  }, [status, t]);

  useFocusEffect(
    useCallback(() => {
      loadFirst();
    }, [loadFirst])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'event.updated' || e.type === 'resync') loadFirst();
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await eventsApi.mine({ status, cursor, limit: 20 });
      if (gen !== generation.current) return;
      setEvents((current) => [...(current ?? []), ...page.data.filter((e) => e.type !== 'pop_up')]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(eventErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const create = () => router.push('/my-yard-sales/new');

  return (
    <View style={styles.fill}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {FILTERS.map((s) => (
          <Chip
            key={s}
            label={s === 'current' ? t('myYardSales.current') : t('myYardSales.past')}
            selected={status === s}
            onPress={() => {
              setStatus(s);
              setEvents(null);
            }}
          />
        ))}
      </ScrollView>
      {error && !events ? (
        <ErrorView message={error} onRetry={loadFirst} />
      ) : (
        <FlatList
          data={events ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={styles.list}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            status === 'current' ? (
              <View style={styles.header}>
                <YardSaleSuggestionCard />
                <Button title={t('myYardSales.new')} onPress={create} />
              </View>
            ) : undefined
          }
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
            events ? (
              <EmptyView
                icon="storefront-outline"
                title={status === 'current' ? t('myYardSales.empty') : t('myYardSales.emptyPast')}
                body={status === 'current' ? t('myYardSales.emptyHint') : undefined}
              />
            ) : (
              <ActivityIndicator color={Colors.brand} style={styles.loading} />
            )
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={Colors.brand} style={styles.loading} /> : undefined}
          renderItem={({ item }) => (
            <EventRow
              event={item}
              onPress={() => router.push({ pathname: '/my-yard-sales/[id]', params: { id: item.id } })}
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Colors.background },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  header: { gap: Spacing.sm, marginBottom: Spacing.sm },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
});
