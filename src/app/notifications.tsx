import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, type IconName } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { notificationsApi } from '@/lib/chat';
import { errorMessage } from '@/lib/errors';
import { formatStamp } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { notificationText, openNotification } from '@/lib/notification-links';
import { useRealtime, useRealtimeEvent } from '@/lib/realtime';
import type { AppNotification } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

function iconFor(kind: string): IconName {
  if (kind === 'message.new') return 'chatbubble-outline';
  if (kind.startsWith('offer.')) return 'pricetag-outline';
  if (kind.startsWith('payment.')) return 'card-outline';
  if (kind.startsWith('order.')) return 'receipt-outline';
  if (kind.startsWith('dispute.')) return 'alert-circle-outline';
  if (kind.startsWith('payout.')) return 'cash-outline';
  if (kind === 'event.settled') return 'cash-outline';
  if (kind.startsWith('event.')) return 'storefront-outline';
  if (kind.startsWith('booking.')) return 'grid-outline';
  if (kind.startsWith('organizer.')) return 'ribbon-outline';
  if (kind.startsWith('verification.')) return 'shield-checkmark-outline';
  if (kind.startsWith('storefront.')) return 'storefront';
  if (kind.startsWith('market.')) return 'calendar-outline';
  if (kind.startsWith('stall.')) return 'storefront-outline';
  return 'megaphone-outline';
}

/** In-app notifications (`GET /v1/notifications`); tapping one marks it read and opens it. */
export default function NotificationsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const { refreshCounts } = useRealtime();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await notificationsApi.list({ limit: 30 });
      setItems(page.data);
      setUnread(page.unread);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if (event.type === 'notification.new') {
      setItems((list) =>
        list && !list.some((n) => n.id === event.notification.id) ? [event.notification, ...list] : list
      );
      setUnread((n) => n + 1);
    } else if (event.type === 'resync') {
      load();
    }
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await notificationsApi.list({ cursor, limit: 30 });
      setItems((list) => [...(list ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const markAll = async () => {
    const now = new Date().toISOString();
    setItems((list) => list?.map((n) => ({ ...n, read_at: n.read_at ?? now })) ?? list);
    setUnread(0);
    await notificationsApi.markRead().catch(() => undefined);
    refreshCounts();
  };

  const open = async (n: AppNotification) => {
    if (!n.read_at) {
      const now = new Date().toISOString();
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)) ?? list);
      setUnread((u) => Math.max(0, u - 1));
      notificationsApi.markRead([n.id]).then(refreshCounts, () => undefined);
    }
    openNotification(n.kind, n.payload);
  };

  if (error && !items) return <ErrorView message={error} onRetry={load} />;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            unread > 0 ? <Button variant="link" title={t('notifications.markAll')} onPress={markAll} /> : null,
        }}
      />
      <FlatList
        style={styles.fill}
        data={items ?? []}
        keyExtractor={(n) => n.id}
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
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          items ? (
            <EmptyView icon="notifications-off-outline" title={t('notifications.empty')} />
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
        renderItem={({ item: n }) => {
          const { title, body } = notificationText(t, n.kind, n.payload);
          const isUnread = !n.read_at;
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => open(n)}
              style={({ pressed }) => [styles.row, isUnread && styles.unread, pressed && styles.pressed]}>
              <Ionicons name={iconFor(n.kind)} size={22} color={colors.primary} />
              <View style={styles.text}>
                <Label style={isUnread ? styles.bold : undefined}>{title}</Label>
                {body ? (
                  <Label variant="muted" numberOfLines={2}>
                    {body}
                  </Label>
                ) : null}
                <Label variant="muted" style={styles.stamp}>
                  {formatStamp(n.created_at, locale)}
                </Label>
              </View>
              {isUnread ? <View style={styles.dot} accessibilityLabel={t('notifications.unread')} /> : null}
            </Pressable>
          );
        }}
      />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  loading: { marginTop: Spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  unread: { backgroundColor: c.primarySoft },
  pressed: { opacity: 0.6 },
  text: { flex: 1, gap: 2 },
  bold: { fontWeight: '700' },
  stamp: { fontSize: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary, marginTop: 6 },
}));
