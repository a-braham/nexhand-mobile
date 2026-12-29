import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { Chip, ChipRow, EmptyView, ErrorView } from '@/components/common';
import { OrderRow } from '@/components/order-bits';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { ordersApi, type OrderFilter } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Order, OrderRole } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** My orders: Buying / Selling, open / done (newest first, cursor). */
export default function OrdersScreen() {
  const colors = useColors();
  const styles = useStyles();
  const params = useLocalSearchParams<{ role?: string }>();
  const { t } = useI18n();
  const [role, setRole] = useState<OrderRole>(params.role === 'seller' ? 'seller' : 'buyer');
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

  return (
    <View style={styles.fill}>
      <View style={styles.controls}>
        <View style={styles.segment}>
          {(['buyer', 'seller'] as const).map((value) => {
            const selected = role === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setRole(value)}
                style={[styles.segmentItem, selected && styles.segmentSelected]}>
                <Label style={selected ? styles.segmentTextSelected : undefined}>
                  {t(value === 'buyer' ? 'orders.buying' : 'orders.selling')}
                </Label>
              </Pressable>
            );
          })}
        </View>
        <ChipRow>
          <Chip label={t('orders.open')} selected={filter === 'open'} onPress={() => setFilter('open')} />
          <Chip label={t('orders.done')} selected={filter === 'done'} onPress={() => setFilter('done')} />
        </ChipRow>
      </View>
      {error && !items ? (
        <ErrorView message={error} onRetry={load} />
      ) : (
        <FlatList
          style={styles.fill}
          data={items ?? []}
          keyExtractor={(o) => o.id}
          renderItem={({ item }) => (
            <OrderRow order={item} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: item.id } })} />
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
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
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  controls: { padding: Spacing.md, gap: Spacing.sm },
  loading: { marginTop: Spacing.xl },
  segment: {
    flexDirection: 'row',
    backgroundColor: c.muted,
    borderRadius: Radius.md,
    padding: Spacing.xs,
    gap: Spacing.xs,
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  segmentSelected: { backgroundColor: c.primary },
  segmentTextSelected: { color: c.onPrimary, fontWeight: '600' },
}));
