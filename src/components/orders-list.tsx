/**
 * My orders for one side (Buying = `buyer`, Selling = `seller`), open or done, newest first with a cursor.
 * Used by the Orders & Chat tab (Buying / Selling segments) and the /orders screen.
 */
import { router, useFocusEffect } from 'expo-router';
import { type ReactElement, useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { Chip, ChipRow, EmptyView, ErrorView } from '@/components/common';
import { OrderRow } from '@/components/order-bits';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { ordersApi, type OrderFilter } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import { makeStyles, useColors } from '@/lib/theme';
import type { Order, OrderRole } from '@/lib/types';

export function OrdersList({ role, header }: { role: OrderRole; header?: ReactElement }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [filter, setFilter] = useState<OrderFilter>('open');
  const [state, setState] = useState<{ key: string; items: Order[]; cursor: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = `${role}:${filter}`;

  const load = useCallback(async () => {
    try {
      const page = await ordersApi.list({ role, status: filter, limit: 20 });
      setState({ key, items: page.data, cursor: page.next_cursor ?? null });
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [role, filter, key, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if (event.type === 'order.updated' || event.type === 'resync') load();
  });

  const items = state?.key === key ? state.items : null;
  const cursor = state?.key === key ? state.cursor : null;

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await ordersApi.list({ role, status: filter, cursor, limit: 20 });
      setState((s) =>
        s && s.key === key
          ? {
              key,
              items: [...s.items, ...page.data.filter((o) => !s.items.some((x) => x.id === o.id))],
              cursor: page.next_cursor ?? null,
            }
          : s
      );
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const controls = (
    <View style={styles.controls}>
      {header}
      <ChipRow>
        <Chip label={t('orders.open')} selected={filter === 'open'} onPress={() => setFilter('open')} />
        <Chip label={t('orders.done')} selected={filter === 'done'} onPress={() => setFilter('done')} />
      </ChipRow>
    </View>
  );

  if (error && !items) {
    return (
      <View style={styles.fill}>
        {controls}
        <ErrorView message={error} onRetry={load} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.fill}
      contentContainerStyle={styles.list}
      data={items ?? []}
      keyExtractor={(o) => o.id}
      ListHeaderComponent={controls}
      renderItem={({ item }) => (
        <OrderRow order={item} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: item.id } })} />
      )}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.primary}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      ListEmptyComponent={
        items ? (
          <EmptyView
            icon="receipt-outline"
            title={t(filter === 'open' ? 'orders.emptyOpen' : 'orders.emptyDone')}
            body={t(role === 'buyer' ? 'orders.emptyBuyingHint' : 'orders.emptySellingHint')}
          />
        ) : (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { paddingBottom: Spacing.lg },
  controls: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, gap: Spacing.md },
  loading: { marginTop: Spacing.xl },
}));
